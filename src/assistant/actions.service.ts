import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { type ChatAction, type ChatStep } from '../drizzle/schema';
import {
  addDays,
  fromMinutes,
  localNow,
  toMinutes,
  today,
} from '../common/dates';
import { toDto } from '../lib/validation';
import {
  SaveCheckinDto,
  SaveDayPlanDto,
  SaveSleepDto,
} from '../checkin/checkin.dto';
import { CheckinService } from '../checkin/checkin.service';
import { SaveFriendDto, SaveHangoutDto } from '../friend/friend.dto';
import { FriendService } from '../friend/friend.service';
import { SaveGoalDto, SaveTodoDto } from '../goal/goal.dto';
import { termFor } from '../goal/goal.rules';
import { GoalService } from '../goal/goal.service';
import { SaveGuideEntryDto } from '../guide/guide.dto';
import { GuideService } from '../guide/guide.service';
import { LogHabitDto, SaveHabitDto } from '../habit/habit.dto';
import { HabitService } from '../habit/habit.service';
import { SaveIdeaDto, SaveListDto, SaveNoteDto } from '../idea/idea.dto';
import { type ListKey } from '../common/enums';
import { SaveJournalDto } from '../journal/journal.dto';
import { JournalService } from '../journal/journal.service';
import { IdeaService } from '../idea/idea.service';
import { SaveMealDto, WaterDto } from '../meal/meal.dto';
import { MealService } from '../meal/meal.service';
import { SavePlannerItemDto } from '../planner/planner.dto';
import { PlannedDayStore } from '../planner/planned-day.store';
import { PlannerService } from '../planner/planner.service';
import { SaveQuitDto, SaveQuitLogDto } from '../quit/quit.dto';
import { QuitService } from '../quit/quit.service';
import {
  LogRoutineDto,
  RoutineTimeDto,
  SaveRoutineDto,
} from '../routine/routine.dto';
import { RoutineService } from '../routine/routine.service';
import { SettingsDto, UpdateProfileDto } from '../user/user.dto';
import { UserService } from '../user/user.service';
import { SaveWorkoutDto } from '../workout/workout.dto';
import { WorkoutService } from '../workout/workout.service';
import {
  isKind,
  type KindName,
  KINDS,
  Look,
  Remove,
  TOOLS,
} from './actions.kinds';
import { changed, describeAction, merge } from './actions.rules';
import { AiService } from './ai.service';
import { STEPS_PROMPT } from './assistant.prompt';
import { type Block } from './draft-days';
import { PictureService } from './picture.service';
import { ScheduleService } from './schedule.service';
import {
  applyTo,
  daysSaidSomethingAbout,
  isWholeWeek,
  describeDay,
  namedDays,
  MOST_ITEMS,
  PlanDays,
  Range,
  sortOut,
  Steps,
} from './plan-days';
import { type MovedRoutine } from '../drizzle/schema';

const EVER = ['1000-01-01', '9999-12-31'] as const;
const MOST_ROWS = 200;
const MOST_ACTIONS = 25;

// Saved part by part, so undoing one leaves the others alone
const PARTS = new Set<KindName>(['settings', 'profile']);

// The step of a day planned at once: not a kind, but many items of one
const DAYS = 'days';

type Values = Record<string, unknown>;
type Key = ChatStep['key'];
type Row = Values & { id?: number };

interface Kind {
  /** What there is, on those days if it has any. */
  list(userId: number, from: string, to: string): Promise<object[]>;
  /** One as it is now; for what has an id, found in `list` when left out. */
  read?(userId: number, key: Key): Promise<Values | null>;
  /** Checked like its own screen's form; the id when it's new. */
  save(userId: number, key: Key, values: Values): Promise<unknown>;
  remove?(userId: number, key: Key): Promise<void>;
  /** What a new one has when nothing is said about it. */
  defaults?(): Values;
}

interface PlannedItem {
  id: number;
  title: string;
  startTime?: string | null;
}

const plannedIds = (actions: ChatAction[]) =>
  actions
    .filter(({ state, step }) => state === 'done' && step?.kind === DAYS)
    .flatMap(({ step }) => step!.key.ids ?? []);

interface ToolResult {
  content: string;
  isError?: boolean;
}

/**
 * Does in the app what you ask the assistant: with the services and checks of
 * the app's own screens, so it can't save what you couldn't. Everything it
 * does can be undone, and deleting waits for your tap.
 */
