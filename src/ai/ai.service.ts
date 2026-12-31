import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { type z } from 'zod';
import { type AiConfig } from '../config/configuration';
import {
  type LastUseDto,
  type ServiceState,
  type ServiceStatusDto,
} from '../status/status.dto';
import { FreeModels, type RunTool, type Tools } from './free-models';

const TIMEOUT_MS = 90_000;
// How often it may use tools for one message
const TOOL_ROUNDS = 10;

// Where the assistant may look things up: health services and professional
// bodies, no blogs or shops
const TRUSTED_SITES = [
  'nhs.uk',
  'mind.org.uk',
  'nimh.nih.gov',
  'who.int',
  'apa.org',
  'mayoclinic.org',
  'health.harvard.edu',
  'healthdirect.gov.au',
  'ncbi.nlm.nih.gov',
  'geestelijkgezondvlaanderen.be',
];

const isTrusted = (url: string): boolean => {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' &&
      TRUSTED_SITES.some(
        (site) => hostname === site || hostname.endsWith(`.${site}`),
      )
    );
  } catch {
    return false;
  }
};

export interface Attachment {
  buffer: Buffer;
  mimetype: string;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
export const ATTACHMENT_TYPES = [
  ...IMAGE_TYPES,
  'application/pdf',
  'text/plain',
  'text/markdown',
];

/**
 * Claude when there's a key for it, and then only Claude: what's in here is
 * too personal to spread over several. Without one, the free tiers of Gemini
 * and Groq (free-models.ts). Without any key `ready` is false and the callers
 * do without.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly client: Anthropic | null;
  private readonly model: string;
  private readonly free: FreeModels;
  private lastUse: LastUseDto | null = null;

  constructor(config: ConfigService) {
    const ai = config.getOrThrow<AiConfig>('ai');
    const { apiKey, model } = ai;
    this.model = model;
    this.free = new FreeModels(ai);
    this.client = apiKey
      ? new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 })
      : null;
  }

  get ready(): boolean {
    return this.client !== null || this.free.ready;
  }

  /** Whether it can search trusted sites: only Claude can keep to those. */
  get canLookUp(): boolean {
    return this.client !== null;
  }

  /** An answer in the shape of `schema`; null when the model declines. */
  async ask<T extends z.ZodType>(
    schema: T,
    system: string,
    messages: Anthropic.MessageParam[],
    effort: 'low' | 'medium' = 'low',
  ): Promise<z.infer<T> | null> {
    if (!this.client && this.free.ready) {
      return this.free.ask(schema, system, messages);
    }
    return this.call(async (client) => {
      const response = await client.messages.parse({
        model: this.model,
        max_tokens: 16_000,
        system,
        messages,
        output_config: { effort, format: zodOutputFormat(schema) },
      });
      if (response.stop_reason === 'refusal') return null;
      if (response.stop_reason !== 'end_turn') {
        throw new Error(`Stopped early: ${response.stop_reason}`);
      }
      return response.parsed_output as z.infer<T> | null;
    });
  }

