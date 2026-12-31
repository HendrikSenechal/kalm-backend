import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import {
  APICallError,
  type FilePart,
  generateText,
  type ImagePart,
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  RetryError,
  stepCountIs,
  type TextPart,
  tool,
  type ToolSet,
} from 'ai';
import { z } from 'zod';
import { type AiConfig } from '../config/configuration';
import { type ServiceState, type ServiceStatusDto } from '../status/status.dto';
import { attempts } from './attempts';
import { fillGaps } from './fill-gaps';

type ProviderOptions = NonNullable<
  Parameters<typeof generateText>[0]['providerOptions']
>;

const ANSWER_MS = 75_000;
// One that failed gets its turn after the others for a while
const REST_MS = 2 * 60_000;
const CHECK_MS = 10_000;
// These change nothing, so another model can start over after them
const READING = new Set(['look', 'know_them', 'more_tools']);
const TOOL_STEPS = 10;
// A whole week in the planner is one long answer
const GEMINI_OUTPUT = 8192;
// It counts against what Groq takes in a minute, used or not
const GROQ_OUTPUT = 2500;
const WITHOUT_TOOLS =
  "\nYour tools don't work right now: you can't look at, save, change or plan anything in the app. When that's what they ask, say so and that they can try again in a few minutes; never say it's done. You can still talk and suggest from the guide book.";

interface FreeModel {
  name: string;
  provider: 'Gemini' | 'Groq';
  model: LanguageModel;
  providerOptions: ProviderOptions;
  // Photos and PDFs
  sees: boolean;
  // Its free tier has no room for them
  usesTools: boolean;
  maxOutputTokens: number;
  // For one step. The next model is the retry, but the last one is asked again:
  // Groq takes little a minute, and says how long to wait
  stepMs: number;
  maxRetries: number;
}

/** All there are, and the names of those it can use now: more can open. */
export interface Tools {
  all: Anthropic.Tool[];
  open: () => string[];
}

const NO_TOOLS: Tools = { all: [], open: () => [] };

export type RunTool = (
  name: string,
  input: unknown,
) => Promise<{ content: string; isError?: boolean }>;

/**
 * Gemini and Groq on their free tiers, for without a Claude key: tried in
 * order, as the newest are often too busy or out of their free limit.
 */
export class FreeModels {
  private readonly logger = new Logger(FreeModels.name);
  private readonly models: FreeModel[];
  // How each did on its last real request, for the settings
  private readonly lastUse = new Map<
    string,
    { status: ServiceState; at: string }
  >();

