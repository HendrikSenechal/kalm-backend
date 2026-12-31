import { addDays } from '../common/dates';

export interface FeedEvent {
  uid: string;
  title: string;
  day: string;
  // Empty: the whole day
  startTime: string | null;
  endTime: string | null;
  notes: string | null;
  repeat?: 'DAILY' | 'YEARLY';
  // The days it doesn't repeat on
  except?: string[];
}

const ZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Brussels',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const escape = (text: string) =>
  text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

// At most 75 bytes a line; the rest goes on, after a space
function fold(line: string): string {
  const parts: string[] = [];
  let part = '';
  for (const char of line) {
    if (Buffer.byteLength(part + char) > (parts.length ? 74 : 75)) {
      parts.push(part);
      part = '';
    }
    part += char;
  }
  return [...parts, part].join('\r\n ');
}

/** An iCal calendar for Google Calendar to subscribe to. */
export function buildFeed(events: FeedEvent[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const plain = (day: string) => day.replaceAll('-', '');
  const local = (day: string, time: string) =>
    `TZID=Europe/Brussels:${plain(day)}T${time.replace(':', '')}00`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kalm//Planner//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Kalm',
    ...ZONE,
    ...events.flatMap((event) => {
      const { day, startTime, endTime } = event;
      return [
        'BEGIN:VEVENT',
        `UID:${event.uid}@kalm`,
        `DTSTAMP:${stamp}`,
        ...(startTime
          ? [
              `DTSTART;${local(day, startTime)}`,
              // An end before the start is on the next day
              ...(endTime
                ? [
                    `DTEND;${local(endTime > startTime ? day : addDays(day, 1), endTime)}`,
                  ]
                : ['DURATION:PT30M']),
            ]
          : [
              `DTSTART;VALUE=DATE:${plain(day)}`,
              `DTEND;VALUE=DATE:${plain(addDays(day, 1))}`,
            ]),
        ...(event.repeat ? [`RRULE:FREQ=${event.repeat}`] : []),
        ...(startTime
          ? (event.except ?? []).map((on) => `EXDATE;${local(on, startTime)}`)
          : []),
        `SUMMARY:${escape(event.title)}`,
        ...(event.notes ? [`DESCRIPTION:${escape(event.notes)}`] : []),
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      ];
    }),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
