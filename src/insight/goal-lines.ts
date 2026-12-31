import { dayRange, daysBetween, hoursBetween } from '../common/dates';
import { type Rhythm } from '../drizzle/schema.types';
import {
  type Counts,
  type HabitPlan,
  isDone,
  isDue,
} from '../habit/habit.rules';

// Everything tracked, a day at a time, next to its goal: 1 is the goal
// reached, so all of it fits in one chart.

export interface Point {
  day: string;
  value: number;
  goal: number;
}

export interface Tracked {
  habits: (HabitPlan & { counts: Counts })[];
  routines: { id: number; steps: { id: string }[] }[];
  routineLogs: {
    routineId: number;
    day: string;
    done: string[];
    completedAt: string | null;
  }[];
  moods: { day: string; mood: number }[];
  nights: { day: string; bedtime: string | null; wakeTime: string | null }[];
  meals: { day: string; kind: string }[];
  water: { day: string; ml: number }[];
  workouts: { day: string; minutes: number }[];
  friends: { id: number; everyDays: number | null; seenOn?: string | null }[];
  // Every time in touch, also from before the days asked for
  hangouts: { day: string; friends: { id: number }[] }[];
  quits: { startDay: string; slips: string[] }[];
}

const BEST_MOOD = 5;
const MAIN_MEALS = ['breakfast', 'lunch', 'dinner'];
const USUAL_SLEEP = 8;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const round = (value: number) => Math.round(value * 100) / 100;

/** The lines of the chart; a day without anything known has no point. */
export function goalLines(
  tracked: Tracked,
  goals: {
    waterMl: number | null;
    sportMinutes: number | null;
    rhythm: (day: string) => Rhythm;
    isPaused: (day: string) => boolean;
  },
  from: string,
  to: string,
  today: string,
): { key: string; points: Point[] }[] {
  const days = dayRange(from, to < today ? to : today);
  const on = <T extends { day: string }>(rows: T[], day: string) =>
    rows.filter((row) => row.day === day);
  const first = (rows: { day: string }[]) =>
    rows.reduce<string | null>(
      (a, { day }) => (a === null || day < a ? day : a),
      null,
    );
  // Today isn't over yet: nothing done so far says nothing
  const line = (
    key: string,
    at: (day: string) => { value: number; goal: number } | null,
    { counts = false } = {},
  ) => ({
    key,
    points: days.flatMap((day) => {
      if (counts && goals.isPaused(day)) return [];
      const found = at(day);
      if (!found?.goal || (counts && day === today && !found.value)) return [];
      return [{ day, value: round(found.value), goal: round(found.goal) }];
    }),
  });

  const routineStart = new Map(
    tracked.routines.map(({ id }) => [
      id,
      first(tracked.routineLogs.filter(({ routineId }) => routineId === id)),
    ]),
  );
  const sportStart = first(tracked.workouts);

  return [
    line(
      'habits',
      (day) => {
        // A number of times a week isn't due on any one day: it only adds
        const due = tracked.habits.filter((habit) =>
          habit.frequency === 'weekly'
            ? isDone(habit, habit.counts, day)
            : isDue(habit, day, habit.counts),
        );
        return {
          value: due.filter((habit) => isDone(habit, habit.counts, day)).length,
          goal: due.length,
        };
      },
      { counts: true },
    ),
    line(
      'routines',
      (day) => {
        // From the first time it was done: before that it wasn't one yet
        const own = tracked.routines.filter(({ id }) => {
          const start = routineStart.get(id);
          return start && start <= day;
        });
        const shares = own.map(({ id, steps }) => {
          const log = on(tracked.routineLogs, day).find(
            ({ routineId }) => routineId === id,
          );
          if (!log) return 0;
          if (log.completedAt) return 1;
          const done = steps.filter((step) => log.done.includes(step.id));
          return steps.length ? done.length / steps.length : 0;
        });
        return { value: sum(shares), goal: own.length };
      },
      { counts: true },
    ),
    line('mood', (day) => {
      const moods = on(tracked.moods, day).map(({ mood }) => mood);
      return moods.length
        ? { value: sum(moods) / moods.length, goal: BEST_MOOD }
        : null;
    }),
    line('sleep', (day) => {
      const [night] = on(tracked.nights, day);
      if (!night?.bedtime || !night.wakeTime) return null;
      const { bed, wake } = goals.rhythm(day);
      return {
        value: hoursBetween(night.bedtime, night.wakeTime),
        goal: bed && wake ? hoursBetween(bed, wake) : USUAL_SLEEP,
      };
    }),
    line('meals', (day) => {
      const kinds = on(tracked.meals, day).map(({ kind }) => kind);
      return kinds.length
        ? {
            value: MAIN_MEALS.filter((kind) => kinds.includes(kind)).length,
            goal: MAIN_MEALS.length,
          }
        : null;
    }),
    line('water', (day) => {
      const ml = sum(on(tracked.water, day).map((row) => row.ml));
      return ml && goals.waterMl ? { value: ml, goal: goals.waterMl } : null;
    }),
    line(
      'sports',
      (day) =>
        goals.sportMinutes && sportStart && sportStart <= day
          ? {
              value: sum(on(tracked.workouts, day).map((row) => row.minutes)),
              goal: goals.sportMinutes,
            }
          : null,
      { counts: true },
    ),
    // 1 for each friend seen within the time they wanted, less the longer ago
    line('friends', (day) => {
      const shares = tracked.friends.flatMap(({ id, everyDays, seenOn }) => {
        if (!everyDays) return [];
        const last = tracked.hangouts
          .filter(
            (row) =>
              row.day <= day && row.friends.some((friend) => friend.id === id),
          )
          .reduce(
            (a, row) => (row.day > a ? row.day : a),
            seenOn && seenOn <= day ? seenOn : '',
          );
        if (!last) return [];
        return [Math.min(1, everyDays / Math.max(1, daysBetween(last, day)))];
      });
      return { value: sum(shares), goal: shares.length };
    }),
    line('lettingGo', (day) => {
      const own = tracked.quits.filter(({ startDay }) => startDay <= day);
      return {
        value: own.filter(({ slips }) => !slips.includes(day)).length,
        goal: own.length,
      };
    }),
  ];
}
