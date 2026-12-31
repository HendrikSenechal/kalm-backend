import { dayRange, formatDay, onDay } from '../common/dates';
import { type Tracked } from './picture.data';

/** Of what they wrote themselves, for an AI. */
export const NOTE_LENGTH = 400;

/** The days with something on them: what's known, and what they wrote. */
export function byDay(
  from: string,
  to: string,
  { checkins, nights, entries, meals, workouts, hangouts }: Tracked,
) {
  return dayRange(from, to).flatMap((date) => {
    const [night] = onDay(nights, date);
    const written = onDay(entries, date);
    const known = {
      moods: onDay(checkins, date).map((row) => ({
        at: row.time,
        mood: row.mood,
        energy: row.energy ?? undefined,
        tags: row.tags.length ? row.tags : undefined,
        note: row.note?.slice(0, NOTE_LENGTH),
      })),
      slept: night && [night.bedtime, night.wakeTime].join(' to '),
      rested: night?.rested ?? undefined,
      ate: onDay(meals, date).map(
        (row) => `${row.time} ${row.kind}: ${row.description.slice(0, 60)}`,
      ),
      moved: onDay(workouts, date).map(({ type, time }) =>
        [time, type].filter(Boolean).join(' '),
      ),
      saw: onDay(hangouts, date).map(({ friends: who, activity, feeling }) =>
        [
          who.map(({ name }) => name).join(', '),
          activity,
          feeling && `felt ${feeling} of 5`,
        ]
          .filter(Boolean)
          .join(', '),
      ),
      journal: written.map(
        ({ time, moment, text }) =>
          `${[time, moment !== 'other' && moment].filter(Boolean).join(' ')}: ${text.slice(0, NOTE_LENGTH)}`,
      ),
    };
    const filled = Object.entries(known).filter(([, value]) =>
      Array.isArray(value) ? value.length : value,
    );
    if (!filled.length) return [];
    return [
      {
        date,
        known: {
          day: `${formatDay(date).slice(0, 3)} ${date}`,
          ...Object.fromEntries(filled),
        },
        // Whole, to look for signs of danger
        written: [
          ...onDay(checkins, date).map(({ note }) => note),
          ...written.map(({ text }) => text),
        ].filter((text): text is string => Boolean(text)),
      },
    ];
  });
}
