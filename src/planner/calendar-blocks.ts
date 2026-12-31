import { type CalendarBlock } from '../drizzle/schema.types';
import { addDays, fromMinutes, toMinutes } from '../common/dates';

/** From and until when, as 'YYYY-MM-DD HH:MM' on the clock here. */
export interface Timed {
  title: string;
  begins: string;
  ends: string;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function later(moment: string, minutes: number): string {
  const total = toMinutes(moment.slice(11)) + minutes;
  const day = addDays(moment.slice(0, 10), Math.floor(total / 1440));
  return `${day} ${fromMinutes(total)}`;
}

/**
 * What the settings put before and after an appointment, like getting ready
 * for work. A block's words may be in the title, the place or the name of the
 * calendar. Several on the same side follow each other in the order of the
 * list.
 */
export function blocksAround(
  blocks: CalendarBlock[],
  calendar: string,
  event: Timed & { location: string | null },
): Timed[] {
  const text = plain([event.title, event.location, calendar].join('\n'));
  const fitting = blocks.filter(({ match }) => text.includes(plain(match)));

  const before = fitting.filter(({ place }) => place === 'before');
  let from = later(
    event.begins,
    -before.reduce((sum, { minutes }) => sum + minutes, 0),
  );
  const after = fitting.filter(({ place }) => place === 'after');
  let end = event.ends;
  return [
    ...before.map(({ title, minutes }) => {
      const begins = from;
      from = later(from, minutes);
      return { title, begins, ends: from };
    }),
    ...after.map(({ title, minutes }) => {
      const begins = end;
      end = later(end, minutes);
      return { title, begins, ends: end };
    }),
  ];
}