  /**
   * The same, with tools to use before answering: `run` carries one out and
   * tells what came of it.
   */
  async askWithTools<T extends z.ZodType>(
    schema: T,
    system: string,
    messages: Anthropic.MessageParam[],
    tools: Tools,
    run: RunTool,
  ): Promise<z.infer<T> | null> {
    if (!this.client && this.free.ready) {
      return this.free.ask(schema, system, messages, tools, run);
    }
    return this.call(async (client) => {
      const turns = [...messages];
      for (let round = 0; round < TOOL_ROUNDS; round++) {
        const response = await client.messages.create({
          model: this.model,
          max_tokens: 16_000,
          // Every round sends all of this again: read from the cache
          system: [
            {
              type: 'text',
              text: system,
              cache_control: { type: 'ephemeral' },
            },
          ],
          messages: turns,
          tools: openOnes(tools),
          output_config: { effort: 'low', format: zodOutputFormat(schema) },
        });
        if (response.stop_reason === 'refusal') return null;
        if (response.stop_reason === 'end_turn') {
          const text = response.content.findLast(
            (block) => block.type === 'text',
          );
          return schema.parse(JSON.parse(text?.text ?? ''));
        }
        if (response.stop_reason !== 'tool_use') {
          throw new Error(`Stopped early: ${response.stop_reason}`);
        }
        const results: Anthropic.ToolResultBlockParam[] = [];
        // One after the other: a later one may build on an earlier one
        for (const block of response.content) {
          if (block.type !== 'tool_use') continue;
          const { content, isError } = await run(block.name, block.input);
          results.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content,
            is_error: isError,
          });
        }
        turns.push(
          { role: 'assistant', content: response.content },
          { role: 'user', content: results },
        );
      }
      throw new Error('Too many rounds');
    });
  }

  /** Whether each AI answers, in the order they're used. */
  status(): Promise<ServiceStatusDto>[] {
    return [this.claudeStatus(), ...this.free.status()];
  }

  private async claudeStatus(): Promise<ServiceStatusDto> {
    const base = {
      key: 'ai:claude',
      kind: 'ai' as const,
      name: 'Claude',
      model: this.model,
      lastUse: this.lastUse,
    };
    if (!this.client) {
      return { ...base, status: 'off', message: 'ANTHROPIC_API_KEY is empty' };
    }
    const start = Date.now();
    try {
      // Free, unlike a question
      await this.client.models.retrieve(this.model, {}, CHECK_OPTIONS);
      return { ...base, status: 'ok', ms: Date.now() - start };
    } catch (error) {
      return { ...base, status: stateOf(error) };
    }
  }

  /**
   * Looks something up on the trusted sites: a summary and the pages found.
   * Only with Claude, which can keep a search to those sites.
   */
  async lookUp(question: string): Promise<{ text: string; urls: string[] }> {
    return this.call(async (client) => {
      const messages: Anthropic.MessageParam[] = [
        {
          role: 'user',
          content: `Look up evidence-based self-help techniques for: ${question}\n\nGive up to three techniques. For each: its name, the steps as the page gives them, and the page's full address.`,
        },
      ];
      let text = '';
      const urls: string[] = [];
      // A long search comes back in parts
      for (let turn = 0; turn < 3; turn++) {
        const response = await client.messages.create({
          model: this.model,
          max_tokens: 16_000,
          messages,
          output_config: { effort: 'low' },
          tools: [
            {
              type: 'web_search_20260318',
              name: 'web_search',
              max_uses: 3,
              allowed_domains: TRUSTED_SITES,
            },
          ],
        });
        for (const block of response.content) {
          if (block.type === 'text') text += block.text;
          if (
            block.type === 'web_search_tool_result' &&
            Array.isArray(block.content)
          ) {
            urls.push(...block.content.map(({ url }) => url));
          }
        }
        if (response.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: response.content });
      }
      return { text, urls: urls.filter(isTrusted) };
    });
  }

  private async call<T>(run: (client: Anthropic) => Promise<T>): Promise<T> {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'This needs an AI key (ANTHROPIC_API_KEY)',
      );
    }
    try {
      const result = await run(this.client);
      this.lastUse = { status: 'ok', at: new Date().toISOString() };
      return result;
    } catch (error) {
      this.lastUse = { status: stateOf(error), at: new Date().toISOString() };
      // Only what went wrong, never what was asked
      if (error instanceof Anthropic.APIError) {
        this.logger.warn(`Claude: ${error.status ?? ''} ${error.name}`);
      } else {
        this.logger.warn(
          `Claude: ${error instanceof Error ? error.name : 'unknown error'}`,
        );
      }
      if (error instanceof Anthropic.AuthenticationError) {
        throw new ServiceUnavailableException('The AI key is not accepted');
      }
      if (error instanceof Anthropic.RateLimitError) {
        throw new ServiceUnavailableException(
          'The assistant is busy. Try again in a minute.',
        );
      }
      throw new BadGatewayException('The assistant could not answer just now');
    }
  }
}

const openOnes = ({ all, open }: Tools) => {
  const names = new Set(open());
  return all.filter(({ name }) => names.has(name));
};

const CHECK_OPTIONS = { timeout: 10_000, maxRetries: 0 };

function stateOf(error: unknown): ServiceState {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'slow';
  if (!(error instanceof Anthropic.APIError)) return 'error';
  const code = error.status as number | undefined;
  if (code === 429 || code === 402) return 'limit';
  if (code === 401 || code === 403) return 'key';
  if (code === 404) return 'model';
  return code === 503 || code === 529 ? 'overloaded' : 'error';
}

/** A photo, PDF or text file as a part of a message. */
export function toBlock({
  buffer,
  mimetype,
}: Attachment): Anthropic.ContentBlockParam {
  if (mimetype === 'application/pdf') {
    return {
      type: 'document',
      source: {
        type: 'base64',
        media_type: 'application/pdf',
        data: buffer.toString('base64'),
      },
    };
  }
  if (mimetype.startsWith('text/')) {
    return {
      type: 'document',
      source: {
        type: 'text',
        media_type: 'text/plain',
        data: buffer.toString('utf8'),
      },
    };
  }
  return {
    type: 'image',
    source: {
      type: 'base64',
      media_type: mimetype as ImageType,
      data: buffer.toString('base64'),
    },
  };
}
