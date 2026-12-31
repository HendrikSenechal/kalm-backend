import {
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ScheduleService } from '../assistant/schedule.service';
import { addDays, formatDay, localNow, today } from '../common/dates';
import { type PlannedChange, type PlannedState } from '../drizzle/schema';
import { GoalService } from '../goal/goal.service';
import { NotificationService } from '../notification/notification.service';
import { PlannedDayStore } from '../planner/planned-day.store';
import { PlannerService } from '../planner/planner.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import {
  type Around,
  busySpans,
  dayLimits,
  type DayNow,
  dayNow,
  describe,
  isChanged,
  isOtherFinished,
  isStillAt,
  missedSpans,
  movableItems,
  movedItems,
  pinnedNow,
  placeForTodo,
  routineTimes,
  seenAfter,
  seenNow,
  todosToOffer,
  toMovable,
} from './planned-day.rules';
import { rearrange, type Span, spanOf } from './rearrange';

// Calendars are read again every 15 minutes at most
const EVERY_MS = 5 * 60_000;

/**
 * Days that are planned stay right: when something is added, moved or removed,
 * a calendar changes or a routine is late, the rest is rearranged around it.
 */
@Injectable()
export class PlannedDayService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PlannedDayService.name);
  // One at a time for each user, as two at once would both move things
  private readonly running = new Map<number, Promise<void>>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly store: PlannedDayStore,
    private readonly planner: PlannerService,
    private readonly routines: RoutineService,
    private readonly goals: GoalService,
    private readonly users: UserService,
    private readonly schedule: ScheduleService,
    private readonly notifications: NotificationService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), EVERY_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // For your calendars, which change without the app
  private async run(): Promise<void> {
    try {
      for (const { id } of await this.users.getAllActive()) {
        await this.check(id, true);
      }
    } catch (error) {
      this.logger.warn(`Checking planned days failed: ${String(error)}`);
    }
  }

  async getAll(userId: number) {
    const days = await this.store.getFrom(userId, today());
    return days.map(({ day, change }) => ({ day, change }));
  }

  async mark(userId: number, day: string): Promise<void> {
    await this.store.mark(userId, day);
  }

  unmark(userId: number, day: string): Promise<void> {
    return this.store.unmark(userId, day);
  }

  /** Everything back to where it was before the last time; there it stays. */
  async undo(userId: number, day: string): Promise<void> {
    const [planned] = await this.store.getFrom(userId, day, day);
    if (!planned?.change) throw new NotFoundException('Nothing to undo');
    const { change, state } = planned;
    const items = await this.planner.getOwn(userId, day, day);
    for (const { id, was, now } of change.items) {
      const item = items.find((one) => one.id === id);
      // Not what you changed yourself since
      if (isStillAt(item, now)) {
        await this.planner.setTime(userId, id, was);
      }
    }
    for (const { id, startTime } of change.added) {
      const item = items.find((one) => one.id === id);
      if (item && !item.done && item.startTime === startTime) {
        await this.planner.remove(userId, id);
      }
    }
    const days = await this.routines.getDays(
      userId,
      addDays(day, -1),
      addDays(day, 1),
    );
    for (const { id, startTime, was, on, from } of change.routines) {
      const at = days.find((one) => one.day === on && one.routineId === id);
      if ((at?.startTime ?? null) !== startTime) continue;
      // As if you chose it, or the next change would move it again
      const time = was?.startTime ?? from;
      await this.routines.setDay(
        userId,
        id,
        on,
        time ? { startTime: time, chosen: true } : null,
      );
    }
    await this.store.save(
      userId,
      day,
      {
        ...state,
        pinned: [
          ...new Set([...state.pinned, ...change.items.map(({ id }) => id)]),
        ],
        isUndone: true,
      },
      null,
    );
  }

  /** Looks at the planned days, and rearranges those where something changed. */
  check(userId: number, isTimer = false): Promise<void> {
    const before = this.running.get(userId) ?? Promise.resolve();
    const next = before
      .then(() => this.checkAll(userId, isTimer))
      // Whatever goes wrong here, what you saved is saved
      .catch((error) =>
        this.logger.warn(`Rearranging failed: ${String(error)}`),
      );
    this.running.set(userId, next);
    return next;
  }

  private async checkAll(userId: number, isTimer: boolean): Promise<void> {
    const planned = await this.store.getFrom(userId, today());
    if (!planned.length) return;
    let around = await this.load(userId, planned);
    for (const { day, state } of planned) {
      const change = await this.checkDay(userId, day, state, around);
      if (!change) continue;
      // An evening that got late can move the next morning
      around = await this.load(userId, planned);
      if (isTimer) {
        await this.notifications.notify(userId, {
          type: 'planned',
          key: `planned-${day}-${change.at}`,
          title: `${formatDay(day)} was rearranged`,
          body: describe(change),
          path: `/plan?day=${day}&planned=1`,
        });
      }
    }
  }

  private async load(
    userId: number,
    planned: { day: string }[],
  ): Promise<Around> {
    const [from, to] = [planned[0].day, planned.at(-1)!.day];
    const [settings, range, routines, logs, { todos, goals, areas }] =
      await Promise.all([
        this.users.getSettings(userId),
        this.planner.getRange(userId, from, to),
        this.routines.getAll(userId),
        this.routines.logs(userId, from, to),
        this.goals.getAll(userId),
      ]);
    return { settings, ...range, routines, logs, todos, goals, areas };
  }

  private async checkDay(
    userId: number,
    day: string,
    state: PlannedState,
    around: Around,
  ): Promise<PlannedChange | null> {
    const time = localNow();
    const now = dayNow(day, state, around, time);
    const { pinned, offered, seen } = state;
    if (!seen || state.isUndone) {
      await this.store.save(userId, day, {
        pinned,
        offered,
        seen: seenNow(now),
      });
      return null;
    }
    const missed = missedSpans(now);
    if (!isChanged(now, seen, missed)) {
      if (isOtherFinished(now)) {
        await this.store.save(userId, day, { ...state, seen: seenNow(now) });
      }
      return null;
    }

    const pinnedToo = pinnedNow(now);
    const movable = movableItems(now, pinnedToo, missed);
    // The routines go first: around work, or something late
    const { sleep, routines } = await this.moveRoutines(
      userId,
      day,
      time,
      movable.map(({ id }) => id),
    );
    const times = routines.length
      ? routineTimes(day, {
          ...around,
          routineDays: await this.routines.getDays(userId, day, day),
        })
      : now.times;
    const busy = busySpans(now, movable, times);
    const within = dayLimits(now, sleep, times);
    const places = rearrange(
      movable.map((item) => toMovable(now, item)),
      busy,
      within,
    );
    for (const [id, slot] of places) {
      await this.planner.setTime(userId, id, slot);
    }
    const placed = movable
      .map((item) => ({ ...item, ...places.get(item.id) }))
      .filter(({ startTime }) => startTime);
    const { added, todoIds } = await this.addTodos(
      userId,
      now,
      [...busy, ...placed.map(spanOf)],
      within,
    );

    const change: PlannedChange = {
      at: new Date().toISOString(),
      items: movedItems(now, places),
      added,
      routines,
    };
    const isMoved =
      change.items.length + change.added.length + change.routines.length > 0;
    const addedItems = (await this.planner.getOwn(userId, day, day)).filter(
      ({ id }) => added.some((one) => one.id === id),
    );
    await this.store.save(
      userId,
      day,
      {
        pinned: pinnedToo,
        offered: [...offered, ...todoIds],
        seen: seenAfter(now, times, places, missed, addedItems),
      },
      isMoved ? change : undefined,
    );
    return isMoved ? change : null;
  }

  /** `except`: the items that can go around the routines. */
  private async moveRoutines(
    userId: number,
    day: string,
    time: string,
    except: number[],
  ) {
    const shifted = await this.schedule.shifted(userId, day, day, except);
    const toMove = await this.schedule.routinesToMove(
      userId,
      shifted,
      day,
      day,
      time,
    );
    const routines: PlannedChange['routines'] = [];
    for (const [on, rows] of toMove) {
      for (const { id, title, startTime, was, from, now: to } of rows) {
        await this.routines.setDay(
          userId,
          id,
          on,
          startTime ? { startTime, chosen: false } : null,
        );
        routines.push({ id, title, startTime, was, on, from, to });
      }
    }
    return { sleep: shifted.find((one) => one.day === day)!, routines };
  }

  /** What's due gets a place where there's still room. */
  private async addTodos(
    userId: number,
    now: DayNow,
    busy: Span[],
    within: Span,
  ) {
    const { day } = now;
    const taken = [...busy];
    const added: PlannedChange['added'] = [];
    const todoIds: number[] = [];
    for (const todo of todosToOffer(now)) {
      const slot = placeForTodo(todo, day, taken, within);
      if (!slot) continue;
      const { id } = await this.planner.create(userId, {
        title: todo.title,
        day,
        ...slot,
        topic: 'todo',
        done: false,
      });
      taken.push(spanOf(slot));
      todoIds.push(todo.id);
      added.push({ id, title: todo.title, startTime: slot.startTime });
    }
    return { added, todoIds };
  }
}
