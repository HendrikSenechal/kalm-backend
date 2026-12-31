import { aroundShift, type Shifted } from '../assistant/shift-routines';
import { daysBetween, fromMinutes, onDay, toMinutes } from '../common/dates';
import {
  type PlannedChange,
  type PlannedState,
  type Settings,
  type Slot,
} from '../drizzle/schema.types';
import { type GoalService } from '../goal/goal.service';
import { isPaused } from '../habit/habit.rules';
import { anchorsOn } from '../planner/anchors';
import { type PlannerService } from '../planner/planner.service';
import { isAbout, isCall } from '../planner/topic';
import { minutesOf } from '../routine/routine.rules';
import { type RoutineService } from '../routine/routine.service';
import { type ResultOf } from '../types/result-of';
import {
  isAppointment,
  missedBy,
  type Movable,
  rankOf,
  rearrange,
  type Span,
  spanOf,
} from './rearrange';

// What changed on a planned day, and where everything goes then

const MEAL = 30;
const TODO = 30;
const TODO_AT = '10:00';
const MOST_TODOS = 2;
// Before that a routine for the evening is no end of the day
const EVENING = 16 * 60;
const LAST = 1439;

type Planner = ResultOf<PlannerService['getRange']>;
type Item = Planner['items'][number];
type Seen = NonNullable<PlannedState['seen']>;
type Moments = Record<string, string | null>;

/** Everything about the planned days. */
export interface Around
  extends
    Planner,
    Pick<ResultOf<GoalService['getAll']>, 'todos' | 'goals' | 'areas'> {
  settings: Settings;
  routines: ResultOf<RoutineService['getAll']>;
  logs: ResultOf<RoutineService['logs']>;
}

interface RoutineTime {
  id: number;
  isEvening: boolean;
  startTime: string;
  minutes: number;
}

/** A planned day as it is now, next to how it was left. */
export interface DayNow {
  day: string;
  state: PlannedState;
  around: Around;
  items: Item[];
  times: RoutineTime[];
  meals: { name: string; time: string }[];
  events: Slot[];
  // The routines finished, and when
  finished: Record<string, string>;
  // The clock when it's today
  clock: string | null;
}

const slotOf = ({ startTime, endTime }: Slot): Slot => ({ startTime, endTime });
const isSame = (a: Slot, b: Slot) =>
  a.startTime === b.startTime && a.endTime === b.endTime;
// The database puts the fields of what it keeps in another order
const slotsText = (slots: Slot[]) =>
  slots
    .map(({ startTime, endTime }) => `${startTime} ${endTime}`)
    .sort()
    .join();
const isOther = (a: Moments, b: Moments) =>
  Object.keys({ ...a, ...b }).some((name) => a[name] !== b[name]);

export function dayNow(
  day: string,
  state: PlannedState,
  around: Around,
  now: string,
): DayNow {
  const { seen } = state;
  const { settings, anchorDays, failedCalendars } = around;
  return {
    day,
    state,
    around,
    items: onDay(around.items, day),
    times: routineTimes(day, around),
    meals: anchorsOn(settings.rhythm.anchors, anchorDays, day),
    // A calendar that doesn't answer isn't empty
    events:
      failedCalendars.length && seen
        ? seen.events
        : onDay(around.events, day)
            .filter(({ startTime }) => startTime)
            .map(slotOf),
    finished: Object.fromEntries(
      onDay(around.logs, day).flatMap(({ routineId, completedAt }) =>
        completedAt ? [[String(routineId), completedAt] as const] : [],
      ),
    ),
    clock: day === now.slice(0, 10) ? now.slice(11) : null,
  };
}

export const routineTimes = (
  day: string,
  { routines, routineDays }: Pick<Around, 'routines' | 'routineDays'>,
): RoutineTime[] =>
  routines.flatMap((routine) => {
    const own = onDay(routineDays, day).find(
      ({ routineId }) => routineId === routine.id,
    );
    const startTime = own?.startTime ?? routine.startTime;
    if (!startTime) return [];
    return [
      {
        id: routine.id,
        isEvening: routine.timeOfDay === 'evening',
        startTime,
        minutes: minutesOf(routine),
      },
    ];
  });

