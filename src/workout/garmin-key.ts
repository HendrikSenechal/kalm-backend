import { daysBetween, formatDay } from '../common/dates';

// Days before it runs out to say so: closer together near the end
const WARN_AT = [0, 1, 2, 3, 7, 14, 30];
const HOW = 'Make a new one at Garmin: the link is in the settings.';

/**
 * What to say about the key for Garmin on a day; null: nothing yet. `stage`
 * stays the same until the next warning, so a day the app was off isn't missed.
 */
export function keyNotice(
  expires: string | null,
  day: string,
): { stage: string; title: string; body: string } | null {
  if (!expires) return null;
  const left = daysBetween(day, expires);
  if (left < 0) {
    return {
      stage: 'expired',
      title: 'Your Garmin key has expired',
      body: `New workouts and nights don't come in any more. ${HOW}`,
    };
  }
  const stage = WARN_AT.find((days) => left <= days);
  if (stage === undefined) return null;
  const when =
    left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`;
  return {
    stage: String(stage),
    title: `Your Garmin key expires ${when}`,
    body: `It works until ${formatDay(expires)}. ${HOW}`,
  };
}
