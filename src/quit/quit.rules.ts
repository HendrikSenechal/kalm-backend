import { type QuitLogKind } from '../common/enums';
import { addDays, dayRange, daysBetween } from '../common/dates';

export interface QuitEvent {
  kind: QuitLogKind;
  day: string;
  time: string;
  triggers: string[];
}

const RECENT_DAYS = 30;
// Fewer than this says nothing about when it's hard
const ENOUGH = 4;
const TRIGGERS_SHOWN = 3;

const MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 270];

/** A number of days worth a kind word: a few early ones, then every year. */
export const isMilestone = (days: number) =>
  MILESTONES.includes(days) || (days > 0 && days % 365 === 0);

const partOfDay = (time: string) =>
  time < '05:00'
    ? 'at night'
    : time < '12:00'
      ? 'in the morning'
      : time < '18:00'
        ? 'in the afternoon'
        : 'in the evening';

function countBy(values: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * Where you are with something you're letting go of. A slip starts the
 * current run again, but not the rest: the days before it still count in
 * `recent` and `longest`.
 */
export function quitStats(startDay: string, events: QuitEvent[], day: string) {
  // A day you said was free is one anyway: it only answers the check-in
  const known = events.filter(
    (e) => e.kind !== 'free' && e.day >= startDay && e.day <= day,
  );
  const slips = [
    ...new Set(known.filter((e) => e.kind === 'slip').map((e) => e.day)),
  ].sort();

  const daysFree = Math.max(0, daysBetween(slips.at(-1) ?? startDay, day));
  // Whole days without a slip between two of them, and before the first
  const runs = slips.map((slip, index) =>
    index === 0
      ? daysBetween(startDay, slip)
      : daysBetween(slips[index - 1], slip) - 1,
  );

  const monthAgo = addDays(day, 1 - RECENT_DAYS);
  const recent = dayRange(startDay > monthAgo ? startDay : monthAgo, day);
  const [hardest] = countBy(known.map((e) => partOfDay(e.time)));

  return {
    // Whether today's check-in is done
    answered: events.some((e) => e.kind !== 'urge' && e.day === day),
    daysFree,
    longest: Math.max(daysFree, ...runs),
    recent: {
      free: recent.filter((d) => !slips.includes(d)).length,
      days: recent.length,
    },
    urges: known.filter((e) => e.kind === 'urge').length,
    slips: slips.length,
    triggers: countBy(known.flatMap((e) => e.triggers))
      .slice(0, TRIGGERS_SHOWN)
      .map(([name, count]) => ({ name, count })),
    // Only when at least half of them are then
    hardest:
      known.length >= ENOUGH && hardest[1] * 2 >= known.length
        ? hardest[0]
        : null,
  };
}