const momentsOf = ({
  times,
  meals,
}: Pick<DayNow, 'times' | 'meals'>): Moments =>
  Object.fromEntries([
    ...times.map(({ id, startTime }) => [`routine-${id}`, startTime]),
    ...meals.map(({ name, time }) => [`meal-${name}`, time]),
  ]);

/** As it was left, of what's still there. */
const seenItem = ({ state }: DayNow, id: number) =>
  state.seen?.items.find((item) => item.id === id);

/** At another time than it was left at: you did that. */
const isYours = (now: DayNow, item: Slot & { id: number }) => {
  const before = seenItem(now, item.id);
  return !before || !isSame(before, item);
};

/** What to remember of the day, to notice the next change. */
export const seenNow = (now: DayNow, times = now.times): Seen => ({
  items: now.items.map((item) => ({
    id: item.id,
    ...slotOf(item),
    want: slotOf(
      (isYours(now, item) ? null : seenItem(now, item.id)?.want) ?? item,
    ),
  })),
  events: now.events,
  moments: momentsOf({ times, meals: now.meals }),
  finished: now.finished,
});

export const isOtherFinished = ({ state, finished }: DayNow) =>
  isOther(state.seen?.finished ?? {}, finished);

/**
 * When a routine was just finished late: what was planned meanwhile still has
 * to come.
 */
export function missedSpans({ state, times, finished, clock }: DayNow) {
  if (!clock) return [];
  return times.flatMap(({ id, startTime, minutes }) => {
    const at = finished[id];
    if (!at || state.seen?.finished[id]) return [];
    return missedBy({ from: startTime, minutes }, at) ?? [];
  });
}

export type Missed = ReturnType<typeof missedSpans>;

const isMissed = ({ startTime }: Slot, missed: Missed) =>
  startTime !== null &&
  missed.some(({ from, to }) => startTime >= from && startTime < to);

export function isChanged(now: DayNow, seen: Seen, missed: Missed): boolean {
  const { items, events } = now;
  return (
    missed.length > 0 ||
    items.some((item) => isYours(now, item)) ||
    seen.items.some(({ id }) => !items.some((item) => item.id === id)) ||
    slotsText(seen.events) !== slotsText(events) ||
    isOther(seen.moments, momentsOf(now))
  );
}

/** What you put somewhere yourself stays there. */
export const pinnedNow = (now: DayNow): number[] => [
  ...new Set([
    ...now.state.pinned.filter((id) => now.items.some((one) => one.id === id)),
    ...now.items.filter((item) => isYours(now, item)).map(({ id }) => id),
  ]),
];

export const movableItems = (
  now: DayNow,
  pinned: number[],
  missed: Missed,
): Item[] =>
  now.items.filter((item) => {
    const { id, title, about, startTime, done } = item;
    if (done) return false;
    if (!isCall(title) && isAppointment(title, about.friendIds.length > 0)) {
      return false;
    }
    if (isMissed(item, missed)) return true;
    if (pinned.includes(id)) return false;
    // What had no room gets it as soon as there is
    if (!startTime) return Boolean(seenItem(now, id)?.want.startTime);
    return !now.clock || startTime >= now.clock;
  });

/** What the movable items go around. */
export function busySpans(
  { items, events, meals }: DayNow,
  movable: Item[],
  times: RoutineTime[],
): Span[] {
  const spanFrom = (time: string, minutes: number) => ({
    from: toMinutes(time),
    to: toMinutes(time) + minutes,
  });
  return [
    ...items
      .filter((item) => item.startTime && !movable.includes(item))
      .map(spanOf),
    ...events.map(({ startTime, endTime }) => {
      const hourLater = Math.min(LAST, toMinutes(startTime!) + 60);
      const { from, to } = aroundShift(
        startTime!,
        endTime ?? fromMinutes(hourLater),
      );
      return spanOf({ startTime: from, endTime: to });
    }),
    ...times.map(({ startTime, minutes }) => spanFrom(startTime, minutes)),
    ...meals.map(({ time }) => spanFrom(time, MEAL)),
  ];
}

