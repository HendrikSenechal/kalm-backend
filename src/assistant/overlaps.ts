import { fromMinutes, toMinutes } from '../common/dates';

interface Timed {
  title: string;
  startTime: string | null;
  endTime: string | null;
}

// Without an end it takes a moment
const SHORT = 15;
const DAY = 24 * 60;

function spanOf({ startTime, endTime }: Timed): [number, number] | null {
  if (!startTime) return null;
  const start = toMinutes(startTime);
  const end = endTime ? toMinutes(endTime) : start + SHORT;
  // Past midnight
  return [start, end <= start ? end + DAY : end];
}

/** What on the same day is at the same time, with when it is. */
export function overlapsWith(item: Timed, others: Timed[]): string[] {
  const own = spanOf(item);
  if (!own) return [];
  return others.flatMap((other) => {
    const span = spanOf(other);
    if (!span || span[0] >= own[1] || own[0] >= span[1]) return [];
    return [
      `${other.title}, ${other.startTime} to ${fromMinutes(span[1] % DAY)}`,
    ];
  });
}
