// Days are 'YYYY-MM-DD' and times 'HH:MM', in Belgian time: what the clock
// says where you live, whatever the server's own time zone.

const TIME_ZONE = 'Europe/Brussels';
export const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** '2026-12-27 14:05' for now, or for a given moment. */
export const localNow = (date = new Date()) =>
  date.toLocaleString('sv-SE', { timeZone: TIME_ZONE }).slice(0, 16);

export const today = () => localNow().slice(0, 10);

const utc = (day: string) => new Date(`${day}T00:00:00Z`);

export function addDays(day: string, amount: number): string {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

/** How many days from `from` to `to`. */
export const daysBetween = (from: string, to: string) =>
  Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);

/** 1 (Monday) to 7 (Sunday). */
export const weekday = (day: string) => utc(day).getUTCDay() || 7;

export const weekStart = (day: string) => addDays(day, 1 - weekday(day));

export const isWeekend = (day: string) => weekday(day) >= 6;

/** Every day from `from` up to and including `to`. */
export function dayRange(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export const toMinutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function fromMinutes(minutes: number): string {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
}

/** Minutes between two clock times, the short way round midnight. */
export function clockDistance(a: string, b: string): number {
  const gap = Math.abs(toMinutes(a) - toMinutes(b));
  return Math.min(gap, 1440 - gap);
}

/** Hours slept between bedtime and wake time, also past midnight. */
export const hoursBetween = (from: string, to: string) =>
  ((toMinutes(to) - toMinutes(from) + 1440) % 1440) / 60;

/** A day in words: 'Sat 12 Jun'. */
export const formatDay = (day: string) =>
  utc(day).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** Those of that day. */
export const onDay = <T extends { day: string }>(rows: T[], day: string) =>
  rows.filter((row) => row.day === day);
