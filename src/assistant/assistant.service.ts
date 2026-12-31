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
import {
  type ChatAction,
  type ChatData,
  chatMessage,
  type GuideStep,
  type Proposal,
  type Suggestion,
} from '../drizzle/schema';
import { type GuideSource } from '../common/enums';
import {
  addDays,
  dayRange,
  formatDay,
  localNow,
  today,
  weekStart,
} from '../common/dates';
import { CheckinService } from '../checkin/checkin.service';
import { matchGuide } from '../guide/guide.match';
import { GoalService } from '../goal/goal.service';
import { GuideService } from '../guide/guide.service';
import { missedInARow, weekProgress } from '../habit/habit.rules';
import { HabitService } from '../habit/habit.service';
import { InsightService } from '../insight/insight.service';
import { PlannerService } from '../planner/planner.service';
import { QuitService } from '../quit/quit.service';
import { UserService } from '../user/user.service';
import { ActionsService } from './actions.service';
import { KindsService } from './kinds.service';
import { PictureService } from './picture.service';
import { aboutThem } from './about-them';
import { quickPlan } from './quick-plan';
import { AiService, type Attachment, toBlock } from './ai.service';
import {
  PROPOSE_PROMPT,
  Proposals,
  Reply,
  systemPrompt,
} from './assistant.prompt';
import { CRISIS_REPLY, looksLikeCrisis } from './crisis';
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

type Guide = Awaited<ReturnType<GuideService['getAll']>>;
type Answer = { content: string; data: ChatData };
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
    let reply = await this.ai.askWithTools(
      Reply,
      system,
      messages,
      this.actions.tools as Anthropic.Tool[],
      (name, input) =>
        this.actions.run(userId, name, input, actions, earlier, text),
    );
    let urls: string[] = [];
    if (reply && !reply.crisis && reply.lookUp) {
      const first = reply;
      // Looking it up is extra: without it the first answer still stands
      const found = await this.ai.lookUp(reply.lookUp).catch(() => null);
      if (found?.text && found.urls.length) {
        urls = found.urls;
        const second = await this.ai
          .ask(
            Reply,
            `${system}\n<found>\n${JSON.stringify(found)}\n</found>\nYou already looked it up: lookUp is null now. You have no tools now; this is already done: ${JSON.stringify(actions.map(({ label, title }) => `${label} ${title}`))}`,
            messages,
          )
          .catch(() => null);
        reply = second ?? first;
      }
    }
    if (!reply) return null;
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

  // What the assistant gets to see. Nothing from Strava (its API agreement):
  // with workouts from there, neither the habits they complete
  private async system(
    userId: number,
    guide: Guide,
    history: History,
  ): Promise<string> {
    const day = today();
    const from = addDays(day, 1 - RECENT_DAYS);
    const week = weekStart(day);
    const [
      { name, settings },
      moods,
      nights,
      { days, hasStrava },
      patterns,
      habits,
      planner,
      { areas, goals, todos },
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
      this.planner.getOwn(userId, day, addDays(day, COMING_DAYS)),
      this.goals.getCurrent(userId),
      this.quits.getActive(userId, day),
      this.checkins.lastMood(userId),
      this.picture.lately(userId),
    ]);
    const shown = habits
      .filter(({ sport }) => !(hasStrava && sport))
      .map((habit) => {
        const { done, goal } = weekProgress(
          habit,
          habit.counts,
          settings.pauses,
          week,
          day,
        );
        return {
          id: habit.id,
          name: habit.name,
          thisWeek: `${done} of ${goal}`,
          // Days it was due, or weeks for a number of times a week
          skippedIn: habit.frequency === 'weekly' ? 'weeks' : 'days',
          skippedInARow: missedInARow(
            habit,
            habit.counts,
            settings.pauses,
            addDays(day, -1),
          ),
        };
      });
    const skipped = Math.max(0, ...shown.map((habit) => habit.skippedInARow));
    return systemPrompt({
      now: localNow(),
      days: dayRange(day, addDays(day, COMING_DAYS))
        // Small AIs count days wrong
        .map((date, index) =>
          [
            formatDay(date).slice(0, 3),
            date,
            ['(today)', '(tomorrow)', '(the day after tomorrow)'][index],
          ]
            .filter(Boolean)
            .join(' '),
        )
        .join(', '),
      changes: history.flatMap(({ data }) =>
        (data.actions ?? []).map(({ title, state, step }) => ({
          title,
          state,
          ...(step && { what: step.kind, key: step.key }),
        })),
      ),
      name,
      about: {
        ...aboutThem(settings.aboutMe, day),
        // The app shows their numbers
        peopleToCall: settings.emergencyContacts.map(({ name, kind }) => ({
          name,
          kind: kind ?? 'unknown',
        })),
      },
      // Firmer is no help in a hard week
      tone:
        lately.state === 'struggling'
          ? 'gentle'
          : toneFor(skipped, lastMood, settings.maxTone),
      guide: guide.map(
        ({ id, type, title, body, steps, tags, helped, uses }) => ({
          id,
          type,
          title,
          body,
          steps: steps.map((step) => step.text),
          tags,
          helped: helped === null ? null : Math.round(helped * 10) / 10,
          uses,
        }),
      ),
      recent: {
        lately,
        checkins: moods.map((row) => ({
          when: `${row.day} ${row.time}`,
          mood: row.mood,
          energy: row.energy,
          tags: row.tags,
          note: row.note?.slice(0, 500),
        })),
        sleep: nights.map((night) => ({
          day: night.day,
          bedtime: night.bedtime,
          wakeTime: night.wakeTime,
          rested: night.rested,
        })),
        days: days.map(({ day: d, breakfast, hangout, workout }) => ({
          day: d,
          breakfast: breakfast ?? 'no meals logged',
          sawFriends: hangout,
          ...(hasStrava ? {} : { moved: workout }),
        })),
        ...(hasStrava
          ? { sport: 'Kept out of your sight: draw no conclusions about it' }
          : {}),
        habits: shown,
        patterns: patterns.map((pattern) => pattern.text),
        planned: planner.map(({ notes: _, ...item }) => item),
        areas,
        goals: goals
          .filter(({ done }) => !done)
          .slice(0, 30)
          .map((row) => ({
            id: row.id,
            title: row.title,
            term: row.term,
            partOf: row.goalId,
            area: row.area,
            by: row.day,
            why: row.why?.slice(0, 200),
            steps: `${row.stepsDone} of ${row.steps} done`,
          })),
        // Most important first
        todos: todos
          .filter(({ done }) => !done)
          .slice(0, 40)
          .map((row) => ({
            id: row.id,
            title: row.title,
            goalId: row.goalId,
            term: row.term,
            area: row.area,
            by: row.day,
            remindAt: row.time,
          })),
        lettingGo: quits.map((quit) => ({
          id: quit.id,
          name: quit.name,
          why: quit.reason,
          insteadIWill: quit.plan,
          daysSinceLastTime: quit.daysFree,
          lastDays: `${quit.recent.free} of ${quit.recent.days} without`,
          triggers: quit.triggers.map(({ name: trigger }) => trigger),
          hardest: quit.hardest,
        })),
      },
    });
  }
}

