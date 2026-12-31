import ICAL from 'ical.js';
import { addDays, dayRange, localNow } from '../common/dates';
import { type Timed } from './calendar-blocks';
import { type CalendarEventDto } from './planner.dto';

type ParsedEvent = Omit<CalendarEventDto, 'calendar' | 'color'>;

// Enough for a daily appointment of 25 years
const MAX_REPEATS = 10_000;

/**
 * The appointments of an iCal file from `from` up to and including `to`.
 * `around`: what comes with one that has a time, like getting ready for it.
 */
export function parseCalendar(
  ics: string,
  from: string,
  to: string,
  around: (event: Timed & { location: string | null }) => Timed[] = () => [],
): ParsedEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  const events = calendar.getAllSubcomponents('vevent');
  const uid = (event: ICAL.Component) => event.getFirstPropertyValue('uid');
  const isException = (event: ICAL.Component) =>
    event.hasProperty('recurrence-id');
  const found: ParsedEvent[] = [];

  const addTimed = (
    base: Pick<ParsedEvent, 'title' | 'location'>,
    begins: string,
    ends: string,
  ) => {
    const day = begins.slice(0, 10);
    const endTime = ends.slice(11);
    // A night shift is also on the next morning; until midnight sharp it isn't
    const lastDay =
      endTime === '00:00' ? addDays(ends.slice(0, 10), -1) : ends.slice(0, 10);
    const stop = lastDay < to ? lastDay : to;
    if (day >= from && day <= to) {
      found.push({ ...base, day, startTime: begins.slice(11), endTime });
    }
    const next = addDays(day, 1);
    for (const on of dayRange(next > from ? next : from, stop)) {
      found.push({
        ...base,
        day: on,
        startTime: '00:00',
        endTime: on === lastDay && endTime !== '00:00' ? endTime : '23:59',
      });
    }
  };

  const add = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time) => {
    if (item.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const base = {
      title: item.summary || 'Busy',
      location: item.location || null,
    };
    if (start.isDate) {
      // Whole days: the end is the day after the last one
      const first = start.toString().slice(0, 10);
      const last = addDays(end.toString().slice(0, 10), -1);
      const shown = dayRange(
        first > from ? first : from,
        last < first ? first : last < to ? last : to,
      );
      for (const day of shown) {
        if (day < from || day > to) continue;
        found.push({ ...base, day, startTime: null, endTime: null });
      }
      return;
    }
    const begins = localNow(start.toJSDate());
    const ends = localNow(end.toJSDate());
    addTimed(base, begins, ends);
    // Also when only this part is on one of the days
    for (const extra of around({ ...base, begins, ends })) {
      addTimed(
        { title: extra.title, location: null },
        extra.begins,
        extra.ends,
      );
    }
  };

  for (const component of events) {
    if (isException(component)) continue;
    const exceptions = events.filter(
      (other) => isException(other) && uid(other) === uid(component),
    );
    const event = new ICAL.Event(component, {
      exceptions,
      strictExceptions: true,
    });
    if (!event.startDate) continue;
    if (!event.isRecurring()) {
      add(event, event.startDate, event.endDate);
      continue;
    }
    // A moved one may come from a little after the last day
    const stop = addDays(to, 31);
    const iterator = event.iterator();
    for (let n = 0; n < MAX_REPEATS; n++) {
      const next = iterator.next();
      if (!next || next.toString().slice(0, 10) > stop) break;
      const { item, startDate, endDate } = event.getOccurrenceDetails(next);
      add(item, startDate, endDate);
    }
  }
  return found.sort((a, b) =>
    `${a.day}${a.startTime ?? ''}`.localeCompare(
      `${b.day}${b.startTime ?? ''}`,
    ),
  );
}
