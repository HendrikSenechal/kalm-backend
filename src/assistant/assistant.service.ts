import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type Anthropic from '@anthropic-ai/sdk';
import { type z } from 'zod';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { chatMessage } from '../drizzle/schema';
import { type ChatAction, type Proposal } from '../drizzle/schema.types';
import { addDays, localNow, today, weekStart } from '../common/dates';
import { CheckinService } from '../checkin/checkin.service';
import { GoalService } from '../goal/goal.service';
import { GuideService } from '../guide/guide.service';
import { HabitService } from '../habit/habit.service';
import { InsightService } from '../insight/insight.service';
import { PlannerService } from '../planner/planner.service';
import { QuitService } from '../quit/quit.service';
import { UserService } from '../user/user.service';
import { ActionsService } from './actions.service';
import { KindsService } from './kinds.service';
import { PictureService } from './picture.service';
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
  changesIn,
  guideBook,
  habitsThisWeek,
  namedDaysFrom,
  recently,
  whoTheyAre,
} from './chat-context';
import { quickPlan } from './quick-plan';
import { AiService, type Attachment } from './ai.service';
import {
  PROPOSE_PROMPT,
  Proposals,
  Reply,
  systemPrompt,
} from './assistant.prompt';
import { looksLikeCrisis } from './crisis';
import { toneFor } from './tone';

const LISTED = 100;
// How much of the conversation the assistant remembers
const HISTORY = 20;
const RECENT_DAYS = 7;
const COMING_DAYS = 14;
// Messages in which it may have planned what's still ahead
const PLANNED_IN = 300;

interface UploadedAttachment extends Attachment {
  originalname: string;
}

