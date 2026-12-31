import { buildFeed } from './calendar-feed';
import { parseCalendar } from './calendar.parse';

const wrap = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:test',
    'BEGIN:VTIMEZONE',
    'TZID:America/New_York',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:-0500',
    'TZOFFSETTO:-0400',
    'DTSTART:19700308T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:-0400',
    'TZOFFSETTO:-0500',
    'DTSTART:19701101T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    ...events.flatMap((event) => [
      'BEGIN:VEVENT',
      ...event.split('\n'),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n');

describe('parseCalendar', () => {
  it('shows times as the clock here, from UTC and from another zone', () => {
    const ics = wrap(
      'UID:a\nDTSTART:20261221T080000Z\nDTEND:20261221T090000Z\nSUMMARY:Dentist',
      'UID:b\nDTSTART;TZID=America/New_York:20261222T100000\nDTEND;TZID=America/New_York:20261222T110000\nSUMMARY:Call',
    );
    expect(parseCalendar(ics, '2026-12-21', '2026-12-27')).toEqual([
      {
        title: 'Dentist',
        day: '2026-12-21',
        startTime: '09:00',
        endTime: '10:00',
        location: null,
      },
      {
        title: 'Call',
        day: '2026-12-22',
        startTime: '16:00',
        endTime: '17:00',
        location: null,
      },
    ]);
  });

  it('repeats, without the cancelled one and with the moved one', () => {
    const ics = wrap(
      'UID:c\nDTSTART:20261201T170000Z\nDTEND:20261201T180000Z\nRRULE:FREQ=WEEKLY\nEXDATE:20261215T170000Z\nSUMMARY:Football',
      'UID:c\nRECURRENCE-ID:20261222T170000Z\nDTSTART:20261223T190000Z\nDTEND:20261223T200000Z\nSUMMARY:Football (moved)',
    );
    expect(
      parseCalendar(ics, '2026-12-08', '2026-12-31').map(
        ({ day, startTime, title }) => [day, startTime, title],
      ),
    ).toEqual([
      ['2026-12-08', '18:00', 'Football'],
      ['2026-12-23', '20:00', 'Football (moved)'],
      ['2026-12-29', '18:00', 'Football'],
    ]);
  });

  it('puts whole days on every day they cover', () => {
    const ics = wrap(
      'UID:d\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20261227\nSUMMARY:Holiday',
    );
    expect(
      parseCalendar(ics, '2026-12-25', '2026-12-31').map(({ day }) => day),
    ).toEqual(['2026-12-25', '2026-12-26']);
  });
});

describe('a shift at night', () => {
  const times = (ics: string, from: string, to: string) =>
    parseCalendar(ics, from, to).map((event) => [
      event.day,
      event.startTime,
      event.endTime,
    ]);

  it('is on the next morning too, also when only that day is asked', () => {
    const ics = wrap(
      'UID:n\nDTSTART:20261221T210000Z\nDTEND:20261222T050000Z\nSUMMARY:Late',
    );
    expect(times(ics, '2026-12-21', '2026-12-27')).toEqual([
      ['2026-12-21', '22:00', '06:00'],
      ['2026-12-22', '00:00', '06:00'],
    ]);
    expect(times(ics, '2026-12-22', '2026-12-22')).toEqual([
      ['2026-12-22', '00:00', '06:00'],
    ]);
  });

  it('that ends at midnight stays on its day', () => {
    const ics = wrap(
      'UID:m\nDTSTART:20261221T150000Z\nDTEND:20261221T230000Z\nSUMMARY:Late',
    );
    expect(times(ics, '2026-12-21', '2026-12-27')).toEqual([
      ['2026-12-21', '16:00', '00:00'],
    ]);
  });
});

describe('buildFeed', () => {
  it('leaves out the days a routine is at another time', () => {
    const feed = buildFeed([
      {
        uid: 'routine-1',
        title: 'Morning',
        day: '2026-07-01',
        startTime: '07:00',
        endTime: '07:30',
        notes: null,
        repeat: 'DAILY',
        except: ['2026-07-02'],
      },
    ]);
    expect(
      parseCalendar(feed, '2026-07-01', '2026-07-03').map(({ day }) => day),
    ).toEqual(['2026-07-01', '2026-07-03']);
  });

  it('can be read back, with special characters and past midnight', () => {
    const title = `Dinner; wine, "cheese" and ${'a very long title '.repeat(6)}é`;
    const feed = buildFeed([
      {
        uid: '1',
        title,
        day: '2026-07-01',
        startTime: '22:00',
        endTime: '00:30',
        notes: 'a\nb',
      },
      {
        uid: '2',
        title: 'Birthday',
        day: '1995-07-02',
        startTime: null,
        endTime: null,
        notes: null,
        repeat: 'YEARLY',
      },
    ]);
    expect(
      feed.split('\r\n').every((line) => Buffer.byteLength(line) <= 75),
    ).toBe(true);
    expect(parseCalendar(feed, '2026-07-01', '2026-07-31')).toEqual([
      {
        title,
        day: '2026-07-01',
        startTime: '22:00',
        endTime: '00:30',
        location: null,
      },
      {
        title: 'Birthday',
        day: '2026-07-02',
        startTime: null,
        endTime: null,
        location: null,
      },
      {
        title,
        day: '2026-07-02',
        startTime: '00:00',
        endTime: '00:30',
        location: null,
      },
    ]);
  });
});
