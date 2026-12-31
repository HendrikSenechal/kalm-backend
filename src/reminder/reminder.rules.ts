import { createHash } from 'node:crypto';
import { type Settings } from '../drizzle/schema.types';
import { addDays, fromMinutes, isWeekend, toMinutes } from '../common/dates';

// After a restart, a reminder of up to half an hour ago still goes out
const LATE_MINUTES = 30;

/** Whether it's time for something planned at `at`. */
export function isTime(at: string | null, now: string): boolean {
  if (!at) return false;
  const late = toMinutes(now) - toMinutes(at);
  return late >= 0 && late < LATE_MINUTES;
}

/** When to say it on a day the routine is at another time than usual. */
export function movedAlong(
  at: string,
  routines: {
    startTime: string | null;
    usualTime: string | null;
    isMoved: boolean;
  }[],
): string {
  const moved = routines.find(({ isMoved }) => isMoved);
  if (!moved?.startTime) return at;
  if (!moved.usualTime) return moved.startTime;
  const minutes =
    toMinutes(at) + toMinutes(moved.startTime) - toMinutes(moved.usualTime);
  return fromMinutes(Math.min(1439, Math.max(0, minutes)));
}

const CHECKUP_FROM = 10 * 60;
const CHECKUP_UNTIL = 20 * 60;
const CHECKUP_GAP = 60;

/**
 * When the random check-up comes: another moment every day, the same one for
 * the whole of that day (`seed`), and at least an hour from the others.
 */
export function checkupTime(
  seed: string,
  others: (string | null)[],
): string | null {
  const taken = others.filter((time) => time !== null).map(toMinutes);
  const free = Array.from(
    { length: CHECKUP_UNTIL - CHECKUP_FROM },
    (_, n) => CHECKUP_FROM + n,
  ).filter((minute) =>
    taken.every((other) => Math.abs(minute - other) >= CHECKUP_GAP),
  );
  if (!free.length) return null;
  const random = createHash('sha256').update(seed).digest().readUInt32BE(0);
  return fromMinutes(free[random % free.length]);
}

/**
 * The night whose wind-down starts now, as the day it ends on; null: none.
 * The bedtime is the one of that day (Friday night is a weekend night), and
 * may be after midnight.
 */
export function windDownNow(
  { rhythm }: Settings,
  day: string,
  now: string,
): { wakeDay: string; bed: string } | null {
  if (!rhythm.windDown) return null;
  for (const wakeDay of [day, addDays(day, 1)]) {
    const { bed } = isWeekend(wakeDay) ? rhythm.weekend : rhythm.workday;
    if (!bed) continue;
    // Minutes from the start of today
    const evening = bed >= '12:00';
    const bedAt =
      toMinutes(bed) + (wakeDay === day ? 0 : 1440) - (evening ? 1440 : 0);
    const late = toMinutes(now) - (bedAt - rhythm.windDown);
    if (late >= 0 && late < LATE_MINUTES) return { wakeDay, bed };
  }
  return null;
}
