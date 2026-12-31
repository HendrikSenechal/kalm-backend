import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { type ChatAction, type ChatStep } from '../drizzle/schema.types';
import { localNow, today } from '../common/dates';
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
import { SaveGuideEntryDto, UseGuideEntryDto } from '../guide/guide.dto';
import { GuideService } from '../guide/guide.service';
import { LogHabitDto, SaveHabitDto } from '../habit/habit.dto';
import { HabitService } from '../habit/habit.service';
import { SaveIdeaDto, SaveListDto, SaveNoteDto } from '../idea/idea.dto';
import { type ListKey } from '../common/enums';
import { SaveJournalDto } from '../journal/journal.dto';
import { JournalService } from '../journal/journal.service';
import { IdeaService } from '../idea/idea.service';
import { SaveFavouriteDto, SaveMealDto, WaterDto } from '../meal/meal.dto';
import { MealService } from '../meal/meal.service';
import { CalendarService } from '../planner/calendar.service';
import {
  AnchorTimeDto,
  CalendarColorDto,
  SavePlannerItemDto,
} from '../planner/planner.dto';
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
import { isKind, type KindName, kindShape } from './actions.kinds';
import { changed, describeAction, merge } from './actions.rules';

export const EVER = ['1000-01-01', '9999-12-31'] as const;

// Saved part by part, so undoing one leaves the others alone
const PARTS = new Set<KindName>(['settings', 'profile']);

export type Values = Record<string, unknown>;
export type Key = ChatStep['key'];
type Row = Values & { id?: number };

interface Kind {
  /** What there is, on those days if it has any. */
  list(userId: number, from: string, to: string): Promise<object[]>;
  /** One as it is now; for what has an id, found in `list` when left out. */
  read?(userId: number, key: Key): Promise<Values | null>;
  /** What is meant with the short way to say it (`short` in actions.kinds.ts). */
  spellOut?(userId: number, key: Key, short: Values): Promise<Values>;
  /** Checked like its own screen's form; the id when it's new. */
  save(userId: number, key: Key, values: Values): Promise<unknown>;
  remove?(userId: number, id: number, key: Key): Promise<void>;
  /** What a new one has when nothing is said about it. */
  defaults?(): Values;
}

/**
 * Everything the assistant can read and save, each with the service and the
 * checks of its own screen, so it can't save what you couldn't.
 */
@Injectable()
export class KindsService {
  constructor(
    private readonly planner: PlannerService,
    private readonly calendars: CalendarService,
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
  ) {}

  list(userId: number, kind: KindName, from: string, to: string) {
    return this.kinds[kind].list(userId, from, to);
  }

  async read(userId: number, name: KindName, key: Key): Promise<Values | null> {
    const kind = this.kinds[name];
    if (kind.read) return kind.read(userId, key);
    const rows = (await kind.list(userId, ...EVER)) as Row[];
    return rows.find(({ id }) => id === key.id) ?? null;
  }

