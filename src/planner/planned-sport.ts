import { toMinutes } from '../common/dates';
import { isSameSport } from '../common/sport';
import { isAbout, isCall } from './topic';

interface Item {
  title: string;
  startTime: string | null;
  done: boolean;
}

// "Buy running shoes" and "Drinks after football" aren't doing it
const NOT_DOING =
  /\b(buy|order|sell|return|book|watch|plan|drinks?|dinner|lunch|eat|kopen|bestellen|verkopen|boeken|kijken|plannen|borrel|eten)\b/i;
// What was planned about then is what you did
const AROUND = 60;

const isSport = (title: string, sport: string) =>
  !NOT_DOING.test(title) &&
  !isCall(title) &&
  (isAbout(title, sport) || isSameSport(title, sport));

// Without a time it can be any moment of the day
const apart = ({ startTime }: Item, time: string) =>
  startTime ? Math.abs(toMinutes(startTime) - toMinutes(time)) : 24 * 60;

/**
 * What a workout was planned as, of that day: at whatever time, but the
 * nearest one first. `times`: how often the sport was done that day. What's
 * ticked off already took one of those.
 */
export function plannedAs<T extends Item>(
  items: T[],
  { type, time }: { type: string; time: string },
  times: number,
): T | undefined {
  const same = items.filter(({ title }) => isSport(title, type));
  if (same.filter(({ done }) => done).length >= times) return undefined;
  return same
    .filter(({ done }) => !done)
    .sort((a, b) => apart(a, time) - apart(b, time))[0];
}

/** The sport that was planned around a time, out of the ones you do. */
export function sportAround(
  items: Item[],
  time: string,
  sports: string[],
): string | undefined {
  const near = items
    .filter((item) => apart(item, time) <= AROUND)
    .sort((a, b) => apart(a, time) - apart(b, time));
  for (const { title } of near) {
    const sport = sports.find((name) => isSport(title, name));
    if (sport) return sport;
  }
  return undefined;
}
