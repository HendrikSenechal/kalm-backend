import {
  BadRequestException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { type z } from 'zod';
import { AiService, type Attachment } from '../ai/ai.service';
import { formatDay } from '../common/dates';
import { type Proposal } from '../drizzle/schema.types';
import { GuideService } from '../guide/guide.service';
import { ActionsService } from './actions.service';
import {
  type Answer,
  CRISIS,
  fromGuide,
  type Guide,
  toContent,
  toMessage,
  toProposals,
  toSuggestions,
} from './answers';
import {
  PROPOSE_PROMPT,
  Proposals,
  Reply,
  systemPrompt,
} from './assistant.prompt';
import { type ChatRow, ChatStore } from './chat.store';
import { ContextService } from './context.service';
import { looksLikeCrisis } from './crisis';
import { DAYS } from './day-planner.service';
import { planRange } from './plan-range';
import { isPlain, quickPlan } from './quick-plan';
import { groupsFor, openTools, TOOLS } from './tools';
import { type Turn } from './turn';

const LISTED = 100;
// How much of the conversation the assistant remembers
const HISTORY = 20;
// So "a bit later" still is about the days it just planned
const SAME_SUBJECT = 6;
// Messages in which it may have planned what's still ahead
const PLANNED_IN = 300;

interface UploadedAttachment extends Attachment {
  originalname: string;
}

/** A message on its way to the AI. */
interface Question {
  turn: Turn;
  system: string;
  messages: Anthropic.MessageParam[];
  guide: Guide;
  file?: UploadedAttachment;
}

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly chat: ChatStore,
    private readonly ai: AiService,
    private readonly guide: GuideService,
    private readonly context: ContextService,
    private readonly actions: ActionsService,
  ) {}

  async getMessages(userId: number, limit = LISTED) {
    return (await this.chat.getLast(userId, limit)).map(toMessage);
  }

  /** Undoes something it did, or deletes what it asked about. */
  async tap(userId: number, id: number, index: number) {
    return toMessage(await this.actions.tap(userId, id, index));
  }

  clear(userId: number): Promise<void> {
    return this.chat.clear(userId);
  }

  /** Your message and the answer to it. */
  async send(userId: number, text: string, file?: UploadedAttachment) {
    if (!text && !file) throw new BadRequestException('Say something first');
    const before = await this.chat.getLast(userId, PLANNED_IN);
    await this.chat.add(
      userId,
      'user',
      text,
      file ? { attachment: file.originalname.slice(0, 200) } : {},
    );
    const { content, data } = await this.answer(userId, text, before, file);
    await this.chat.add(userId, 'assistant', content, data);
    return { items: await this.getMessages(userId, 2) };
  }

  /** Entries for the guide book from text, a photo or a file, to check. */
  async propose(text: string, file?: UploadedAttachment): Promise<Proposal[]> {
    if (!text && !file) {
      throw new BadRequestException('Add some text, a photo or a file');
    }
    const found = await this.ai.ask(
      Proposals,
      PROPOSE_PROMPT,
      [{ role: 'user', content: toContent(text || 'See the file.', file) }],
      'medium',
    );
    if (!found?.proposals.length) {
      throw new UnprocessableEntityException(
        "I couldn't find anything for the guide book in that",
      );
    }
    return toProposals(found.proposals, file);
  }

  private async answer(
    userId: number,
    text: string,
    before: ChatRow[],
    file?: UploadedAttachment,
  ): Promise<Answer> {
    // First, and without AI: whatever else happens, this is never missed
    if (looksLikeCrisis(text)) return CRISIS;

    const turn: Turn = {
      userId,
      asked: text,
      actions: [],
      earlier: before.flatMap(({ data }) => data.actions ?? []),
      open: new Set(groupsFor(text)),
    };
    // Plain enough to do at once
    const quick = file || !isPlain(text) ? null : await this.planQuickly(turn);
    if (quick) return quick;

    const guide = await this.guide.getAll(userId);
    if (!this.ai.ready) {
      return (await this.planQuickly(turn)) ?? fromGuide(text, guide, 'no-key');
    }
    let question: Question | null = null;
    try {
      question = await this.prepare(turn, before.slice(-HISTORY), guide, file);
      const answer = await this.askAi(question);
      if (answer) return answer;
      if (!turn.actions.length) return fromGuide(text, guide, 'declined');
    } catch (error) {
      // Only its name: a wrong answer may be quoted in the message
      this.logger.warn(
        `No answer: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      if (!turn.actions.length) {
        return (
          (await this.planQuickly(turn)) ?? fromGuide(text, guide, 'failed')
        );
      }
      const told = question && (await this.tellWhatIsDone(question));
      if (told) return told;
    }
    return {
      content: 'I got this far, but could not finish. Have a look:',
      data: { actions: turn.actions },
    };
  }

  /** "Tomorrow between 13u and 16u I want to..." needs no AI. */
  private async planQuickly(turn: Turn): Promise<Answer | null> {
    const plan = quickPlan(turn.asked);
    if (!plan) return null;
    const overlaps = await this.actions.plan(turn, plan);
    const { day, startTime, endTime } = plan;
    const when = `${formatDay(day)}, ${startTime}${endTime ? ` to ${endTime}` : ''}`;
    return {
      content: [
        `It's in your planner: ${when}.`,
        overlaps.length && `At the same time: ${overlaps.join('; ')}.`,
      ]
        .filter(Boolean)
        .join(' '),
      data: { actions: turn.actions },
    };
  }

  /** Everything the AI gets with a message. */
  private async prepare(
    turn: Turn,
    history: ChatRow[],
    guide: Guide,
    file?: UploadedAttachment,
  ): Promise<Question> {
    const justPlanned = history
      .slice(-SAME_SUBJECT)
      .some(({ data }) =>
        data.actions?.some(({ step }) => step?.kind === DAYS),
      );
    const range = planRange(turn.asked);
    if (range || justPlanned) turn.open.add('planning');

    const context = await this.context.forChat(turn.userId, guide, history);
    let system = systemPrompt(context, turn.open.has('planning'));
    if (range) {
      // It would ask for this first
      const { content, isError } = await this.actions.run(
        turn,
        'know_them',
        range,
      );
      if (!isError) {
        system += `\n<known from="${range.from}" to="${range.to}">\n${content}\n</known>\nThat is what know_them gives for the days they ask for: go on with plan_days.`;
      }
    }
    const messages: Anthropic.MessageParam[] = [
      ...history
        .filter(({ content }) => content)
        .map(({ role, content }) => ({ role, content })),
      {
        role: 'user',
        content: toContent(turn.asked || 'See the file.', file),
      },
    ];
    // The conversation has to start with you
    while (messages[0].role === 'assistant') messages.shift();
    return { turn, system, messages, guide, file };
  }

  private async askAi(question: Question): Promise<Answer | null> {
    const { turn, system, messages, guide, file } = question;
    const { actions } = turn;
    const first = await this.ai.askWithTools(
      Reply,
      system,
      messages,
      { all: TOOLS, open: () => openTools(turn.open) },
      (name, input) => this.actions.run(turn, name, input),
    );
    if (!first) return null;
    const { reply, urls } = await this.lookFurther(first, question);
    if (reply.crisis) {
      return actions.length
        ? { ...CRISIS, data: { ...CRISIS.data, actions } }
        : CRISIS;
    }
    return {
      content: reply.reply.slice(0, 10000),
      data: {
        suggestions: toSuggestions(reply.suggestions, guide, urls),
        proposals: toProposals(reply.proposals, file),
        ...(actions.length && { actions }),
        goTo: reply.goTo,
      },
    };
  }

  /** Looking it up is extra: without it the first answer still stands. */
  private async lookFurther(
    first: z.infer<typeof Reply>,
    { turn, system, messages }: Question,
  ): Promise<{ reply: z.infer<typeof Reply>; urls: string[] }> {
    if (first.crisis || !first.lookUp || !this.ai.canLookUp) {
      return { reply: first, urls: [] };
    }
    const found = await this.ai.lookUp(first.lookUp).catch(() => null);
    if (!found?.text || !found.urls.length) return { reply: first, urls: [] };
    const done = turn.actions.map(({ label, title }) => `${label} ${title}`);
    const second = await this.ai
      .ask(
        Reply,
        `${system}\n<found>\n${JSON.stringify(found)}\n</found>\nYou already looked it up: lookUp is null now. You have no tools now; this is already done: ${JSON.stringify(done)}`,
        messages,
      )
      .catch(() => null);
    return { reply: second ?? first, urls: found.urls };
  }

  // It did what you asked but stopped before saying so: another one can
  private async tellWhatIsDone({
    turn: { asked, actions },
    system,
  }: Question): Promise<Answer | null> {
    const done = actions.map(({ label, title, detail, lines }) => ({
      label,
      title,
      detail,
      lines,
    }));
    const reply = await this.ai
      .ask(
        Reply,
        `${system}\nYou have no tools now. This is what you already did for their last message, and all of it: ${JSON.stringify(done)}. Only answer them about it; lookUp is null.`,
        [{ role: 'user', content: asked || 'See the file.' }],
      )
      .catch(() => null);
    if (!reply) return null;
    if (reply.crisis) return { ...CRISIS, data: { ...CRISIS.data, actions } };
    return { content: reply.reply.slice(0, 10000), data: { actions } };
  }
}
