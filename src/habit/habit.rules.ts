import { type Frequency } from '../common/enums';
import { type Settings } from '../drizzle/schema.types';
import {
  addDays,
  dayRange,
  daysBetween,
  weekday,
  weekStart,
} from '../common/dates';

export interface HabitPlan {
  frequency: Frequency;
  weekdays: number[];
  every: number;
  startDay: string;
  target: number;
}

/** How many times a habit was done, per day. */
export type Counts = Record<string, number>;
type Pauses = Settings['pauses'];

/** Paused: nothing is asked and nothing counts as missed. */
export const isPaused = (pauses: Pauses, day: string) =>
  pauses.some(({ from, to }) => day >= from && (!to || day <= to));

export const isDone = (habit: HabitPlan, counts: Counts, day: string) =>
  (counts[day] ?? 0) >= habit.target;

const doneInWeek = (habit: HabitPlan, counts: Counts, day: string) =>
  dayRange(weekStart(day), addDays(weekStart(day), 6)).filter((d) =>
    isDone(habit, counts, d),
  ).length;

/**
 * Whether the habit is on the list for this day. A number of times a week:
 * every day until the week's number is reached (and the day it was done).
 */
export function isDue(habit: HabitPlan, day: string, counts: Counts): boolean {
  if (day < habit.startDay) return false;
  switch (habit.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return habit.weekdays.includes(weekday(day));
    case 'interval':
      return daysBetween(habit.startDay, day) % habit.every === 0;
    case 'weekly':
      return (
        isDone(habit, counts, day) ||
        doneInWeek(habit, counts, day) < habit.every
      );
  }
}

/**
 * A week as "4 of 7", without the paused days. The goal is for the whole
 * week; `soFar` is what could have been done up to and including `until`.
 */
export function weekProgress(
  habit: HabitPlan,
  counts: Counts,
  pauses: Pauses,
  start: string,
  until: string,
): { done: number; goal: number; soFar: number } {
  const days = dayRange(start, addDays(start, 6)).filter(
    (day) => day >= habit.startDay && !isPaused(pauses, day),
  );
  const done = days.filter((day) => isDone(habit, counts, day)).length;
  if (habit.frequency === 'weekly') {
    const goal = Math.min(habit.every, days.length);
    const left = days.filter((day) => day > until).length;
    return {
      done: Math.min(done, goal),
      goal,
      // Only behind once there aren't enough days left to catch up
      soFar: Math.max(0, goal - left),
    };
  }
  const due = days.filter((day) => isDue(habit, day, counts));
  return {
    done: due.filter((day) => isDone(habit, counts, day)).length,
    goal: due.length,
    soFar: due.filter((day) => day <= until).length,
  };
}

/**
 * How many times in a row it was skipped, up to and including `until`:
 * days it was due, or whole weeks for a number of times a week.
 */
export function missedInARow(
  habit: HabitPlan,
  counts: Counts,
  pauses: Pauses,
  until: string,
  lookBack = 30,
): number {
  let missed = 0;
  if (habit.frequency === 'weekly') {
    // The last whole week, and back from there
    let start = weekStart(addDays(until, -6));
    while (daysBetween(start, until) <= lookBack && start >= habit.startDay) {
      const { done, goal } = weekProgress(habit, counts, pauses, start, until);
      if (goal && done >= goal) break;
      if (goal) missed++;
      start = addDays(start, -7);
    }
    return missed;
  }
  for (let day = until; daysBetween(day, until) <= lookBack;) {
    if (day < habit.startDay) break;
    if (isDue(habit, day, counts) && !isPaused(pauses, day)) {
      if (isDone(habit, counts, day)) break;
      missed++;
    }
    day = addDays(day, -1);
  }
  return missed;
}
