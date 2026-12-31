import { fromMinutes, toMinutes } from '../common/dates';

// What a plan has to answer, worked out from the last weeks: small AIs miss
// it between everything else they get.

export interface Known {
  urges: { about: string; time: string; triggers: string[] }[];
  friends: { name: string; daysAgo: number | null; overdue: number | null }[];
  // Of the last week, with what they aim for that night
  nights: { bedtime: string | null; target: string | null }[];
  // Of the last week: null on a day without any meals logged
  breakfasts: (boolean | null)[];
  habits: { name: string; missedInARow: number; weekly: boolean }[];
  routines: { name: string; lastWeek: number; weeksBefore: number }[];
  // Due before the end of the plan, soonest first
  due: { title: string; day: string }[];
  // Most important first
  matters: string[];
  helped: string[];
  hard: boolean;
}

const HALF_DAY = 720;
// Bedtimes are around midnight: counted from noon
const fromNoon = (time: string) => (toMinutes(time) - HALF_DAY + 1440) % 1440;
const typical = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const LATE = 45;
const LONG_AGO = 14;

/** Not in touch for longer than they'd like, or for long. */
export const isLongAgo = ({
  daysAgo,
  overdue,
}: {
  daysAgo: number | null;
  overdue: number | null;
}) =>
  (overdue !== null && overdue >= 0) ||
  (daysAgo !== null && daysAgo >= LONG_AGO);

/** Around when urges mostly come; null with too few to say. */
export const hardMoment = (times: string[]) =>
  times.length < 2
    ? null
    : fromMinutes((typical(times.map(fromNoon)) + HALF_DAY) % 1440);

export function needsOf(known: Known): string[] {
  const needs: string[] = [];

  const about = [...new Set(known.urges.map((urge) => urge.about))];
  for (const name of about) {
    const own = known.urges.filter((urge) => urge.about === name);
    if (own.length < 2) continue;
    const around = typical(own.map(({ time }) => fromNoon(time)));
    const triggers = [...new Set(own.flatMap((urge) => urge.triggers))];
    const at = (minutes: number) => fromMinutes(minutes + HALF_DAY);
    needs.push(
      `Urges (${name}) come mostly around ${at(around)}${triggers.length ? `, with: ${triggers.slice(0, 3).join(', ')}` : ''}. On two or three of these days, something to do or someone to call that starts around ${at(Math.floor((around - 30) / 15) * 15)}.`,
    );
  }

  const beds = known.nights.flatMap(({ bedtime, target }) =>
    bedtime && target
      ? [{ bed: fromNoon(bedtime), late: fromNoon(bedtime) - fromNoon(target) }]
      : [],
  );
  if (beds.length >= 2 && typical(beds.map(({ late }) => late)) >= LATE) {
    const [first] = known.nights.flatMap(({ target }) => target ?? []);
    needs.push(
      `To bed around ${fromMinutes(typical(beds.map(({ bed }) => bed)) + HALF_DAY)}, while they aim for ${first}. A quiet end of the evening on a few days, without a screen.`,
    );
  }

  const eaten = known.breakfasts.filter((had) => had !== null);
  if (eaten.length >= 3 && eaten.filter((had) => !had).length >= 3) {
    needs.push('Breakfast is often skipped. A simple breakfast on some days.');
  }

  const lonely = known.friends.filter(isLongAgo).slice(0, 2);
  if (lonely.length) {
    needs.push(
      `Not in touch for a while: ${lonely.map(({ name, daysAgo }) => (daysAgo === null ? name : `${name} (${daysAgo} days)`)).join(' and ')}. Send one of them a message or call, by name.`,
    );
  }

  const slipping = known.routines.filter(
    ({ lastWeek, weeksBefore }) =>
      weeksBefore >= 3 && lastWeek <= weeksBefore / 2,
  );
  if (slipping.length) {
    needs.push(
      `Finished less often this week: ${slipping.map(({ name }) => name).join(' and ')}. It has its own place already; in your answer, say that only the first step is enough.`,
    );
  }

  const missed = known.habits
    .filter(({ missedInARow, weekly }) => missedInARow >= (weekly ? 1 : 3))
    .toSorted((a, b) => b.missedInARow - a.missedInARow)
    .slice(0, known.hard ? 1 : 3);
  if (missed.length) {
    needs.push(
      `Habits that slipped: ${missed.map(({ name }) => name).join(', ')}. ${known.hard ? 'A small version of it, on two days at most.' : 'Give each a moment.'}`,
    );
  }

  if (known.due.length) {
    needs.push(
      `Due: ${known.due.map(({ title, day }) => `${title} (by ${day})`).join('; ')}. In small pieces on days before, and done by then.`,
    );
  }
  if (known.matters.length) {
    needs.push(
      `Matters most to them now: ${known.matters.slice(0, 2).join('; ')}. ${known.hard ? 'One small, concrete step on two or three days.' : 'A block on most days.'}`,
    );
  }
  if (known.hard) {
    needs.push(
      `A heavy time: one short moment for how they feel, on two or three days${known.helped.length ? `. Helped before: ${known.helped.slice(0, 3).join(', ')}` : ''}.`,
    );
  }
  return needs;
}