// What the webapp needs; how to undo something stays here
const toMessage = ({
  userId: _USER,
  createdAt,
  data: { actions, ...data },
  ...row
}: typeof chatMessage.$inferSelect) => ({
  ...row,
  data: {
    ...data,
    ...(actions && {
      actions: actions.map(({ step: _STEP, ...action }) => action),
    }),
  },
  createdAt: `${createdAt.replace(' ', 'T')}Z`,
});

const CRISIS: Answer = { content: CRISIS_REPLY, data: { crisis: true } };

const toContent = (
  text: string,
  file?: Attachment,
): Anthropic.ContentBlockParam[] => [
  ...(file ? [toBlock(file)] : []),
  { type: 'text', text },
];

const toSteps = (steps: GuideStep[]): GuideStep[] =>
  steps
    .filter(({ text }) => text.trim())
    .slice(0, 30)
    .map(({ text, seconds }) => ({
      text: text.trim().slice(0, 500),
      seconds:
        seconds === null
          ? null
          : Math.min(3600, Math.max(5, Math.round(seconds))),
    }));

const toTags = (tags: string[]) =>
  tags
    .map((tag) => tag.trim().toLowerCase().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);

function toProposals(
  proposals: z.infer<typeof Proposals>['proposals'],
  file?: Attachment,
): Proposal[] {
  const source: GuideSource = !file
    ? 'me'
    : file.mimetype.startsWith('image/')
      ? 'photo'
      : 'file';
  return proposals.slice(0, 10).map((proposal) => ({
    type: proposal.type,
    title: proposal.title.slice(0, 150),
    body: proposal.body.slice(0, 10000),
    steps: toSteps(proposal.steps),
    tags: toTags(proposal.tags),
    source,
  }));
}

const fromEntry = (entry: Guide[number], why: string): Suggestion => ({
  guideId: entry.id,
  title: entry.title,
  why,
  steps: entry.steps,
  tags: entry.tags,
  sourceUrl: null,
});

// Yours as they are in the guide book; new ones only from a page that was
// really found
function toSuggestions(
  suggestions: z.infer<typeof Reply>['suggestions'],
  guide: Guide,
  urls: string[],
): Suggestion[] {
  return suggestions.slice(0, 3).flatMap((suggestion) => {
    if (suggestion.guideId !== null) {
      const entry = guide.find(({ id }) => id === suggestion.guideId);
      return entry ? [fromEntry(entry, suggestion.why.slice(0, 500))] : [];
    }
    if (!suggestion.sourceUrl || !urls.includes(suggestion.sourceUrl)) {
      return [];
    }
    return [
      {
        guideId: null,
        title: suggestion.title.slice(0, 150),
        why: suggestion.why.slice(0, 500),
        steps: toSteps(suggestion.steps),
        tags: toTags(suggestion.tags),
        sourceUrl: suggestion.sourceUrl,
      },
    ];
  });
}

/** The answer without AI: what fits in the guide book. */
function fromGuide(
  text: string,
  guide: Guide,
  reason: 'no-key' | 'failed' | 'declined',
): Answer {
  const suggestions = matchGuide(guide, text).map((entry) =>
    fromEntry(
      entry,
      entry.helped === null
        ? "You haven't tried this one yet."
        : `It helped you ${entry.helped.toFixed(1)} out of 5 before.`,
    ),
  );
  const why = {
    'no-key': '',
    failed: "I can't think along right now, but your guide book is here. ",
    declined: "I can't help with that one myself. ",
  }[reason];
  const content = suggestions.length
    ? `${why}Thank you for telling me. This is what your guide book has for it:`
    : guide.length
      ? `${why}I couldn't find anything in your guide book for this. Try naming the feeling, like "anxious" or "can't sleep".`
      : `${why}Your guide book is still empty. Add a method that helps you, and I can bring it up when you need it.`;
  return { content, data: { suggestions } };
}