  /** Something new, or a change to what there is. */
  async save(
    userId: number,
    kind: KindName,
    input: unknown,
  ): Promise<ChatAction> {
    const { key: keyShape, shape, short = {} } = kindShape(kind);
    const key = z.object(keyShape as z.ZodRawShape).parse(input) as Key;
    // Unknown fields are refused by the DTO, so it hears about them
    const said = Object.entries(input as Values).filter(
      ([name]) => !(name in keyShape),
    );
    const change = Object.fromEntries(
      said.filter(([name]) => !(name in short)),
    );
    if (said.length > Object.keys(change).length) {
      const values = z.object(short).partial().parse(input);
      Object.assign(
        change,
        await this.kinds[kind].spellOut!(userId, key, values),
      );
    }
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
        { ...before, ...values, ...(isNew && (made as Values)) },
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

  /** One, or several at once. */
  async remove(userId: number, name: KindName, key: Key): Promise<void> {
    const kind = this.kinds[name];
    const ids = key.ids ?? (key.id ? [key.id] : []);
    if (!kind.remove || !ids.length) {
      throw new NotFoundException('No such item');
    }
    for (const id of ids) {
      try {
        await kind.remove(userId, id, key);
      } catch (error) {
        // Of several, one can be gone already
        if (!key.ids || !(error instanceof NotFoundException)) throw error;
      }
    }
  }

  /** Undoes a change, or deletes what waited for a tap. */
  async step(userId: number, { kind, key, values }: ChatStep): Promise<void> {
    if (!isKind(kind)) throw new NotFoundException('Nothing to do there');
    if (values) await this.kinds[kind].save(userId, key, values);
    else await this.remove(userId, kind, key);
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
      remove: (userId, id) => this.planner.remove(userId, id),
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
      remove: (userId, id) => this.goals.removeTodo(userId, id),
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
      remove: (userId, id) => this.goals.removeGoal(userId, id),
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
      remove: (userId, id) => this.ideas.removeNote(userId, id),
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
      remove: (userId, id) => this.ideas.removeList(userId, `n${id}`),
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
      remove: (userId, id) => this.habits.remove(userId, id),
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
      remove: (userId, id) => this.routines.remove(userId, id),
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
    meal_time: {
      list: (userId, from, to) => this.planner.getAnchorDays(userId, from, to),
      read: async (userId, { name, day }) => {
        const found = await this.anchorName(userId, name!);
        if (!found) return null;
        const days = await this.planner.getAnchorDays(userId, day!, day!);
        const moved = days.find((one) => one.name === found);
        return { name: found, startTime: moved?.startTime ?? null };
      },
      save: async (userId, { name, day }, values) =>
        this.planner.moveAnchor(
          userId,
          await toDto(AnchorTimeDto, {
            ...values,
            name: (await this.anchorName(userId, name!)) ?? name,
            day,
          }),
        ),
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
      spellOut: async (userId, { routineId }, { all }) => {
        const routines = await this.routines.getAll(userId);
        const steps = routines.find(({ id }) => id === routineId)?.steps ?? [];
        return { done: all ? steps.map(({ id }) => id) : [] };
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
      remove: (userId, id) => this.checkins.remove(userId, id),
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
      remove: (userId, id) => this.journal.remove(userId, id),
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
      remove: (userId, id) => this.meals.remove(userId, id),
      defaults: () => ({ ...rightNow(), kind: 'snack', rushed: false }),
    },
    favourite_meal: {
      list: (userId) => this.meals.getFavourites(userId),
      save: async (userId, { id }, values) => {
        if (id) {
          throw new BadRequestException(
            'It can not be changed: delete it and add it again',
          );
        }
        return this.meals.createFavourite(
          userId,
          await toDto(SaveFavouriteDto, values),
        );
      },
      remove: (userId, id) => this.meals.removeFavourite(userId, id),
    },
    water: {
      list: (userId, from, to) => this.meals.getWater(userId, from, to),
      read: async (userId, { day }) =>
        (await this.meals.getWater(userId, day!, day!))[0] ?? { ml: 0 },
      spellOut: async (userId, { day }, { addMl }) => {
        const [now] = await this.meals.getWater(userId, day!, day!);
        return { ml: (now?.ml ?? 0) + Number(addMl) };
      },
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
      remove: (userId, id) => this.workouts.remove(userId, id),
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
      remove: (userId, id) => this.friends.remove(userId, id),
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
      remove: (userId, id) => this.friends.removeHangout(userId, id),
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
      remove: (userId, id) => this.guide.remove(userId, id),
      defaults: () => ({ type: 'method', steps: [], tags: [], source: 'me' }),
    },
    guide_use: {
      list: (userId) => this.guide.getUses(userId),
      save: async (userId, { id }, { guideId, ...values }) => {
        if (id) throw new BadRequestException('Undo it and save it again');
        return this.guide.use(
          userId,
          Number(guideId),
          await toDto(UseGuideEntryDto, values),
        );
      },
      remove: (userId, id) => this.guide.removeUse(userId, id),
    },
    letting_go: {
      list: (userId) => this.quits.getAll(userId),
      save: async (userId, { id }, values) => {
        const dto = await toDto(SaveQuitDto, values);
        return id
          ? this.quits.update(userId, id, dto)
          : this.quits.create(userId, dto);
      },
      remove: (userId, id) => this.quits.remove(userId, id),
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
      remove: (userId, id, { lettingGoId }) =>
        this.quits.removeLog(userId, lettingGoId!, id),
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
    calendar: {
      list: async (userId) =>
        (await this.users.getSettings(userId)).calendars.map(
          // Without its secret link
          ({ name, color }) => ({ name, color }),
        ),
      read: async (userId, { name }) => {
        const found = await this.calendar(userId, name);
        return found && { name: found.name, color: found.color };
      },
      save: async (userId, { name }, values) => {
        const { color } = await toDto(CalendarColorDto, values);
        const found = await this.calendar(userId, name);
        if (!found) throw new NotFoundException('No such calendar');
        await this.calendars.setColor(userId, found.id, color);
      },
    },
    profile: {
      list: async (userId) => [await this.readProfile(userId)],
      read: (userId) => this.readProfile(userId),
      save: async (userId, _KEY, values) =>
        this.users.update(userId, await toDto(UpdateProfileDto, values)),
    },
  };

  private async calendar(userId: number, name?: string) {
    const { calendars } = await this.users.getSettings(userId);
    return calendars.find((one) => isSameName(one.name, name)) ?? null;
  }

  /** A fixed moment as it's called in the settings: "lunch" is "Lunch". */
  private async anchorName(userId: number, name: string) {
    const { rhythm } = await this.users.getSettings(userId);
    return rhythm.anchors.find((one) => isSameName(one.name, name))?.name;
  }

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
      remove: (userId, id) => this.ideas.remove(userId, name, id),
      defaults: () => ({ done: false }),
    };
  }

  private async readProfile(userId: number): Promise<Values> {
    const { name, colorMode } = await this.users.getProfile(userId);
    return { name, colorMode };
  }
}

const pick = (row: Values, names: string[]): Values =>
  Object.fromEntries(names.map((name) => [name, row[name] ?? null]));

const isSameName = (one: string, other = '') =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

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