/** From waking, or now, until the evening routine or bed. */
export function dayLimits(
  { clock }: DayNow,
  sleep: Shifted,
  times: RoutineTime[],
): Span {
  const wake = toMinutes(sleep.from ?? sleep.wake);
  const bed = toMinutes(sleep.bed);
  const evenings = times
    .filter(({ isEvening }) => isEvening)
    .map(({ startTime }) => toMinutes(startTime))
    .filter((at) => at >= EVENING);
  return {
    from: clock ? Math.max(wake, toMinutes(clock)) : wake,
    to: Math.min(bed > wake ? bed : LAST, ...evenings),
  };
}

/** Where an item belongs, and how much it matters. */
export function toMovable(now: DayNow, item: Item): Movable {
  const { day, around, clock } = now;
  const { todos, goals, areas } = around;
  const about = [...todos, ...goals].find(
    (one) => !one.done && isAbout(item.title, one.title),
  );
  const area = areas.findIndex(({ id }) => id === about?.area);
  const belongs = seenItem(now, item.id)?.want;
  const isPast =
    !belongs?.startTime ||
    (clock !== null && belongs.startTime < clock) ||
    isYours(now, item);
  return {
    id: item.id,
    now: slotOf(item),
    // Its own time is over: from where it is now on
    want: (isPast && item.startTime
      ? slotOf(item)
      : belongs!) as Movable['want'],
    rank: rankOf(
      item.about.topic,
      item.about.isWork,
      about
        ? {
            daysLeft: about.day ? daysBetween(day, about.day) : null,
            area: area < 0 ? areas.length : area,
          }
        : null,
    ),
  };
}

/** The to-dos due that day which have no place yet. */
export function todosToOffer({ day, state, around, clock }: DayNow) {
  if (isPaused(around.settings.pauses, day)) return [];
  const isDue = (due: string) => due === day || (clock !== null && due < day);
  return around.todos
    .filter(
      (todo) =>
        !todo.done &&
        todo.day !== null &&
        isDue(todo.day) &&
        !state.offered.includes(todo.id) &&
        // On another day it has its place already
        !around.items.some((item) => isAbout(item.title, todo.title)),
    )
    .slice(0, Math.max(0, MOST_TODOS - state.offered.length));
}

/** Only where there's still room: not before what's there already. */
export function placeForTodo(
  todo: { day: string | null; time: string | null },
  day: string,
  taken: Span[],
  within: Span,
) {
  const start = todo.time && todo.day === day ? todo.time : TODO_AT;
  const want = {
    startTime: start,
    endTime: fromMinutes(toMinutes(start) + TODO),
  };
  const now = { startTime: null, endTime: null };
  const slot = rearrange([{ id: 0, now, want, rank: 0 }], taken, within).get(0);
  return slot?.startTime ? { ...slot, startTime: slot.startTime } : null;
}

/** What to remember after rearranging it. */
export function seenAfter(
  now: DayNow,
  times: RoutineTime[],
  places: Map<number, Slot>,
  missed: Missed,
  added: (Slot & { id: number })[],
): Seen {
  const seen = seenNow(now, times);
  return {
    ...seen,
    items: [
      ...seen.items.map((item) => {
        const place = places.get(item.id);
        // What was moved by a late morning belongs there from now on
        const isThere = place?.startTime && isMissed(item, missed);
        return { ...item, ...place, ...(isThere && { want: place }) };
      }),
      ...added.map((item) => ({
        id: item.id,
        ...slotOf(item),
        want: slotOf(item),
      })),
    ],
  };
}

export const movedItems = (
  { items }: DayNow,
  places: Map<number, Slot>,
): PlannedChange['items'] =>
  items.flatMap((item) => {
    const slot = places.get(item.id);
    return slot
      ? [{ id: item.id, title: item.title, was: slotOf(item), now: slot }]
      : [];
  });

/** Still where the app put it. */
export const isStillAt = (item: Slot | undefined, slot: Slot) =>
  item !== undefined && isSame(item, slot);

/** "Walk at 15:00, Read has no time yet": for the notification. */
export function describe({ items, added, routines }: PlannedChange): string {
  return [
    ...items.map(({ title, now }) =>
      now.startTime ? `${title} at ${now.startTime}` : `no room for ${title}`,
    ),
    ...added.map(({ title, startTime }) => `${title} at ${startTime}`),
    ...routines.map(({ title, to }) => `${title} at ${to ?? 'any time'}`),
  ].join(', ');
}
