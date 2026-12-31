import { type AdviceStep } from '../drizzle/schema';
import {
  addDays,
  TIME_PATTERN,
  toMinutes,
  weekday,
  weekStart,
} from '../common/dates';

// It's pushed, so not while they may still sleep
const READY_AT = '09:00';
// Wednesday: after that last week is old news, and only made when asked
const LAST_DAY = 3;
const ENOUGH_DAYS = 3;

/**
 * The week to write a report about by itself now, or null. `madeOn`: the day
 * last week's was written, if it was: during the week it wasn't whole yet.
 */
export function weekToWrite(now: string, madeOn: string | null) {
  const day = now.slice(0, 10);
  if (weekday(day) > LAST_DAY) return null;
  if (weekday(day) === 1 && toMinutes(now.slice(11)) < toMinutes(READY_AT)) {
    return null;
  }
  const thisWeek = weekStart(day);
  return madeOn && madeOn >= thisWeek ? null : addDays(thisWeek, -7);
}

/** Too little to say something about. */
export const isEnough = (days: string[]) => new Set(days).size >= ENOUGH_DAYS;

const NUMBER = /\d+(?:[.,:]\d+)*/g;
// Counting to seven in a week is something it may do itself
const COUNTED = 7;
const plain = (number: string) =>
  number
    .replace(',', '.')
    .replace(/^0(?=\d)/, '')
    .replace(/\.0+$/, '');

/** Whether every number in the text was in what it got: no made-up ones. */
export function knowsNumbers(text: string, source: string): boolean {
  const known = new Set((source.match(NUMBER) ?? []).map(plain));
  return (text.match(NUMBER) ?? [])
    .map(plain)
    .every(
      (number) =>
        known.has(number) || (/^\d$/.test(number) && Number(number) <= COUNTED),
    );
}

/** A step as something for the planner; null when its moment makes no sense. */
export function planOf(step: {
  planTitle: string;
  weekday: number;
  startTime: string;
  minutes: number;
}): AdviceStep['plan'] {
  const title = step.planTitle.trim().slice(0, 200);
  const { weekday: on, startTime } = step;
  if (!title || !TIME_PATTERN.test(startTime)) return null;
  if (!Number.isInteger(on) || on < 1 || on > 7) return null;
  const minutes = Math.round(Math.min(120, Math.max(5, step.minutes)));
  // Not past midnight
  if (toMinutes(startTime) + minutes >= 1440) return null;
  return { title, weekday: on, startTime, minutes };
}

export interface Measure {
  key: string;
  points: { day: string; value: number; goal: number }[];
}

// 32 minutes, but 2.5 of 5
const mean = (values: number[]) => {
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  return average < 10 ? Math.round(average * 10) / 10 : Math.round(average);
};

/** Each thing tracked: this week, and the weeks before, a day on average. */
export function compare(measures: Measure[], start: string) {
  return Object.fromEntries(
    measures.flatMap(({ key, points }) => {
      const now = points.filter(({ day }) => day >= start);
      const before = points.filter(({ day }) => day < start);
      if (!now.length) return [];
      const of = (rows: Measure['points']) => ({
        average: mean(rows.map(({ value }) => value)),
        goal: mean(rows.map(({ goal }) => goal)),
        percentOfGoal: Math.round(
          (100 * rows.reduce((sum, row) => sum + row.value / row.goal, 0)) /
            rows.length,
        ),
        days: rows.length,
      });
      return [
        [
          key,
          {
            thisWeek: of(now),
            // A few days are no comparison
            ...(before.length >= ENOUGH_DAYS && { weeksBefore: of(before) }),
          },
        ],
      ];
    }),
  );
}
