import { fromMinutes, toMinutes } from '../common/dates';
import { type TimeOfDay } from '../common/enums';

// When the routines come on a day with work or something at night: the app
// works it out itself, as clock times are what small AIs get wrong

export interface DayRoutine {
  id: number;
  timeOfDay: TimeOfDay;
  // As on every other day; null: no set time
  usual: string | null;
  minutes: number;
  // Chosen for this day by themselves: that stays
  chosen?: string;
}

/** Something with a time: an end before the start is on the next day. */
export interface Fixed {
  startTime: string;
  endTime: string | null;
  // Out of a calendar, so probably somewhere to go to
  away: boolean;
}

export interface ShiftDay {
  day: string;
  // The usual ones; `bed` is that of the night after it
  wake: string;
  bed: string;
  routines: DayRoutine[];
  fixed: Fixed[];
  // Only when a routine has to move anyway: not in the middle of dinner
  meals?: Fixed[];
}

export interface Shifted {
  day: string;
  wake: string;
  bed: string;
  // From when there's room for something else on a day with another wake time:
  // nothing before the routine then. Null: as usual
  from: string | null;
  // By routine; null: no set time
  times: Map<number, string | null>;
}

const DAY = 1440;
const HOUR = 60;
const STEP = 5;
const MOST_SLEEP = 8 * HOUR;
// As long as a shift: there's getting ready and going home around it
const LONG = 3 * HOUR;
const BEFORE_LONG = HOUR;
const AFTER_LONG = 45;
// To unwind before sleep
const UNWIND = 30;
const AFTER_WAKING = 15;
// To bed earlier before an early start, or later after a late evening
const MOST_EARLIER = 2 * HOUR;
const MOST_LATER = 90;
const EVENING_FROM = 16 * HOUR;
const LAST = DAY - 1;
// Until later than this it's no night, but something that takes days
const NIGHT_ENDS = 14 * HOUR;

interface Busy {
  from: number;
  to: number;
  before: number;
  after: number;
}

const floor = (minutes: number) => Math.floor(minutes / STEP) * STEP;
const ceil = (minutes: number) => Math.ceil(minutes / STEP) * STEP;

const toMeal = ({ startTime }: Fixed): Busy => ({
  from: toMinutes(startTime),
  to: toMinutes(startTime) + 30,
  before: 0,
  after: 0,
});

function toBusy({ startTime, endTime, away }: Fixed): Busy {
  const from = toMinutes(startTime);
  const end = endTime ? toMinutes(endTime) : from + HOUR;
  const to = end < from ? end + DAY : end;
  const isLong = to - from >= LONG;
  if (isLong && away) {
    return { from, to, before: BEFORE_LONG, after: AFTER_LONG };
  }
  return isLong || away
    ? { from, to, before: 30, after: 15 }
    : { from, to, before: 0, after: 0 };
}

/** A shift with getting ready and going home, within its day. */
export function aroundShift(from: string, to: string) {
  const start = toMinutes(from);
  // Past midnight: the rest is on the next day
  const end = toMinutes(to) + (to < from ? DAY : 0);
  const isLong = end - start >= LONG;
  return {
    // From midnight on: it started the day before
    from:
      isLong && start > 0
        ? fromMinutes(Math.max(0, start - BEFORE_LONG))
        : from,
    to: fromMinutes(Math.min(LAST, end + (isLong ? AFTER_LONG : 0))),
  };
}

const byUsual = (a: { at: number }, b: { at: number }) => a.at - b.at;

/**
 * The routines of these days, moved where that's needed: before an early
 * shift, after enough sleep when the night was late, and in the evening around
 * what's planned. The day before and after them have to be in `all` too.
 */