type History = Awaited<ReturnType<AssistantService['getRows']>>;

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly ai: AiService,
    private readonly users: UserService,
    private readonly guide: GuideService,
    private readonly insight: InsightService,
    private readonly checkins: CheckinService,
    private readonly goals: GoalService,
    private readonly quits: QuitService,
    private readonly planner: PlannerService,
    private readonly habits: HabitService,
    private readonly actions: ActionsService,
    private readonly kinds: KindsService,
    private readonly picture: PictureService,
  ) {}

  async getMessages(userId: number, limit = LISTED) {
    return (await this.getRows(userId, limit)).map(toMessage);
  }

  private async getRows(userId: number, limit: number) {
    const rows = await this.db
      .select()
      .from(chatMessage)
      .where(eq(chatMessage.userId, userId))
      .orderBy(desc(chatMessage.id))
      .limit(limit);
    return rows.reverse();
  }

  /** Undoes something it did, or deletes what it asked about. */
  async tap(userId: number, id: number, index: number) {
    const [row] = await this.db
      .select()
      .from(chatMessage)
      .where(and(eq(chatMessage.id, id), eq(chatMessage.userId, userId)));
    const action = row?.data.actions?.[index];
    if (!action?.step) throw new NotFoundException('Nothing to do there');
    await this.actions.step(userId, action.step);
    const { step: _, ...rest } = action;
    const actions = row.data.actions!.with(index, {
      ...rest,
      state: action.state === 'asked' ? 'deleted' : 'undone',
      step: null,
    });
    const data = { ...row.data, actions };
    await this.db
      .update(chatMessage)
      .set({ data })
      .where(eq(chatMessage.id, id));
    return toMessage({ ...row, data });
  }

  async clear(userId: number): Promise<void> {
    await this.db.delete(chatMessage).where(eq(chatMessage.userId, userId));
  }

  /** Your message and the answer to it. */
  async send(userId: number, text: string, file?: UploadedAttachment) {
    if (!text && !file) throw new BadRequestException('Say something first');
    const history = await this.getRows(userId, HISTORY);
    await this.db.insert(chatMessage).values({
      userId,
      role: 'user',
      content: text,
      data: file ? { attachment: file.originalname.slice(0, 200) } : {},
    });
    const { content, data } = await this.answer(userId, text, history, file);
    await this.db
      .insert(chatMessage)
      .values({ userId, role: 'assistant', content, data });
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
    history: History,
    file?: UploadedAttachment,
  ): Promise<Answer> {
    // First, and without AI: whatever else happens, this is never missed
    if (looksLikeCrisis(text)) return CRISIS;

    const guide = await this.guide.getAll(userId);
    if (!this.ai.ready) {
      return (
        (await this.planWithoutAi(userId, text)) ??
        fromGuide(text, guide, 'no-key')
      );
    }
    // Filled while it works, so nothing it did goes unseen when it fails
    const actions: ChatAction[] = [];
    try {
      const answer = await this.askAi(
        userId,
        text,
        history,
        guide,
        actions,
        file,
      );
      if (answer) return answer;
      if (!actions.length) return fromGuide(text, guide, 'declined');
    } catch (error) {
      // Only its name: a wrong answer may be quoted in the message
      this.logger.warn(
        `No answer: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      if (!actions.length) {
        return (
          (await this.planWithoutAi(userId, text)) ??
          fromGuide(text, guide, 'failed')
        );
      }
      const told = await this.tellWhatIsDone(
        userId,
        text,
        history,
        guide,
        actions,
      );
      if (told) return told;
    }
    return {
      content: 'I got this far, but could not finish. Have a look:',
      data: { actions },
    };
  }

  // It did what you asked but stopped before saying so: another one can
  private async tellWhatIsDone(
    userId: number,
    text: string,
    history: History,
    guide: Guide,
    actions: ChatAction[],
  ): Promise<Answer | null> {
    const system = await this.system(userId, guide, history);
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
        [{ role: 'user', content: text || 'See the file.' }],
      )
      .catch(() => null);
    if (!reply) return null;
    if (reply.crisis) return { ...CRISIS, data: { ...CRISIS.data, actions } };
    return { content: reply.reply.slice(0, 10000), data: { actions } };
  }

  /** "Tomorrow between 13u and 16u I want to..." also works without a key. */
  private async planWithoutAi(
    userId: number,
    text: string,
  ): Promise<Answer | null> {
    const plan = quickPlan(text);
    if (!plan) return null;
    const action = await this.kinds.save(userId, 'plan', plan);
    return { content: "It's in your planner.", data: { actions: [action] } };
  }

  private async askAi(
    userId: number,
    text: string,
    history: History,
    guide: Guide,
    actions: ChatAction[],
    file?: UploadedAttachment,
  ): Promise<Answer | null> {
    const system = await this.system(userId, guide, history);
    const messages: Anthropic.MessageParam[] = [
      ...history
        .filter(({ content }) => content)
        .map(({ role, content }) => ({ role, content })),
      { role: 'user', content: toContent(text || 'See the file.', file) },
    ];
    // The conversation has to start with you
    while (messages[0].role === 'assistant') messages.shift();

    // Further back than the conversation it gets: what it planned stays its own
    const earlier = (await this.getRows(userId, PLANNED_IN)).flatMap(
      ({ data }) => data.actions ?? [],
    );
    const first = await this.ai.askWithTools(
      Reply,
      system,
      messages,
      this.actions.tools as Anthropic.Tool[],
      (name, input) =>
        this.actions.run(userId, name, input, actions, earlier, text),
    );
    if (!first) return null;
    const { reply, urls } = await this.lookFurther(
      first,
      system,
      messages,
      actions,
    );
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
    system: string,
    messages: Anthropic.MessageParam[],
    actions: ChatAction[],
  ): Promise<{ reply: z.infer<typeof Reply>; urls: string[] }> {
    if (first.crisis || !first.lookUp) return { reply: first, urls: [] };
    const found = await this.ai.lookUp(first.lookUp).catch(() => null);
    if (!found?.text || !found.urls.length) return { reply: first, urls: [] };
    const done = actions.map(({ label, title }) => `${label} ${title}`);
    const second = await this.ai
      .ask(
        Reply,
        `${system}\n<found>\n${JSON.stringify(found)}\n</found>\nYou already looked it up: lookUp is null now. You have no tools now; this is already done: ${JSON.stringify(done)}`,
        messages,
      )
      .catch(() => null);
    return { reply: second ?? first, urls: found.urls };
  }

  /** The instructions, with what it gets to see of them. */
  private async system(
    userId: number,
    guide: Guide,
    history: History,
  ): Promise<string> {
    const day = today();
    const from = addDays(day, 1 - RECENT_DAYS);
    const until = addDays(day, COMING_DAYS);
    const week = weekStart(day);
    const [
      { name, settings },
      moods,
      nights,
      facts,
      patterns,
      allHabits,
      planned,
      goals,
      quits,
      lastMood,
      lately,
    ] = await Promise.all([
      this.users.getProfile(userId),
      this.checkins.getRange(userId, from, day),
      this.checkins.getSleep(userId, from, day),
      this.insight.facts(userId, from, day),
      this.insight.insights(userId, true),
      this.habits.withCounts(userId, addDays(week, -37), addDays(week, 6)),
      this.planner.getOwn(userId, day, until),
      this.goals.getCurrent(userId),
      this.quits.getActive(userId, day),
      this.checkins.lastMood(userId),
      this.picture.lately(userId),
    ]);
    const habits = habitsThisWeek(allHabits, settings, day, facts.hasStrava);
    const skipped = Math.max(0, ...habits.map((habit) => habit.skippedInARow));
    return systemPrompt({
      now: localNow(),
      days: namedDaysFrom(day, until),
      changes: changesIn(history),
      name,
      about: whoTheyAre(settings, day),
      // Firmer is no help in a hard week
      tone:
        lately.state === 'struggling'
          ? 'gentle'
          : toneFor(skipped, lastMood, settings.maxTone),
      guide: guideBook(guide),
      recent: recently({
        lately,
        moods,
        nights,
        facts,
        habits,
        patterns,
        planned,
        goals,
        quits,
      }),
    });
  }
}
