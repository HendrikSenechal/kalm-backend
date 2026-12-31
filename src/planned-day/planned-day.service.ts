import {
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  type PlannedChange,
  type PlannedState,
  type Slot,
} from '../drizzle/schema';
import {
  addDays,
  daysBetween,
  formatDay,
  fromMinutes,
  localNow,
  today,
  toMinutes,
} from '../common/dates';
import { PictureService } from '../assistant/picture.service';
import { aroundShift } from '../assistant/shift-routines';
import { GoalService } from '../goal/goal.service';
import { isPaused } from '../habit/habit.rules';
import { NotificationService } from '../notification/notification.service';
import { anchorsOn } from '../planner/anchors';
import { PlannedDayStore } from '../planner/planned-day.store';
import { PlannerService } from '../planner/planner.service';
import { isAbout, isCall } from '../planner/topic';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import {
  isAppointment,
  missedBy,
  type Movable,
  rankOf,
  rearrange,
  type Span,
  spanOf,
} from './rearrange';

// Calendars are read again every 15 minutes at most
const EVERY_MS = 5 * 60_000;
const MEAL = 30;
const TODO = 30;
const MOST_TODOS = 2;
// Before that a routine for the evening is no end of the day
const EVENING = 16 * 60;

const isSame = (a: Slot, b: Slot) =>
  a.startTime === b.startTime && a.endTime === b.endTime;
// The database puts the fields of what it keeps in another order
const slotsText = (slots: Slot[]) =>
  slots
    .map(({ startTime, endTime }) => `${startTime} ${endTime}`)
    .sort()
    .join();
