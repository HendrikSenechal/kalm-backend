import { toMinutes } from '../common/dates';

const DAY = 24 * 60;
// Later than this is late: as in the consistency
const LEEWAY = 30;

/** Minutes past the bedtime you chose, also over midnight; before it: below 0. */
export const lateBy = (bedtime: string, goal: string): number =>
  ((toMinutes(bedtime) - toMinutes(goal) + DAY * 1.5) % DAY) - DAY / 2;

/**
 * How many of the latest nights in a row started late, and when the last one
 * did. Nights without a bedtime or a goal say nothing.
 */
export function lateNights(
  nights: { bedtime: string | null; goal: string | null }[],
): { inARow: number; last: string | null } {
  const late = nights.flatMap(({ bedtime, goal }) =>
    bedtime && goal ? [{ bedtime, late: lateBy(bedtime, goal) > LEEWAY }] : [],
  );
  const onTime = late.findLastIndex((night) => !night.late);
  const inARow = late.length - 1 - onTime;
  return { inARow, last: inARow ? late[late.length - 1].bedtime : null };
}
