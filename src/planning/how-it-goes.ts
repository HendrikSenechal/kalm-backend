import { addDays } from '../common/dates';

// How the last week was next to the three before it, worked out here rather
// than guessed by the AI: the same data always gives the same picture.

export const WEEKS_BACK = 4;

export interface Lately {
  // What's known per day, up to and including today
  days: { day: string; mood: number | null; sleepHours: number | null }[];
  // Consistency of the past weeks (0 to 100), oldest first
  scores: number[];
  // The day of each time they asked for help, had an urge or slipped
  helpAsked: string[];
  urges: string[];
}

type State = 'unknown' | 'steady' | 'wobbly' | 'struggling';

const LOW = 2;

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number) => Math.round(value * 10) / 10;

/** The state they're in, with what says so. */
export function howItGoes(
  { days, scores, helpAsked, urges }: Lately,
  today: string,
): { state: State; signs: string[] } {
  const weekAgo = addDays(today, -6);
  const split = <T>(items: T[], dayOf: (item: T) => string) => ({
    now: items.filter((item) => dayOf(item) >= weekAgo),
    before: items.filter((item) => dayOf(item) < weekAgo),
  });
  const known = (key: 'mood' | 'sleepHours') => {
    const { now, before } = split(
      days.filter((day) => day[key] !== null),
      ({ day }) => day,
    );
    return {
      now: now.flatMap((day) => day[key] ?? []),
      before: before.flatMap((day) => day[key] ?? []),
    };
  };
  const signs: string[] = [];
  let heavy = false;

  const mood = known('mood');
  if (mood.now.length >= 2) {
    const average = mean(mood.now);
    const usual = mood.before.length >= 3 ? mean(mood.before) : null;
    const low = mood.now.filter((value) => value <= LOW).length;
    if (average <= 2.5 || (usual !== null && usual - average >= 0.5)) {
      signs.push(
        `mood ${round(average)} of 5 this week${usual === null ? '' : `, ${round(usual)} before`}`,
      );
      heavy = average <= LOW;
    }
    if (low >= 3) signs.push(`${low} low days this week`);
  }

  const sleep = known('sleepHours');
  if (sleep.now.length >= 2) {
    const average = mean(sleep.now);
    const usual = sleep.before.length >= 3 ? mean(sleep.before) : null;
    if (average < 6 || (usual !== null && usual - average >= 0.75)) {
      signs.push(
        `${round(average)} hours of sleep a night this week${usual === null ? '' : `, ${round(usual)} before`}`,
      );
    }
  }

  const score = scores.at(-1);
  const earlier = scores.slice(0, -1);
  if (score !== undefined && earlier.length) {
    const usual = mean(earlier);
    if (usual - score >= 15) {
      signs.push(
        `habits, sleep and routines kept for ${Math.round(score)}%, ${Math.round(usual)}% before`,
      );
    }
  }

  // More often than in the weeks before, not just often
  const more = (all: string[], what: string) => {
    const { now, before } = split(all, (day) => day);
    const usual = before.length / (WEEKS_BACK - 1);
    if (now.length >= 3 && now.length >= usual * 1.5) {
      signs.push(
        `${what} ${now.length} times this week, ${round(usual)} a week before`,
      );
    }
  };
  more(helpAsked, 'asked for help');
  more(urges, 'urges or slips');

  // Going quiet is a sign too: ticking a mood is the first thing to go
  if (mood.before.length >= 9 && mood.now.length <= 1) {
    signs.push('hardly any check-ins this week, while there were before');
  }

  if (!signs.length) {
    const something = mood.now.length >= 2 || scores.length > 0;
    return { state: something ? 'steady' : 'unknown', signs };
  }
  return { state: heavy || signs.length > 1 ? 'struggling' : 'wobbly', signs };
}
