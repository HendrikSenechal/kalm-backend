import { type CalendarBlock } from '../drizzle/schema.types';
import { blocksAround } from './calendar-blocks';
import { parseCalendar } from './calendar.parse';

const block = (
  title: string,
  minutes: number,
  place: CalendarBlock['place'] = 'before',
  match = 'bistro',
): CalendarBlock => ({ match, title, minutes, place });

const event: Parameters<typeof blocksAround>[2] = {
  title: 'Work at Bistró',
  location: null,
  begins: '2026-12-21 17:00',
  ends: '2026-12-21 22:00',
};
const times = (blocks: CalendarBlock[], calendar = 'Google', of = event) =>
  blocksAround(blocks, calendar, of).map(({ title, begins, ends }) => [
    title,
    begins,
    ends,
  ]);

describe('blocksAround', () => {
  it('puts one right before what has the word in it', () => {
    expect(times([block('Get ready', 45)])).toEqual([
      ['Get ready', '2026-12-21 16:15', '2026-12-21 17:00'],
    ]);
    expect(times([block('Get ready', 45, 'before', 'dentist')])).toEqual([]);
  });

  it('also looks at the place and the name of the calendar', () => {
    const shift = { ...event, title: 'Shift' };
    expect(times([block('Go', 30)], 'Bistro', shift)).toHaveLength(1);
    expect(
      times([block('Go', 30)], 'Google', { ...shift, location: 'Bistro' }),
    ).toHaveLength(1);
    expect(times([block('Go', 30)], 'Google', shift)).toEqual([]);
  });

  it('lets several follow each other, on both sides', () => {
    expect(
      times([
        block('Get ready', 30),
        block('Bike home', 20, 'after'),
        block('Bike there', 20),
        block('Shower', 15, 'after'),
      ]),
    ).toEqual([
      ['Get ready', '2026-12-21 16:10', '2026-12-21 16:40'],
      ['Bike there', '2026-12-21 16:40', '2026-12-21 17:00'],
      ['Bike home', '2026-12-21 22:00', '2026-12-21 22:20'],
      ['Shower', '2026-12-21 22:20', '2026-12-21 22:35'],
    ]);
  });
});

describe('parseCalendar with blocks', () => {
  const ics = (start: string, end: string) =>
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:test',
      'BEGIN:VEVENT',
      'UID:a',
      `DTSTART${start}`,
      `DTEND${end}`,
      'SUMMARY:Bistro',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
  const parse = (file: string, from: string, to = from) =>
    parseCalendar(file, from, to, (one) =>
      blocksAround(
        [block('Before', 30), block('After', 30, 'after')],
        'Google',
        one,
      ),
    ).map(({ title, day, startTime, endTime }) => [
      title,
      day,
      startTime,
      endTime,
    ]);

  it('keeps one that falls on the day before or after', () => {
    // 00:15 to 23:45 here
    const file = ics(':20261220T231500Z', ':20261221T224500Z');
    expect(parse(file, '2026-12-20')).toEqual([
      ['Before', '2026-12-20', '23:45', '00:15'],
    ]);
    expect(parse(file, '2026-12-21')).toEqual([
      ['Before', '2026-12-21', '00:00', '00:15'],
      ['Bistro', '2026-12-21', '00:15', '23:45'],
      ['After', '2026-12-21', '23:45', '00:15'],
    ]);
    expect(parse(file, '2026-12-22')).toEqual([
      ['After', '2026-12-22', '00:00', '00:15'],
    ]);
  });

  it('has only one of each around a night shift', () => {
    // 22:00 to 06:00 here
    const file = ics(':20261221T210000Z', ':20261222T050000Z');
    expect(parse(file, '2026-12-21', '2026-12-22')).toEqual([
      ['Before', '2026-12-21', '21:30', '22:00'],
      ['Bistro', '2026-12-21', '22:00', '06:00'],
      ['Bistro', '2026-12-22', '00:00', '06:00'],
      ['After', '2026-12-22', '06:00', '06:30'],
    ]);
  });

  it('has none around whole days', () => {
    const file = ics(';VALUE=DATE:20261221', ';VALUE=DATE:20261222');
    expect(parse(file, '2026-12-20', '2026-12-22')).toHaveLength(1);
  });
});
