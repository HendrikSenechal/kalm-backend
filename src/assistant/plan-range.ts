import { addDays, daysBetween, localNow, weekStart } from '../common/dates';
import { findDay } from './quick-plan';

// From then on, "today" is as good as over
const EVENING = '20:00';
// With less left of it, "this week" is the next seven days
const ENOUGH_DAYS = 3;

const FILL = String.raw`(?:out|me|for|my|our|the|this|next|coming|following|whole|entire|full|rest|remainder|of|in|mijn|de|het|deze|volgende|komende|hele|voor)`;
const PERIOD = String.raw`(?:days?|weeks?|weekend|today|tomorrow|vandaag|morgen|overmorgen|dag(?:en)?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:maan|dins|woens|donder|vrij|zater|zon)dag)`;
// "Plan my week", but not "plan football tomorrow"
const WHOLE = new RegExp(
  String.raw`\b(?:plan|schedule)\b(?:\s+${FILL})*\s+(?:\d+\s+)?${PERIOD}\b`,
  'i',
);
// "Plan Monday to Thursday" takes some reading: that's for the AI
const SEVERAL =
  /\b(?:until|till|through|to|from|between|and|tot|van|vanaf|tussen|en)\s+(?:next\s+)?(?:tomorrow|morgen|\w+(?:day|dag))\b|\bexcept\b|\bbehalve\b/i;

/**
 * The days of "plan my day", "plan next week": then what's needed to plan them
 * is there straight away. Null when it's not that plain.
 */
export function planRange(
  message: string,
  now = localNow(),
): { from: string; to: string } | null {
  if (!WHOLE.test(message) || SEVERAL.test(message)) return null;
  const [day, time] = now.split(' ');
  const first = time >= EVENING ? addDays(day, 1) : day;
  const sunday = addDays(weekStart(day), 6);

  const count = /\b(\d+)\s+(?:days|dagen)\b/i.exec(message);
  if (count) {
    const days = Number(count[1]);
    if (days < 1 || days > 14) return null;
    return { from: first, to: addDays(first, days - 1) };
  }
  if (/\bweekend\b/i.test(message)) {
    if (/\b(?:next|volgend)/i.test(message)) return null;
    const saturday = addDays(sunday, -1);
    return first > sunday
      ? null
      : { from: first > saturday ? first : saturday, to: sunday };
  }
  if (/\b(?:next|volgende|following)\s+week\b/i.test(message)) {
    return { from: addDays(sunday, 1), to: addDays(sunday, 7) };
  }
  if (/\bweeks?\b/i.test(message)) {
    if (/\bweeks\b/i.test(message)) return null;
    return daysBetween(first, sunday) + 1 < ENOUGH_DAYS
      ? { from: first, to: addDays(first, 6) }
      : { from: first, to: sunday };
  }
  if (/\b(?:next|volgende)\b/i.test(message)) return null;
  const named = findDay(message, day)?.[0];
  const on = !named || named === day ? first : named;
  return { from: on, to: on };
}
