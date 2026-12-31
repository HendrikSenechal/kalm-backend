import { type Rhythm } from '../drizzle/schema.types';
import { clockDistance } from '../common/dates';

// Patterns in your own data. They're only links, not causes, and only told
// with enough days on both sides and a difference worth mentioning.
const MIN_DAYS = 4;
const MIN_DIFFERENCE = 0.4;
// Close enough to a target time, in minutes
const ON_TIME = 30;

export interface DayFacts {
  day: string;
  // Averages of the day's check-ins, 1 to 5
  mood: number | null;
  energy: number | null;
  sleepHours: number | null;
  workout: boolean;
  hangout: boolean;
  // Null on a day without any meals logged: not known
  breakfast: boolean | null;
  routines: boolean | null;
  wakeOnTime: boolean | null;
}

export interface Insight {
  key: string;
  text: string;
  // The two averages compared, and how many days each is of
  withIt: number;
  withoutIt: number;
  days: [number, number];
}

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number) => Math.round(value * 10) / 10;

interface Question {
  key: string;
  about: 'mood' | 'energy';
  // Null: this day doesn't count
  test: (day: DayFacts) => boolean | null;
  when: string;
}

const QUESTIONS: Question[] = [
  {
    key: 'sleep',
    about: 'mood',
    test: (d) => (d.sleepHours === null ? null : d.sleepHours >= 7),
    when: 'after 7 hours of sleep or more',
  },
  {
    key: 'wake',
    about: 'mood',
    test: (d) => d.wakeOnTime,
    when: 'on days you wake up around your target time',
  },
  {
    key: 'workout',
    about: 'mood',
    test: (d) => d.workout,
    when: 'on days you move',
  },
  {
    key: 'workout-energy',
    about: 'energy',
    test: (d) => d.workout,
    when: 'on days you move',
  },
  {
    key: 'breakfast',
    about: 'energy',
    test: (d) => d.breakfast,
    when: 'on days you have breakfast',
  },
  {
    key: 'hangout',
    about: 'mood',
    test: (d) => d.hangout,
    when: 'on days you spend time with friends',
  },
  {
    key: 'routines',
    about: 'mood',
    test: (d) => d.routines,
    when: 'on days you finish a routine',
  },
];

/** What goes together with a better or worse mood or energy, biggest first. */
export function findInsights(days: DayFacts[]): Insight[] {
  return QUESTIONS.flatMap(({ key, about, test, when }) => {
    const yes: number[] = [];
    const no: number[] = [];
    for (const day of days) {
      const value = day[about];
      const answer = test(day);
      if (value === null || answer === null) continue;
      (answer ? yes : no).push(value);
    }
    if (yes.length < MIN_DAYS || no.length < MIN_DAYS) return [];
    const difference = mean(yes) - mean(no);
    if (Math.abs(difference) < MIN_DIFFERENCE) return [];
    const [withIt, withoutIt] = [round(mean(yes)), round(mean(no))];
    return [
      {
        key,
        text: `Your ${about} is ${difference > 0 ? 'higher' : 'lower'} ${when}: ${withIt} against ${withoutIt} on other days.`,
        withIt,
        withoutIt,
        days: [yes.length, no.length] as [number, number],
      },
    ];
  }).sort(
    (a, b) =>
      Math.abs(b.withIt - b.withoutIt) - Math.abs(a.withIt - a.withoutIt),
  );
}

/** Whether a time is within half an hour of its target; null: can't tell. */
export const onTime = (
  time: string | null | undefined,
  target: string | null | undefined,
): boolean | null =>
  time && target ? clockDistance(time, target) <= ON_TIME : null;

/** The share of nights in rhythm: bedtime and wake time each count for half. */
export function sleepConsistency(
  nights: { bedtime: string | null; wakeTime: string | null; target: Rhythm }[],
): number | null {
  const checks = nights
    .flatMap(({ bedtime, wakeTime, target }) => [
      onTime(bedtime, target.bed),
      onTime(wakeTime, target.wake),
    ])
    .filter((check) => check !== null);
  return checks.length ? checks.filter(Boolean).length / checks.length : null;
}

/** One number for the week out of what's known, 0 to 100. */
export function consistencyScore(parts: (number | null)[]): number | null {
  const known = parts.filter((part) => part !== null);
  return known.length ? Math.round(mean(known) * 100) : null;
}