  constructor(private readonly config: AiConfig) {
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });
    const groq = createGroq({ apiKey: config.groqApiKey });
    this.models = [
      ...(config.geminiApiKey ? config.geminiModels : []).map((name) => ({
        name,
        provider: 'Gemini' as const,
        model: google(name),
        providerOptions: {
          google: { thinkingConfig: { thinkingLevel: 'low' } },
        },
        sees: true,
        usesTools: true,
        maxOutputTokens: GEMINI_OUTPUT,
        stepMs: 20_000,
        maxRetries: 0,
      })),
      ...(config.groqApiKey ? config.groqModels : []).map((name) => ({
        name,
        provider: 'Groq' as const,
        model: groq(name),
        providerOptions: { groq: { reasoningEffort: 'low' } },
        sees: false,
        usesTools: false,
        maxOutputTokens: GROQ_OUTPUT,
        stepMs: 25_000,
        maxRetries: 1,
      })),
    ];
  }

  get ready(): boolean {
    return this.models.length > 0;
  }

  /**
   * An answer in the shape of `schema`, after using the tools it needs. The
   * answer is a tool too: not every model can do both tools and a fixed shape.
   */
  async ask<T extends z.ZodType>(
    schema: T,
    system: string,
    messages: Anthropic.MessageParam[],
    tools: Tools = NO_TOOLS,
    run?: RunTool,
  ): Promise<z.infer<T>> {
    const turns = messages.map(toModelMessage);
    const hasFile = turns.some(
      ({ content }) =>
        Array.isArray(content) && content.some(({ type }) => type !== 'text'),
    );
    const usable = this.models
      .filter(({ sees }) => sees || !hasFile)
      .sort((a, b) => Number(this.rests(a)) - Number(this.rests(b)));
    const hasTools = tools.all.length > 0;
    const fits = ({ usesTools }: FreeModel) => usesTools || !hasTools;
    const failed = new Map<FreeModel, ServiceState>();
    const order = attempts(
      usable.filter(fits),
      usable.filter((model) => !fits(model)),
      failed,
    );
    for (const model of order) {
      let changed = false;
      try {
        const answer = await this.converse(
          model,
          schema,
          fits(model) ? system : system + WITHOUT_TOOLS,
          turns,
          fits(model) ? tools : NO_TOOLS,
          async (name, input) => {
            const result = await run!(name, input);
            if (!READING.has(name) && !result.isError) changed = true;
            return result;
          },
        );
        this.remember(model, 'ok');
        return answer;
      } catch (error) {
        const { status } = classify(error);
        failed.set(model, status);
        this.remember(model, status);
        // Not the message: what you wrote may be quoted in it
        this.logger.warn(`${model.name}: ${status}`);
        // The next one would do it all again
        if (changed) throw error;
      }
    }
    throw new ServiceUnavailableException(
      hasFile && !usable.length
        ? 'Photos and files need a Gemini or Claude key'
        : [...failed.values()].includes('limit')
          ? 'The free AIs are at their limit. Try again in a minute.'
          : 'The free AIs could not answer just now',
    );
  }

  /** A tiny request to each, to see whether it answers. */
  status(): Promise<ServiceStatusDto>[] {
    const all = [
      ...this.config.geminiModels.map((name) => ({
        name,
        provider: 'Gemini',
        key: 'GEMINI_API_KEY',
      })),
      ...this.config.groqModels.map((name) => ({
        name,
        provider: 'Groq',
        key: 'GROQ_API_KEY',
      })),
    ];
    return all.map(async ({ name, provider, key }) => {
      const base = {
        key: `ai:${name}`,
        kind: 'ai' as const,
        name: provider,
        model: name,
        lastUse: this.lastUse.get(name) ?? null,
      };
      const model = this.models.find((one) => one.name === name);
      if (!model) {
        return { ...base, status: 'off' as const, message: `${key} is empty` };
      }
      const start = Date.now();
      try {
        await generateText({
          model: model.model,
          prompt: 'Reply with: OK',
          maxOutputTokens: 64,
          providerOptions: model.providerOptions,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(CHECK_MS),
        });
        return { ...base, status: 'ok' as const, ms: Date.now() - start };
      } catch (error) {
        return { ...base, ...classify(error) };
      }
    });
  }

  private rests({ name }: FreeModel): boolean {
    const last = this.lastUse.get(name);
    return (
      last !== undefined &&
      last.status !== 'ok' &&
      Date.now() - Date.parse(last.at) < REST_MS
    );
  }

  private remember({ name }: FreeModel, status: ServiceState) {
    this.lastUse.set(name, { status, at: new Date().toISOString() });
  }

  private async converse<T extends z.ZodType>(
    { model, providerOptions, maxOutputTokens, stepMs, maxRetries }: FreeModel,
    schema: T,
    system: string,
    messages: ModelMessage[],
    { all, open }: Tools,
    run: RunTool,
  ): Promise<z.infer<T>> {
    let answer: { value: z.infer<T> } | null = null;
    // Tools asked for together run at once: one after the other instead
    let queue: Promise<unknown> = Promise.resolve();
    const { $schema: _SCHEMA, ...shape } = z.toJSONSchema(schema);

    const set: ToolSet = Object.fromEntries(
      all.map(({ name, description, input_schema }) => [
        name,
        tool({
          description,
          inputSchema: jsonSchema(input_schema as object),
          execute: (input: unknown) => {
            const next = queue.then(() => run(name, input));
            queue = next.catch(() => null);
            return next.then(({ content, isError }) =>
              isError ? `Error: ${content}` : content,
            );
          },
        }),
      ]),
    );
    set.answer = tool({
      description:
        'What you say to them. Every turn ends with this, alone, after you have seen what the other tools gave.',
      inputSchema: jsonSchema(shape as object),
      execute: (input: unknown) => {
        const parsed = schema.safeParse(fillGaps(schema, input));
        if (!parsed.success) return `Error: ${z.prettifyError(parsed.error)}`;
        answer = { value: parsed.data };
        return 'Said';
      },
    });

    await generateText({
      model,
      system: `${system}\n\nGive your answer with the tool "answer".`,
      messages,
      tools: set,
      toolChoice: 'required',
      stopWhen: [
        stepCountIs(TOOL_STEPS),
        ({ steps }) =>
          answer !== null &&
          steps
            .at(-1)!
            .toolCalls.every(({ toolName }) => toolName === 'answer'),
      ],
      // Said before it saw what came of the rest: once more
      prepareStep: () => {
        answer = null;
        return { activeTools: [...open(), 'answer'] };
      },
      maxOutputTokens,
      providerOptions,
      maxRetries,
      timeout: { totalMs: ANSWER_MS, stepMs },
    });
    const said = answer as { value: z.infer<T> } | null;
    if (!said) throw new Error('No answer');
    return said.value;
  }
}

function toModelMessage({
  role,
  content,
}: Anthropic.MessageParam): ModelMessage {
  if (typeof content === 'string') {
    return { role: role as 'user' | 'assistant', content };
  }
  const parts = content.map((block): TextPart | ImagePart | FilePart => {
    if (block.type === 'text') return { type: 'text', text: block.text };
    if (block.type === 'image' && block.source.type === 'base64') {
      return {
        type: 'image',
        image: block.source.data,
        mediaType: block.source.media_type,
      };
    }
    if (block.type === 'document' && block.source.type === 'base64') {
      return {
        type: 'file',
        data: block.source.data,
        mediaType: block.source.media_type,
      };
    }
    if (block.type === 'document' && block.source.type === 'text') {
      return { type: 'text', text: `<file>\n${block.source.data}\n</file>` };
    }
    throw new Error(`Can't send ${block.type}`);
  });
  return { role: 'user', content: parts };
}

/** What went wrong, in the words of the status list. */
function classify(error: unknown): { status: ServiceState; message?: string } {
  if (RetryError.isInstance(error)) return classify(error.lastError);
  if (APICallError.isInstance(error)) {
    const { statusCode: code, message } = error;
    // 413: more than the free tier takes in a minute
    if (code === 429 || code === 402 || code === 413)
      return { status: 'limit' };
    if (code === 500 || code === 502 || code === 503 || code === 529) {
      return { status: 'overloaded' };
    }
    if (
      code === 401 ||
      code === 403 ||
      (code === 400 && /api.?key/i.test(message))
    ) {
      return { status: 'key' };
    }
    if (code === 404) return { status: 'model' };
    return { status: 'error', message: `Status ${code}` };
  }
  if (error instanceof Error && /abort|time/i.test(error.name)) {
    return { status: 'slow' };
  }
  return { status: 'error' };
}