const isOther = (
  a: Record<string, string | null>,
  b: Record<string, string | null>,
) => Object.keys({ ...a, ...b }).some((name) => a[name] !== b[name]);
const slotOf = ({ startTime, endTime }: Slot): Slot => ({ startTime, endTime });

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
    private readonly picture: PictureService,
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
      if (item && isSame(item, now)) {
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

  private async load(userId: number, planned: { day: string }[]) {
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
    all: Awaited<ReturnType<PlannedDayService['load']>>,
  ): Promise<PlannedChange | null> {
    const { seen } = state;
    const items = all.items.filter((item) => item.day === day);
    const timesOf = ({ routineDays, routines }: typeof all) =>
      routines.flatMap((routine) => {
        const own = routineDays.find(
          (one) => one.day === day && one.routineId === routine.id,
        );
        const startTime = own?.startTime ?? routine.startTime;
        const minutes =
          routine.steps.reduce((sum, step) => sum + (step.minutes ?? 0), 0) ||
          30;
        return startTime ? [{ routine, startTime, minutes }] : [];
      });
    const times = timesOf(all);
    const meals = anchorsOn(all.settings.rhythm.anchors, all.anchorDays, day);
    const finished = Object.fromEntries(
      all.logs
        .filter((log) => log.day === day && log.completedAt)
        .map((log) => [String(log.routineId), log.completedAt!]),
    );
    // A calendar that doesn't answer isn't empty
    const events =
      all.failedCalendars.length && seen
        ? seen.events
        : all.events
            .filter((event) => event.day === day && event.startTime)
            .map(slotOf);
    const moments = momentsOf(times, meals);
    const wants = new Map(seen?.items.map((item) => [item.id, item]));
    // At another time than it was left at: you did that
    const isYours = (item: Slot & { id: number }) => {
      const before = wants.get(item.id);
      return !before || !isSame(before, item);
    };
    const look = (
      rows: (Slot & { id: number })[],
      at: Record<string, string | null> = moments,
    ): PlannedState['seen'] => ({
      items: rows.map((item) => ({
        id: item.id,
        ...slotOf(item),
        want: slotOf(
          (rows === items && isYours(item) ? null : wants.get(item.id)?.want) ??
            item,
        ),
      })),
      events,
      moments: at,
      finished,
    });

    if (!seen || state.isUndone) {
      await this.store.save(userId, day, {
        pinned: state.pinned,
        offered: state.offered,
        seen: look(items),
      });
      return null;
    }
    const pinned = [
      ...new Set([
        ...state.pinned.filter((id) => items.some((item) => item.id === id)),
        ...items.filter(isYours).map(({ id }) => id),
      ]),
    ];
    const now = localNow();
    const isToday = day === now.slice(0, 10);
    const clock = now.slice(11);
    // A routine just finished, late: what was planned meanwhile still has to come
    const missed = isToday
      ? times.flatMap(({ routine, startTime, minutes }) => {
          const at = finished[routine.id];
          if (!at || seen.finished[routine.id]) return [];
          return missedBy({ from: startTime, minutes }, at) ?? [];
        })
      : [];
    const isChanged =
      missed.length > 0 ||
      items.some(isYours) ||
      seen.items.some(({ id }) => !items.some((item) => item.id === id)) ||
      slotsText(seen.events) !== slotsText(events) ||
      isOther(seen.moments, moments);
    if (!isChanged) {
      if (isOther(seen.finished, finished)) {
        await this.store.save(userId, day, { ...state, seen: look(items) });
      }
      return null;
    }

    const isMissed = ({ startTime }: Slot) =>
      startTime !== null &&
      missed.some(({ from, to }) => startTime >= from && startTime < to);
    const canMove = (item: (typeof items)[number]) => {
      if (item.done) return false;
      const isFixed =
        !isCall(item.title) &&
        isAppointment(item.title, item.about.friendIds.length > 0);
      if (isFixed) return false;
      if (isMissed(item)) return true;
      if (pinned.includes(item.id)) return false;
      // What had no room gets it as soon as there is
      if (!item.startTime) return Boolean(wants.get(item.id)?.want.startTime);
      return !isToday || item.startTime >= clock;
    };
    const movable = items.filter(canMove);

    // The routines go first: around work, or something late
    const shifted = await this.picture.shifted(
      userId,
      day,
      day,
      movable.map(({ id }) => id),
    );
    const toMove = await this.picture.routinesToMove(
      userId,
      shifted,
      day,
      day,
      now,
    );
    const moved = [...toMove].flatMap(([on, routines]) =>
      routines.map((one) => ({ ...one, on })),
    );
    for (const { id, on, startTime } of moved) {
      await this.routines.setDay(
        userId,
        id,
        on,
        startTime ? { startTime, chosen: false } : null,
      );
    }
    const after = moved.length
      ? timesOf({
          ...all,
          routineDays: await this.routines.getDays(userId, day, day),
        })
      : times;

    const busy: Span[] = [
      ...items
        .filter((item) => item.startTime && !movable.includes(item))
        .map(spanOf),
      ...events.map((event) => {
        const { from, to } = aroundShift(
          event.startTime!,
          event.endTime ??
            fromMinutes(Math.min(1439, toMinutes(event.startTime!) + 60)),
        );
        return spanOf({ startTime: from, endTime: to });
      }),
      ...after.map(({ startTime, minutes }) => ({
        from: toMinutes(startTime),
        to: toMinutes(startTime) + minutes,
      })),
      ...meals.map(({ time }) => ({
        from: toMinutes(time),
        to: toMinutes(time) + MEAL,
      })),
    ];
    const sleep = shifted.find((one) => one.day === day)!;
    const wake = toMinutes(sleep.from ?? sleep.wake);
    const bed = toMinutes(sleep.bed);
    const within = {
      from: isToday ? Math.max(wake, toMinutes(clock)) : wake,
      to: Math.min(
        bed > wake ? bed : 1439,
        ...after
          .filter(({ routine }) => routine.timeOfDay === 'evening')
          .map(({ startTime }) => toMinutes(startTime))
          .filter((at) => at >= EVENING),
      ),
    };

    const areaOf = (area: string | null) => {
      const index = all.areas.findIndex(({ id }) => id === area);
      return index < 0 ? all.areas.length : index;
    };
    const wanted = movable.map((item): Movable => {
      const about = [...all.todos, ...all.goals].find(
        (one) => !one.done && isAbout(item.title, one.title),
      );
      const belongs = wants.get(item.id)?.want;
      const isPast = (slot?: Slot) =>
        !slot?.startTime ||
        (isToday && slot.startTime < clock) ||
        isYours(item);
      // Its own time is over: from where it is now on
      const want = isPast(belongs) && item.startTime ? slotOf(item) : belongs!;
      return {
        id: item.id,
        now: slotOf(item),
        want: want as Movable['want'],
        rank: rankOf(
          item.about.topic,
          item.about.isWork,
          about
            ? {
                daysLeft: about.day ? daysBetween(day, about.day) : null,
                area: areaOf(about.area),
              }
            : null,
        ),
      };
    });
    const places = rearrange(wanted, busy, within);
    for (const [id, slot] of places) {
      await this.planner.setTime(userId, id, slot);
    }
    const rows = items.map((item) => ({ ...item, ...places.get(item.id) }));

    const free = isPaused(all.settings.pauses, day)
      ? []
      : all.todos
          .filter(
            (todo) =>
              !todo.done &&
              todo.day !== null &&
              (todo.day === day || (isToday && todo.day < day)) &&
              !state.offered.includes(todo.id) &&
              // On another day it has its place already
              !all.items.some((item) => isAbout(item.title, todo.title)),
          )
          .slice(0, Math.max(0, MOST_TODOS - state.offered.length));
    const added: PlannedChange['added'] = [];
    const offered = [...state.offered];
    const taken = [
      ...busy,
      ...rows.flatMap((item) =>
        item.startTime && movable.some(({ id }) => id === item.id)
          ? [spanOf(item)]
          : [],
      ),
    ];
    for (const todo of free) {
      // Not before what's there already: only where there's still room
      const start = todo.time && todo.day === day ? todo.time : '10:00';
      const slot = rearrange(
        [
          {
            id: 0,
            now: { startTime: null, endTime: null },
            want: {
              startTime: start,
              endTime: fromMinutes(toMinutes(start) + TODO),
            },
            rank: 0,
          },
        ],
        taken,
        within,
      ).get(0);
      if (!slot?.startTime) continue;
      const { id } = await this.planner.create(userId, {
        title: todo.title,
        day,
        ...slot,
        topic: 'todo',
        done: false,
      });
      taken.push(spanOf(slot));
      offered.push(todo.id);
      added.push({ id, title: todo.title, startTime: slot.startTime });
    }

    const change: PlannedChange = {
      at: new Date().toISOString(),
      items: items.flatMap((item) => {
        const slot = places.get(item.id);
        return slot
          ? [{ id: item.id, title: item.title, was: slotOf(item), now: slot }]
          : [];
      }),
      added,
      routines: moved.map(({ id, title, startTime, was, on, from, now }) => ({
        id,
        title,
        startTime,
        was,
        on,
        from,
        to: now,
      })),
    };
    const isMoved =
      change.items.length + change.added.length + change.routines.length > 0;
    const seenNow = look(items, momentsOf(after, meals))!;
    await this.store.save(
      userId,
      day,
      {
        pinned,
        offered,
        seen: {
          ...seenNow,
          items: [
            ...seenNow.items.map((item) => ({
              ...item,
              ...places.get(item.id),
              // What was moved by a late morning belongs there from now on
              ...(isMissed(item) && {
                want: places.get(item.id)?.startTime
                  ? places.get(item.id)!
                  : item.want,
              }),
            })),
            ...(await this.planner.getOwn(userId, day, day))
              .filter(({ id }) => added.some((one) => one.id === id))
              .map((item) => ({
                id: item.id,
                ...slotOf(item),
                want: slotOf(item),
              })),
          ],
        },
      },
      isMoved ? change : undefined,
    );
    return isMoved ? change : null;
  }
}

const momentsOf = (
  times: { routine: { id: number }; startTime: string }[],
  meals: { name: string; time: string }[],
): Record<string, string | null> =>
  Object.fromEntries([
    ...times.map(({ routine, startTime }) => [
      `routine-${routine.id}`,
      startTime,
    ]),
    ...meals.map(({ name, time }) => [`meal-${name}`, time]),
  ]);

/** "Walk at 15:00, Read has no time yet": for the notification. */
function describe({ items, added, routines }: PlannedChange): string {
  return [
    ...items.map(({ title, now }) =>
      now.startTime ? `${title} at ${now.startTime}` : `no room for ${title}`,
    ),
    ...added.map(({ title, startTime }) => `${title} at ${startTime}`),
    ...routines.map(({ title, to }) => `${title} at ${to ?? 'any time'}`),
  ].join(', ');
}
