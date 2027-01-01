import { toMinutes } from '../common/dates';
import { isSameSport } from '../common/sport';

/** What's used of a workout as Garmin gives it. */
export interface Activity {
  activityId: number;
  activityType?: { typeKey?: string };
  // '2026-08-31 17:01:18'
  startTimeLocal: string;
  // In seconds, by the watch's timer. Not movingDuration: in a hall it sees
  // next to no moving
  duration?: number | null;
  // In meters
  distance?: number | null;
  elevationGain?: number | null;
  averageHR?: number | null;
}

// Garmin's names are like trail_running, virtual_ride and indoor_cycling
const TYPES: [RegExp, string][] = [
  [/(^|_)run(ning)?(_|$)/, 'running'],
  [/(^|_)(cycling|biking|ride|bmx)(_|$)/, 'cycling'],
  [/(^|_)(walk(ing)?|hik(e|ing))(_|$)/, 'walking'],
  [/(^|_)soccer(_|$)/, 'football'],
];
// A workout typed in by hand starts about then
const SAME_START = 60;
// Could be any sport: you choose which in the app
const VAGUE = ['Stop watch', 'Other'];
export const isVague = (type: string) => VAGUE.includes(type);

/** Garmin's "strength_training" as a type here: "Strength training". */
export function sportFrom(key = 'workout'): string {
  const known = TYPES.find(([pattern]) => pattern.test(key));
  if (known) return known[1];
  const words = key.replaceAll('_', ' ');
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 50);
}

/** The part of a workout that follows Garmin. */
export function factsOf(activity: Activity) {
  const { distance, averageHR, elevationGain } = activity;
  return {
    type: sportFrom(activity.activityType?.typeKey),
    day: activity.startTimeLocal.slice(0, 10),
    time: activity.startTimeLocal.slice(11, 16),
    minutes: Math.max(1, Math.round((activity.duration ?? 0) / 60)),
    distanceKm: distance ? Math.round(distance / 10) / 100 : null,
    heartRate: averageHR ? Math.round(averageHR) : null,
    elevation: elevationGain ? Math.round(elevationGain) : null,
  };
}

interface Moment {
  type: string;
  day: string;
  time: string;
}

/** The same workout, already typed in by hand: then there's no second one. */
export const findByHand = <T extends Moment>(
  rows: T[],
  { type, day, time }: Moment,
): T | undefined =>
  rows.find(
    (row) =>
      row.day === day &&
      (isVague(type) || isSameSport(row.type, type)) &&
      Math.abs(toMinutes(row.time) - toMinutes(time)) <= SAME_START,
  );

/** The token in an answer whose shape Garmin doesn't describe. */
export function tokenFrom(body: string): string | null {
  let answer: unknown = body.trim();
  try {
    answer = JSON.parse(body);
  } catch {
    // The token itself, then
  }
  if (answer && typeof answer === 'object') {
    const fields = answer as Record<string, unknown>;
    answer = fields.access_token ?? fields.accessToken ?? fields.token;
  }
  return typeof answer === 'string' && /^[\w.~+/=-]{10,}$/.test(answer)
    ? answer
    : null;
}

/** A night as Garmin gives it. The times are local, written as if in UTC. */
export interface Night {
  calendarDate: string | null;
  sleepStartTimestampLocal: number | null;
  sleepEndTimestampLocal: number | null;
  sleepTimeSeconds: number | null;
  sleepWindowConfirmed?: boolean | null;
  sleepScores?: { overall?: { value?: number | null } | null } | null;
}

const clock = (local: number) => new Date(local).toISOString().slice(11, 16);

/** The night as in the app; null: not worn, or Garmin isn't done with it. */
export function nightOf(night: Night) {
  const start = night.sleepStartTimestampLocal;
  const end = night.sleepEndTimestampLocal;
  if (!night.calendarDate || !night.sleepTimeSeconds || !start || !end) {
    return null;
  }
  if (night.sleepWindowConfirmed === false) return null;
  return {
    day: night.calendarDate,
    bedtime: clock(start),
    wakeTime: clock(end),
    score: night.sleepScores?.overall?.value ?? null,
  };
}