export function shiftRoutines(all: ShiftDay[]): Shifted[] {
  const days = all.map((one) => {
    // Up in time for a routine before it, as on other days
    const wake = Math.min(
      toMinutes(one.wake),
      ...one.routines.flatMap(({ timeOfDay, usual }) =>
        timeOfDay === 'morning' && usual ? [toMinutes(usual)] : [],
      ),
    );
    const bed = toMinutes(one.bed);
    return {
      ...one,
      usualWake: one.wake,
      wake,
      // After midnight it's still this day's
      bed: bed < DAY / 2 ? bed + DAY : bed,
      // What goes on from the day before is that day's
      busy: one.fixed
        .filter(({ startTime }) => startTime !== '00:00')
        .map(toBusy)
        .toSorted((a, b) => a.from - b.from),
      // Until when the night before went on
      night: Math.max(
        -DAY,
        ...one.fixed
          .filter(({ startTime }) => startTime === '00:00')
          .map(toBusy)
          .map(({ to }) => to)
          .filter((to) => to <= NIGHT_ENDS),
      ),
    };
  });

  const mornings = days.map((day, index) => {
    const before = days[index - 1];
    const lastBed = before ? before.bed - DAY : day.wake - MOST_SLEEP;
    const night = Math.max(
      day.night,
      ...(before?.busy ?? [])
        .map(({ to }) => to - DAY)
        .filter((to) => to <= NIGHT_ENDS),
    );
    const sleep = Math.min(MOST_SLEEP, day.wake - lastBed);
    const isLate = night > lastBed;
    let wake = isLate
      ? Math.max(day.wake, ceil(night + UNWIND + sleep))
      : day.wake;
    const later = wake - day.wake;

    const own = day.routines
      .filter(({ timeOfDay, chosen }) => timeOfDay === 'morning' && !chosen)
      .map(({ id, usual, minutes }) => ({
        id,
        minutes,
        at: (usual ? toMinutes(usual) : day.wake + AFTER_WAKING) + later,
      }))
      .toSorted(byUsual);
    const times = new Map<number, number>();
    // The last one first: they all have to be over in time
    let limit = Infinity;
    for (const { id, at, minutes } of own.toReversed()) {
      const start = Math.min(
        at,
        limit - minutes,
        ...day.busy
          .filter(
            ({ from, to, before: ready }) =>
              from > night && from - ready < at + minutes && to > at,
          )
          .map(({ from, before: ready }) => floor(from - ready - minutes)),
      );
      // Not in the middle of the night before
      const fits = start >= Math.max(0, night) && start + minutes <= LAST;
      times.set(id, fits ? start : at - later);
      limit = times.get(id)!;
    }
    // As long before the first one as on other days
    for (const { id, at } of own) {
      const start = times.get(id)!;
      wake = Math.min(wake, start - Math.min(HOUR, Math.max(0, at - wake)));
    }
    const first = day.busy.find(({ from }) => from > night);
    if (first?.before) wake = Math.min(wake, first.from - first.before);
    return { wake: Math.max(0, wake), sleep, times };
  });

  return days.map((day, index) => {
    const { wake, times } = mornings[index];
    const next = mornings[index + 1];
    const usualNext = days[index + 1]?.wake ?? 0;
    const bed =
      next && next.wake < usualNext
        ? Math.min(
            day.bed,
            Math.max(
              day.bed - MOST_EARLIER,
              floor(next.wake + DAY - next.sleep),
            ),
          )
        : day.bed;
    const first = Math.min(...times.values());
    const from = first - wake <= HOUR ? Math.max(first, wake) : wake;
    const earlier = day.bed - bed;
    const busy = [...day.busy];
    const meals = (day.meals ?? []).map(toMeal);
    const own = day.routines
      .filter(({ timeOfDay, chosen }) => timeOfDay === 'evening' && !chosen)
      .map(({ id, usual, minutes }) => ({
        id,
        minutes,
        at:
          (usual
            ? toMinutes(usual)
            : Math.min(day.bed, LAST) - UNWIND - minutes) - earlier,
      }))
      .toSorted(byUsual);
    for (const { id, at, minutes } of own) {
      const clash = (start: number, among = [...busy, ...meals]) =>
        among.find(
          (one) =>
            start < one.to + one.after &&
            start + minutes > one.from - one.before,
        );
      const latest = Math.min(LAST, Math.max(bed, at + minutes) + MOST_LATER);
      // After what's in the way, or else before it
      let start = at;
      for (let other = clash(start, busy); other; other = clash(start)) {
        start = ceil(other.to + other.after);
      }
      if (start + minutes > latest) {
        start = at;
        for (let other = clash(start); other; other = clash(start)) {
          start = floor(other.from - other.before - minutes);
        }
      }
      const fits = start >= EVENING_FROM;
      times.set(id, fits ? start : at + earlier);
      if (fits)
        busy.push({ from: start, to: start + minutes, before: 0, after: 0 });
    }

    return {
      day: day.day,
      wake: wake === day.wake ? day.usualWake : fromMinutes(wake),
      bed: fromMinutes(bed),
      from: wake === day.wake ? null : fromMinutes(from),
      times: new Map(
        day.routines.map(({ id, usual, chosen, timeOfDay }) => {
          if (chosen) return [id, chosen];
          const at = times.get(id);
          if (at === undefined) return [id, usual];
          // Without a set time, only a day that asks for it gets one
          const normal =
            timeOfDay === 'morning'
              ? wake === day.wake
              : bed === day.bed && !day.busy.some(({ to }) => to > at);
          return [id, !usual && normal ? null : fromMinutes(at)];
        }),
      ),
    };
  });
}