@Injectable()
export class ActionsService {
  private readonly logger = new Logger(ActionsService.name);
  readonly tools = TOOLS;
  // By the actions of a message: what was added after the draft was shown, and
  // the days it planned
  private readonly turns = new WeakMap<
    ChatAction[],
    { hidden: number[]; plan?: Values }
  >();

  constructor(
    private readonly planner: PlannerService,
    private readonly plannedDays: PlannedDayStore,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly checkins: CheckinService,
    private readonly meals: MealService,
    private readonly workouts: WorkoutService,
    private readonly friends: FriendService,
    private readonly guide: GuideService,
    private readonly quits: QuitService,
    private readonly goals: GoalService,
    private readonly ideas: IdeaService,
    private readonly journal: JournalService,
    private readonly users: UserService,
    private readonly picture: PictureService,
    private readonly schedule: ScheduleService,
    private readonly ai: AiService,
  ) {}

  /**
   * Runs one of the tools; what it changed is added to `actions`. `earlier`
   * is what it did before in this conversation.
   */
  async run(
    userId: number,
    name: string,
    input: unknown,
    actions: ChatAction[],
    earlier: ChatAction[] = [],
    // Their message
    asked = '',
  ): Promise<ToolResult> {
    try {
      if (name === 'look') return ok(await this.look(userId, input));
      if (name === 'know_them') {
        const { from, to } = Range.parse(input);
        this.turns.set(actions, { hidden: [] });
        return ok(
          await this.picture.forPlanning(
            userId,
            from,
            to,
            await this.replannable(userId, from, to, [...earlier, ...actions]),
          ),
        );
      }
      if (name === 'plan_days') {
        return ok(await this.planDays(userId, input, actions, earlier, asked));
      }
      if (actions.length >= MOST_ACTIONS) {
        throw new BadRequestException(
          'That is enough for one message: tell them what is left',
        );
      }
      if (name === 'delete') {
        actions.push(await this.askToRemove(userId, input));
        return ok({
          asked: 'They still have to confirm it, it is not deleted yet',
        });
      }
      const kind = name.replace(/^save_/, '');
      if (!isKind(kind)) throw new NotFoundException('No such tool');
      const action = await this.save(userId, kind, input);
      actions.push(action);
      if (kind === 'plan' && !(input as Row).id) {
        const again = await this.planAround(
          userId,
          action,
          actions,
          earlier,
          asked,
        );
        // In place of what plan_days said
        if (again) return ok({ ...again, about: 'Planned again around it' });
      }
      return ok({ saved: action.title, key: action.step?.key });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return { content: z.prettifyError(error), isError: true };
      }
      if (error instanceof HttpException) {
        return { content: JSON.stringify(error.getResponse()), isError: true };
      }
      // Without the values: they're personal
      this.logger.warn(
        `${name}: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      return { content: 'That did not work', isError: true };
    }
  }

  /** Something new, or a change to what there is. */
  async save(
    userId: number,
    kind: KindName,
    input: unknown,
  ): Promise<ChatAction> {
    const { key: keyShape, shape } = KINDS[kind];
    const key = z.object(keyShape as z.ZodRawShape).parse(input) as Key;
    // Unknown fields are refused by the DTO, so it hears about them
    const change = Object.fromEntries(
      Object.entries(input as Values).filter(([name]) => !(name in keyShape)),
    );
    if (!Object.keys(change).length) {
      throw new BadRequestException('Say what to save');
    }
    const isNew = 'id' in keyShape && !key.id;
    const before = isNew ? null : await this.read(userId, kind, key);
    if (!isNew && !before) throw new NotFoundException('No such item');

    const names = Object.keys(shape);
    const old = before && pick(before, names);
    const values = merge(old ?? this.kinds[kind].defaults?.() ?? {}, change);
    const made = await this.kinds[kind].save(userId, key, values);
    return {
      ...describeAction(
        kind,
        { ...before, ...values },
        old ? changed(old, change) : change,
        isNew,
        key,
      ),
      state: 'done',
      step: isNew
        ? { kind, key: { ...key, id: (made as { id: number }).id } }
        : {
            kind,
            key,
            values: PARTS.has(kind) ? pick(old!, Object.keys(change)) : old!,
          },
    };
  }

  /** Undoes a change, or deletes what was waiting for your tap. */
  async step(userId: number, { kind, key, values }: ChatStep): Promise<void> {
    if (kind === DAYS) return this.undoDay(userId, key, values);
    if (!isKind(kind)) throw new NotFoundException();
    if (values) await this.kinds[kind].save(userId, key, values);
    else await this.kinds[kind].remove!(userId, key);
  }

  // Whole days in one go: what fits is saved, and it hears why the rest isn't
  private async planDays(
    userId: number,
    input: unknown,
    actions: ChatAction[],
    earlier: ChatAction[],
    asked: string,
  ) {
    const {
      noticed,
      days,
      work,
      appointments = [],
      replace = [],
    } = PlanDays.parse({
      noticed: [],
      ...(input as Values),
    });
    const { from, to } = Range.parse(input);
    const hidden = [...(this.turns.get(actions)?.hidden ?? [])];
    if (days.some(({ add = [] }) => add.length > MOST_ITEMS)) {
      throw new BadRequestException(`At most ${MOST_ITEMS} items`);
    }
    // Only its own planning gives way: yours takes a tap to delete
    const before = [...earlier, ...actions];
    const own = new Set(plannedIds(before));
    if (replace.some((id) => !own.has(id))) {
      throw new BadRequestException(
        'replace is only for items you planned with plan_days in this conversation',
      );
    }
    // Days done over: what it planned there before goes, not what they
    // changed since. A day nothing is said about stays as it was planned
    const about = daysSaidSomethingAbout({ days, work });
    const isNamed = namedDays(asked, today());
    const isKept = (on: string) =>
      (!isWholeWeek(asked) && about.size > 0 && !about.has(on)) ||
      (isNamed !== null && !isNamed(on));
    const isOver = (on: string) =>
      !isKept(on) &&
      days.find((one) => one.day === on)?.fullness !== 'only_added';
    const over = await this.replannable(userId, from, to, before);
    const day = today();
    const old = (await this.planner.getOwn(userId, day, EVER[1])).filter(
      ({ id, done, day: on }) =>
        !done && (replace.includes(id) || (over.includes(id) && isOver(on))),
    );
    // In the planner first, as theirs: the rest goes around it
    const told = appointments.filter(({ day: on }) => on >= day);
    for (const item of told) {
      const there = await this.planner.getOwn(userId, item.day, item.day);
      if (there.some(({ startTime }) => startTime === item.startTime)) continue;
      const action = await this.save(userId, 'plan', item);
      actions.push(action);
      hidden.push(action.step!.key.id!);
    }
    // The same blocks as it saw, so without what was added since
    const {
      draft,
      larger,
      shifted: drafted,
    } = await this.picture.draft(userId, from < day ? day : from, to, [
      ...over,
      ...hidden,
    ]);
    const planned = new Set(
      (await this.planner.getOwn(userId, day, to))
        .filter(({ id }) => over.includes(id))
        .map((item) => item.day),
    );
    const isLeft = (on: string) =>
      (isNamed !== null && !isNamed(on)) || (isKept(on) && planned.has(on));
    const blocks = draft.filter((block) => !isLeft(block.day));
    const shifted = await this.schedule.shifted(
      userId,
      from < day ? day : from,
      to,
      old.map(({ id }) => id),
    );
    // What's done over, and the evening before and morning after it
    const isShifted = (on: string) =>
      on >= from && on <= to
        ? !isLeft(on) &&
          (days.find((one) => one.day === on)?.fullness !== 'only_added' ||
            told.some((item) => item.day === on))
        : true;
    const steps = await this.withSteps(blocks, work, larger);
    this.turns.set(actions, {
      hidden,
      plan: { ...(input as Values), work: steps, appointments: [] },
    });
    // The draft didn't know of a late night that was added since
    const later = blocks.map((block) => {
      const start = shifted.find((one) => one.day === block.day)?.from;
      const then = drafted.find((one) => one.day === block.day);
      if (!start || !then || block.startTime >= start) return block;
      const minutes = toMinutes(start) - toMinutes(then.from ?? then.wake);
      return {
        ...block,
        startTime: fromMinutes(toMinutes(block.startTime) + minutes),
        endTime: fromMinutes(toMinutes(block.endTime) + minutes),
      };
    });
    const items = applyTo(later, {
      days: days.filter(({ day: on }) => !isLeft(on)),
      work: steps,
    });
    const last = items
      .map((one) => one.day)
      .reduce((a, b) => (b > a ? b : a), day);
    const { taken, there, now } = await this.schedule.taken(
      userId,
      day,
      last,
      old.map(({ id }) => id),
      shifted.filter((one) => isShifted(one.day)),
    );
    const { fits, skipped } = sortOut(items, taken, there, now);
    const moved = await this.schedule.routinesToMove(
      userId,
      shifted.filter((one) => isShifted(one.day)),
      from,
      to,
      now,
    );
    // All checked before anything is saved
    const dtos = await Promise.all(
      fits.map((item) =>
        toDto(SavePlannerItemDto, {
          ...item,
          endTime: item.startTime ? item.endTime : null,
          done: false,
        }),
      ),
    );
    const changed = [
      ...new Set([
        ...[...dtos, ...old].map((item) => item.day),
        ...moved.keys(),
      ]),
    ].sort();
    const saved: Values[] = [];
    for (const on of changed) {
      const added = dtos.filter((item) => item.day === on);
      const removed = old.filter((item) => item.day === on);
      const ids: number[] = [];
      for (const dto of added) {
        const { id } = await this.planner.create(userId, dto);
        ids.push(id);
        saved.push({ id, day: on, title: dto.title });
      }
      for (const { id } of removed) await this.planner.remove(userId, id);
      const routines = moved.get(on) ?? [];
      for (const { id, startTime } of routines) {
        await this.routines.setDay(
          userId,
          id,
          on,
          startTime ? { startTime, chosen: false } : null,
        );
      }
      // From now on it's rearranged when something changes; what they just
      // told keeps its time
      const isMarked =
        on >= from &&
        on <= to &&
        on >= day &&
        (await this.plannedDays.mark(userId, on, hidden));
      actions.push({
        ...describeDay(
          on,
          added,
          removed.length,
          routines.map(({ title, now: startTime, usual }) => ({
            title: usual ? `${title} (usually ${usual})` : title,
            startTime,
          })),
        ),
        state: 'done',
        step: {
          kind: DAYS,
          key: { day: on, ids },
          values: {
            // To see later what they changed themselves
            planned: added.map(({ title, startTime }, index) => ({
              id: ids[index],
              title,
              startTime,
            })),
            removed: removed.map(({ id: _, ...item }) => item),
            ...(isMarked && { marked: true }),
            ...(routines.length && {
              routines: routines.map(({ id, title, startTime, was }) => ({
                id,
                title,
                startTime,
                was,
              })),
            }),
          },
        },
      });
    }
    // So it never says a day is free when it isn't
    const free = days.filter(
      ({ day: on, fullness }) => fullness === 'free' && !isLeft(on),
    );
    const stillThere = (await this.planner.getOwn(userId, from, to))
      .filter(
        ({ id, day: on }) =>
          free.some((one) => one.day === on) &&
          !saved.some((item) => item.id === id),
      )
      .map(({ id, day: on, title }) => ({ id, day: on, title }));
    return {
      ...(!changed.length && {
        nothingChanged: 'Nothing was saved or removed: say so',
      }),
      ...(stillThere.length && {
        stillThere,
        about:
          'They planned these themselves: they are still there. Name them and ask whether they should go',
      }),
      saved,
      ...(moved.size && {
        routinesMoved: [...moved].flatMap(([on, routines]) =>
          routines.map(({ title, now: at }) => `${title}: ${at} on ${on}`),
        ),
      }),
      // For the answer: it's the why they want to hear
      tellThem: noticed,
      ...(skipped.length && {
        notSaved: skipped,
        hint: 'Only these: give them another time, or leave them out',
      }),
    };
  }

  /**
   * Something with a time added after the days of this message were planned,
   * as small AIs do with "I also have a party": plans them again around it.
   */
  private async planAround(
    userId: number,
    action: ChatAction,
    actions: ChatAction[],
    earlier: ChatAction[],
    asked: string,
  ) {
    const turn = this.turns.get(actions);
    if (!turn) return;
    const id = action.step!.key.id!;
    turn.hidden.push(id);
    if (!turn.plan) return;
    const { from, to } = Range.parse(turn.plan);
    const added = (await this.planner.getOwn(userId, from, to)).find(
      (item) => item.id === id,
    );
    if (!added?.startTime) return;
    for (const planned of actions.filter(({ step }) => step?.kind === DAYS)) {
      await this.undoDay(userId, planned.step!.key, planned.step!.values);
      actions.splice(actions.indexOf(planned), 1);
    }
    return this.planDays(userId, turn.plan, actions, earlier, asked);
  }

  // Small AIs leave these out: without them the same title is on every day
  private async withSteps(
    blocks: Block[],
    work: z.infer<typeof Steps>['work'] = [],
    goals: object[],
  ) {
    const missing = blocks.filter(
      ({ id, kind }) =>
        kind === 'work' && !work.some(({ block }) => block === id),
    );
    if (!missing.length) return work;
    const found = await this.ai
      .ask(Steps, STEPS_PROMPT, [
        {
          role: 'user',
          content: JSON.stringify({
            goals,
            blocks: missing.map(({ id, day, title, startTime, endTime }) => ({
              block: id,
              day,
              time: `${startTime} to ${endTime}`,
              task: title,
            })),
          }),
        },
      ])
      // The plan is good without them too
      .catch(() => null);
    return [...work, ...(found?.work ?? [])];
  }

  /** What it planned itself on these days, still as it was. */
  private async replannable(
    userId: number,
    from: string,
    to: string,
    before: ChatAction[],
  ): Promise<number[]> {
    const ids = plannedIds(before);
    const was = new Map(
      before.flatMap(({ step }) =>
        ((step?.values?.planned ?? []) as PlannedItem[]).map(
          (item) => [item.id, { ...item, day: step!.key.day }] as const,
        ),
      ),
    );
    // The app itself can have moved them since, on a planned day
    const places = await this.plannedDays.untouched(userId, from, to);
    return (await this.planner.getOwn(userId, from, to)).flatMap((item) => {
      const old = was.get(item.id);
      const isMoved = places.get(item.id) === item.startTime;
      const isSame =
        !old ||
        (old.title === item.title &&
          (isMoved || (old.startTime ?? null) === item.startTime) &&
          item.day === old.day);
      return ids.includes(item.id) && !item.done && isSame ? [item.id] : [];
    });
  }

  // What was planned goes, and what it took the place of comes back
  private async undoDay(
    userId: number,
    { ids = [], day }: Key,
    values?: Values,
  ) {
    if (day && values?.marked) await this.plannedDays.unmark(userId, day);
    const moved = (values?.routines ?? []) as MovedRoutine[];
    if (day && moved.length) {
      const [routines, days] = await Promise.all([
        this.routines.getAll(userId),
        this.routines.getDays(userId, day, day),
      ]);
      for (const { id, startTime, was } of moved) {
        const at = days.find(({ routineId }) => routineId === id)?.startTime;
        // Removed, or put at another time since
        if (!routines.some((one) => one.id === id)) continue;
        if ((at ?? null) !== startTime) continue;
        await this.routines.setDay(userId, id, day, was);
      }
    }
    for (const id of ids) {
      try {
        await this.planner.remove(userId, id);
      } catch (error) {
        // Deleted by hand in the meantime
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    for (const item of (values?.removed ?? []) as Values[]) {
      await this.planner.create(userId, await toDto(SavePlannerItemDto, item));
    }
    // Was it planned already, then it is as it's back now
    if (day && !values?.marked) {
      const [planned] = await this.plannedDays.getFrom(userId, day, day);
      if (planned) await this.plannedDays.mark(userId, day);
    }
  }

  private async look(userId: number, input: unknown) {
    const { what, from, to } = Look.parse(input);
    const day = today();
    const start = from ?? addDays(day, -7);
    const end = to ?? addDays(day, 14);
    if (start > end) throw new BadRequestException('from is after to');
    const rows = await this.kinds[what].list(userId, start, end);
    return {
      items: rows.slice(0, MOST_ROWS).map((row) => ({
        ...row,
        userId: undefined,
      })),
      ...(rows.length > MOST_ROWS && { more: rows.length - MOST_ROWS }),
      ...(what === 'plan' && {
        calendarBusy: (await this.planner.getRange(userId, start, end)).events
          // Only when, and of which calendar: what's in it stays private
          .map(({ calendar, day: on, startTime, endTime }) => ({
            calendar,
            day: on,
            from: startTime ?? 'all day',
            to: endTime,
          })),
      }),
    };
  }

  private async askToRemove(
    userId: number,
    input: unknown,
  ): Promise<ChatAction> {
    const { what, id, lettingGoId } = Remove.parse(input);
    const key: Key = { id, ...(lettingGoId && { lettingGoId }) };
    const found = await this.read(userId, what, key);
    if (!found) throw new NotFoundException('No such item');
    return {
      ...describeAction(what, found, {}, false, key),
      state: 'asked',
      step: { kind: what, key },
    };
  }

  private async read(
    userId: number,
    name: KindName,
    key: Key,
  ): Promise<Values | null> {
    const kind = this.kinds[name];
    if (kind.read) return kind.read(userId, key);
    const rows = (await kind.list(userId, ...EVER)) as Row[];
    return rows.find(({ id }) => id === key.id) ?? null;
  }

  private readonly kinds: Record<KindName, Kind> = {
    plan: {
      list: (userId, from, to) => this.planner.getOwn(userId, from, to),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SavePlannerItemDto, values);
        return id
          ? this.planner.update(userId, id, dto)
          : this.planner.create(userId, dto);
      },
      remove: (userId, { id }) => this.planner.remove(userId, id!),
      defaults: () => ({ day: today(), done: false }),
    },
    todo: {
      list: async (userId) => (await this.goals.getAll(userId)).todos,
      save: async (userId, { id }, values) => {
        // On the card it says which list it's on
        if (!values.goalId && !values.term) {
          values.term = termFor((values.day as string) ?? null, today());
        }
        const dto = await toDto(SaveTodoDto, values);
        return id
          ? this.goals.updateTodo(userId, id, dto)
          : this.goals.createTodo(userId, dto);
      },
      remove: (userId, { id }) => this.goals.removeTodo(userId, id!),
      defaults: () => ({ done: false }),
    },
    goal: {
      list: async (userId) => (await this.goals.getAll(userId)).goals,
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveGoalDto, values);
        return id
          ? this.goals.updateGoal(userId, id, dto)
          : this.goals.createGoal(userId, dto);
      },
      remove: (userId, { id }) => this.goals.removeGoal(userId, id!),
      defaults: () => ({ term: 'medium', done: false }),
    },
    idea: this.listKind('ideas'),
    reading: this.listKind('reading'),
    note: {
      list: (userId) => this.ideas.getNotes(userId),
      save: async (userId, { id }, values) =>
        this.ideas.saveNote(
          userId,
          id ?? null,
          await toDto(SaveNoteDto, values),
        ),
      remove: (userId, { id }) => this.ideas.removeNote(userId, id!),
      defaults: () => ({ done: false }),
    },
    note_list: {
      list: (userId) => this.ideas.getOwnLists(userId),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveListDto, values);
        return id
          ? this.ideas.updateList(userId, `n${id}`, dto)
          : this.ideas.createList(userId, dto);
      },
      remove: (userId, { id }) => this.ideas.removeList(userId, `n${id!}`),
    },
    habit: {
      // Without the counts: a workout from Strava may be behind them
      list: async (userId) =>
        (await this.habits.getAll(userId)).map(({ week: _, ...row }) => row),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveHabitDto, values);
        return id
          ? this.habits.update(userId, id, dto)
          : this.habits.create(userId, dto);
      },
      remove: (userId, { id }) => this.habits.remove(userId, id!),
      defaults: () => ({
        icon: 'star',
        timeOfDay: 'anytime',
        frequency: 'daily',
        weekdays: [],
        every: 1,
        target: 1,
        archived: false,
      }),
    },
    habit_log: {
      list: (userId, from, to) => this.habits.getLogs(userId, from, to),
      read: async (userId, { habitId, day }) => {
        const habits = await this.habits.getAll(userId);
        const found = habits.find(({ id }) => id === habitId);
        if (!found) return null;
        const logs = await this.habits.getLogs(userId, day!, day!);
        const log = logs.find((row) => row.habitId === habitId);
        return { name: found.name, count: log?.count ?? 0 };
      },
      save: async (userId, { habitId, day }, values) =>
        this.habits.log(
          userId,
          habitId!,
          await toDto(LogHabitDto, { ...values, day }),
        ),
    },
    routine: {
      list: (userId) => this.routines.getAll(userId),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveRoutineDto, {
          ...values,
          steps: withIds(values.steps),
        });
        return id
          ? this.routines.update(userId, id, dto)
          : this.routines.create(userId, dto);
      },
      remove: (userId, { id }) => this.routines.remove(userId, id!),
      defaults: () => ({ timeOfDay: 'anytime' }),
    },
    planned_day: {
      list: async (userId, from, to) =>
        (await this.plannedDays.getFrom(userId, from, to)).map(({ day }) => ({
          day,
          planned: true,
        })),
      read: async (userId, { day }) => ({
        planned: Boolean(
          (await this.plannedDays.getFrom(userId, day!, day!)).length,
        ),
      }),
      save: async (userId, { day }, { planned }) => {
        if (planned) await this.plannedDays.mark(userId, checkDay(day));
        else await this.plannedDays.unmark(userId, checkDay(day));
      },
    },
    routine_time: {
      list: (userId, from, to) => this.routines.getDays(userId, from, to),
      read: async (userId, { routineId, day }) => {
        const found = (await this.routines.getFor(userId, day!)).find(
          ({ id }) => id === routineId,
        );
        return (
          (found && {
            name: found.name,
            startTime: found.isMoved ? found.startTime : null,
          }) ??
          null
        );
      },
      save: async (userId, { routineId, day }, values) => {
        const { startTime } = await toDto(RoutineTimeDto, { ...values, day });
        return this.routines.setDay(
          userId,
          routineId!,
          day!,
          startTime ? { startTime, chosen: true } : null,
        );
      },
    },
    routine_log: {
      list: async (userId, from, to) =>
        (await this.routines.logs(userId, from, to)).map(
          ({ routineId, day, done, completedAt }) => ({
            routineId,
            day,
            done,
            completedAt,
          }),
        ),
      read: async (userId, { routineId, day }) => {
        const routines = await this.routines.getAll(userId);
        const found = routines.find(({ id }) => id === routineId);
        if (!found) return null;
        const logs = await this.routines.logs(userId, day!, day!);
        const log = logs.find((row) => row.routineId === routineId);
        return { name: found.name, steps: found.steps, done: log?.done ?? [] };
      },
      save: async (userId, { routineId, day }, values) =>
        this.routines.log(
          userId,
          routineId!,
          await toDto(LogRoutineDto, { ...values, day }),
        ),
    },
    checkin: {
      list: (userId, from, to) => this.checkins.getRange(userId, from, to),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveCheckinDto, values);
        return id
          ? this.checkins.update(userId, id, dto)
          : this.checkins.create(userId, dto);
      },
      remove: (userId, { id }) => this.checkins.remove(userId, id!),
      defaults: () => ({ ...rightNow(), moment: 'other', tags: [] }),
    },
    journal: {
      list: (userId, from, to) => this.journal.getRange(userId, from, to),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveJournalDto, values);
        return id
          ? this.journal.update(userId, id, dto)
          : this.journal.create(userId, dto);
      },
      remove: (userId, { id }) => this.journal.remove(userId, id!),
      defaults: () => ({ ...rightNow(), moment: 'other' }),
    },
    sleep: {
      list: (userId, from, to) => this.checkins.getSleep(userId, from, to),
      read: async (userId, { day }) =>
        (await this.checkins.getSleep(userId, day!, day!))[0] ?? {
          bedtime: null,
          wakeTime: null,
          score: null,
          rested: null,
        },
      save: async (userId, { day }, values) =>
        this.checkins.saveSleep(
          userId,
          checkDay(day),
          await toDto(SaveSleepDto, values),
        ),
    },
    day_plan: {
      list: async (userId, from) => [
        { day: from, ...(await this.checkins.getDayPlan(userId, from)) },
      ],
      read: (userId, { day }) => this.checkins.getDayPlan(userId, day!),
      save: async (userId, { day }, values) =>
        this.checkins.saveDayPlan(
          userId,
          checkDay(day),
          await toDto(SaveDayPlanDto, values),
        ),
    },
    meal: {
      list: (userId, from, to) => this.meals.getRange(userId, from, to),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveMealDto, values);
        return id
          ? this.meals.update(userId, id, dto)
          : this.meals.create(userId, dto);
      },
      remove: (userId, { id }) => this.meals.remove(userId, id!),
      defaults: () => ({ ...rightNow(), kind: 'snack', rushed: false }),
    },
    water: {
      list: (userId, from, to) => this.meals.getWater(userId, from, to),
      read: async (userId, { day }) =>
        (await this.meals.getWater(userId, day!, day!))[0] ?? { ml: 0 },
      save: async (userId, { day }, values) =>
        this.meals.saveWater(
          userId,
          checkDay(day),
          (await toDto(WaterDto, values)).ml,
        ),
    },
    workout: {
      // Nothing from Strava goes to the AI (its API agreement)
      list: async (userId, from, to) =>
        (await this.workouts.getRange(userId, from, to)).filter(
          ({ fromStrava }) => !fromStrava,
        ),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveWorkoutDto, values);
        return id
          ? this.workouts.update(userId, id, dto)
          : this.workouts.create(userId, dto);
      },
      remove: (userId, { id }) => this.workouts.remove(userId, id!),
      defaults: rightNow,
    },
    friend: {
      list: (userId) => this.friends.getAll(userId),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveFriendDto, values);
        return id
          ? this.friends.update(userId, id, dto)
          : this.friends.create(userId, dto);
      },
      remove: (userId, { id }) => this.friends.remove(userId, id!),
    },
    hangout: {
      list: async (userId, from, to) =>
        (await this.friends.getHangouts(userId, from, to)).map((row) => ({
          ...row,
          friendIds: row.friends.map(({ id }) => id),
        })),
      save: async (userId, { id }, values) =>
        this.friends.saveHangout(
          userId,
          await toDto(SaveHangoutDto, values),
          id ?? undefined,
        ),
      remove: (userId, { id }) => this.friends.removeHangout(userId, id!),
      defaults: () => ({ day: today(), kind: 'in_person' }),
    },
    guide: {
      list: (userId) => this.guide.getAll(userId),
      save: async (userId, { id }, values) => {
        // The page it came from isn't the assistant's to change, but stays
        const now = id ? await this.read(userId, 'guide', { id }) : null;
        const dto = await toDto(SaveGuideEntryDto, {
          ...values,
          sourceUrl: now?.sourceUrl ?? null,
        });
        return id
          ? this.guide.update(userId, id, dto)
          : this.guide.create(userId, dto);
      },
      remove: (userId, { id }) => this.guide.remove(userId, id!),
      defaults: () => ({ type: 'method', steps: [], tags: [], source: 'me' }),
    },
    letting_go: {
      list: (userId) => this.quits.getAll(userId),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveQuitDto, values);
        return id
          ? this.quits.update(userId, id, dto)
          : this.quits.create(userId, dto);
      },
      remove: (userId, { id }) => this.quits.remove(userId, id!),
      defaults: () => ({ startDay: today(), onToday: true, archived: false }),
    },
    letting_go_log: {
      list: async (userId, from, to) => {
        const quits = await this.quits.getAll(userId);
        const all = await Promise.all(
          quits.map(({ id }) => this.quits.getOne(userId, id)),
        );
        return all.flatMap(({ id, name, logs }) =>
          logs
            .filter(({ day }) => day >= from && day <= to)
            .map((log) => ({ ...log, lettingGoId: id, name })),
        );
      },
      save: async (userId, { id, lettingGoId }, values) => {
        const dto = await toDto(SaveQuitLogDto, values);
        return id
          ? this.quits.updateLog(userId, lettingGoId!, id, dto)
          : this.quits.addLog(userId, lettingGoId!, dto);
      },
      remove: (userId, { id, lettingGoId }) =>
        this.quits.removeLog(userId, lettingGoId!, id!),
      defaults: () => ({ ...rightNow(), triggers: [] }),
    },
    settings: {
      list: async (userId) => [await this.readSettings(userId)],
      read: (userId) => this.readSettings(userId),
      save: async (userId, _KEY, values) => {
        const now = await this.users.getSettings(userId);
        return this.users.saveSettings(
          userId,
          await toDto(SettingsDto, {
            ...now,
            ...values,
            // It never saw the street, so that stays
            aboutMe: { ...now.aboutMe, ...(values.aboutMe as object) },
            areas: withIds(values.areas ?? now.areas),
          }),
        );
      },
    },
    profile: {
      list: async (userId) => [await this.readProfile(userId)],
      read: (userId) => this.readProfile(userId),
      save: async (userId, _KEY, values) =>
        this.users.update(userId, await toDto(UpdateProfileDto, values)),
    },
  };

  // Without the secret links of the calendars, and where they live exactly
  private async readSettings(userId: number): Promise<Values> {
    const {
      calendars: _,
      aboutMe,
      ...settings
    } = await this.users.getSettings(userId);
    const { street: _STREET, postcode: _POSTCODE, ...about } = aboutMe;
    return { ...settings, aboutMe: about };
  }

  private listKind(name: ListKey): Kind {
    return {
      list: (userId) => this.ideas.getAll(userId, name),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveIdeaDto, values);
        return id
          ? this.ideas.update(userId, name, id, dto)
          : this.ideas.create(userId, name, dto);
      },
      remove: (userId, { id }) => this.ideas.remove(userId, name, id!),
      defaults: () => ({ done: false }),
    };
  }

  private async readProfile(userId: number): Promise<Values> {
    const { name, colorMode } = await this.users.getProfile(userId);
    return { name, colorMode };
  }
}

const ok = (result: object): ToolResult => ({
  content: JSON.stringify(result),
});

const pick = (row: Values, names: string[]): Values =>
  Object.fromEntries(names.map((name) => [name, row[name] ?? null]));

const rightNow = () => {
  const [day, time] = localNow().split(' ');
  return { day, time };
};

// In the address on the app's own screens, so no DTO checks it
function checkDay(day?: string): string {
  if (!day || Number.isNaN(Date.parse(day)) || !/^\d{4}-\d\d-\d\d$/.test(day)) {
    throw new BadRequestException('day must be a day (YYYY-MM-DD)');
  }
  return day;
}

// A step or an area is known by its id, also after it's renamed
const withIds = (list: unknown) =>
  Array.isArray(list)
    ? list.map((item: Values) => ({ ...item, id: item.id ?? randomUUID() }))
    : list;
