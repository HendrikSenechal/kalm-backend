import { z } from 'zod';
import { PLANNER_TOPICS, type PlannerTopic } from '../common/enums';
import { type ChatAction } from '../drizzle/schema.types';
import {
  addDays,
  DAY_PATTERN,
  daysBetween,
  formatDay,
  fromMinutes,
  TIME_PATTERN,
  toMinutes,
  weekday,
} from '../common/dates';
import { type Block, lighten } from './draft-days';
import { type Shifted } from './shift-routines';

// Whole days planned at once, with one card a day in the chat

const MOST_DAYS = 14;
export const MOST_ITEMS = 100;

export const Range = z
  .object({
    from: z.string().regex(DAY_PATTERN).describe('YYYY-MM-DD'),
    to: z.string().regex(DAY_PATTERN).describe('YYYY-MM-DD, the last day'),
  })
  .refine(
    ({ from, to }) => from <= to && daysBetween(from, to) < MOST_DAYS,
    `At most ${MOST_DAYS} days, from the first to the last`,
  );

const Item = z.object({
  startTime: z
    .string()
    .nullable()
    .optional()
    .describe('HH:MM; left out for some time that day'),
  endTime: z.string().nullable().optional().describe('HH:MM'),
  title: z.string().describe('Short and neutral'),
  notes: z
    .string()
    .nullable()
    .optional()
    .describe('Only a practical hint, like the smallest first step'),
  topic: z
    .enum(PLANNER_TOPICS)
    .nullable()
    .optional()
    .describe('What it is about, for its colour; null when unsure'),
});

// No longest length in here: Gemini refuses a tool with it
export const PlanDays = z.object({
  // First, so the plan follows from it
  noticed: z
    .array(
      z.object({
        what: z
          .string()
          .describe(
            'One thing from their data that matters now, with its numbers, days or times',
          ),
        answer: z
          .string()
          .describe('What in this plan answers it, on which day and time'),
      }),
    )
    .describe(
      'Go through all of these before planning: mood and notes, sleep, meals, habits and routines that slip, the moment of the day urges come, friends (by name) not seen for long, what is due or matters most. Every answer is a block of the draft or something you add.',
    ),
  appointments: z
    .array(
      z.object({
        day: z.string().describe('YYYY-MM-DD'),
        title: z.string().describe('Short and neutral'),
        startTime: z.string().describe('HH:MM'),
        endTime: z
          .string()
          .nullable()
          .optional()
          .describe(
            'HH:MM; earlier than startTime when it ends after midnight',
          ),
      }),
    )
    .optional()
    .describe(
      'Only what they say in this message they have to be at, at a time they gave, and that is not planned yet: a shift, a party. Never your own ideas. Their routines move around it',
    ),
  from: z.string().describe('YYYY-MM-DD, the first day they asked for'),
  to: z.string().describe('YYYY-MM-DD, the last day they asked for'),
  // Asked for on its own: small AIs leave the same title on every day
  work: z
    .array(
      z.object({
        block: z.string().describe('The id of the block'),
        title: z
          .string()
          .describe(
            'The task and the exact step of that block, at most 60 characters. Every block of the same task has another step, each building on the one before',
          ),
        firstStep: z
          .string()
          .describe('What to do in the first two minutes, one short sentence'),
      }),
    )
    .optional()
    .describe('One for EVERY block of kind "work" in the draft, in order'),
  // The draft is saved as it is, but for what is said here: a day that's
  // forgotten is still a full one
  days: z
    .array(
      z.object({
        day: z.string().describe('YYYY-MM-DD'),
        fullness: z
          .enum(['full', 'light', 'free', 'only_added'])
          .optional()
          .describe(
            'full (when left out): the whole draft. light: a few blocks of it, only when they ask for an easier day. free: nothing but what is in add, and what you planned there before goes. only_added: what is there stays, add comes with it; for when they ask for just one thing',
          ),
        changes: z
          .array(
            z.object({
              block: z.string().describe('The id of the block in the draft'),
              title: z
                .string()
                .nullable()
                .optional()
                .describe('Made concrete, short and neutral'),
              notes: z
                .string()
                .nullable()
                .optional()
                .describe('A practical hint, like the smallest first step'),
              startTime: z.string().nullable().optional().describe('HH:MM'),
              endTime: z.string().nullable().optional().describe('HH:MM'),
              leaveOut: z.boolean().optional(),
            }),
          )
          .optional()
          .describe('Blocks of the draft to make concrete, move or leave out'),
        add: z
          .array(Item)
          .optional()
          .describe('What is not in the draft but belongs there'),
      }),
    )
    .describe('Every day they asked for'),
  replace: z
    .array(z.number())
    .optional()
    .describe(
      'Only with only_added: ids of items you planned earlier in this conversation that this takes the place of',
    ),
});

type Change = NonNullable<
  z.infer<typeof PlanDays>['days'][number]['changes']
>[number];

const WHOLE_WEEK = /\b(plan|whole|entire|full|hele|volledige)\b.*\bweek\b/i;
/** Every day is done over then, also one the AI says nothing about. */
export const isWholeWeek = (text: string) => WHOLE_WEEK.test(text);

// "Plan from tomorrow until Friday": also the days in between
const FROM_TO =
  /\bplan\b.*\b(until|till|through|to|from|between|tot|van|vanaf|tussen)\b/i;
const NAMES = [
  /\b(monday|maandag)\b/i,
  /\b(tuesday|dinsdag)\b/i,
  /\b(wednesday|woensdag)\b/i,
  /\b(thursday|donderdag)\b/i,
  /\b(friday|vrijdag)\b/i,
  /\b(saturday|zaterdag)\b/i,
  /\b(sunday|zondag)\b/i,
];
const NEAR = [
  /\b(today|tonight|vandaag|vanavond)\b/i,
  /(?<!\bafter )\b(tomorrow|morgen)\b/i,
  /\b(day after tomorrow|overmorgen)\b/i,
];

/**
 * Whether a message is about this day, or null when it names none: with "keep
 * Wednesday free", the other days stay as they are, whatever the AI makes of it.
 */
export function namedDays(text: string, day: string) {
  if (WHOLE_WEEK.test(text) || FROM_TO.test(text)) return null;
  const near = NEAR.flatMap((name, index) =>
    name.test(text) ? [addDays(day, index)] : [],
  );
  const names = NAMES.flatMap((name, index) =>
    name.test(text) ? [index + 1] : [],
  );
  if (!near.length && !names.length) return null;
  return (on: string) => near.includes(on) || names.includes(weekday(on));
}

/** The days with more in it than "as in the draft". */
export const daysSaidSomethingAbout = ({
  days,
  work = [],
}: Pick<z.infer<typeof PlanDays>, 'days' | 'work'>) =>
  new Set([
    ...days
      .filter(
        ({ fullness, changes, add }) =>
          (fullness && fullness !== 'full') || changes?.length || add?.length,
      )
      .map(({ day }) => day),
    // '2027-02-01#3'
    ...work.map(({ block }) => block.slice(0, 10)),
  ]);

/** Which days are done over, and which stay as they are. */
export function scopeOf(
  { days, work }: Pick<z.infer<typeof PlanDays>, 'days' | 'work'>,
  // Their message
  asked: string,
  today: string,
) {
  const about = daysSaidSomethingAbout({ days, work });
  const isNamed = namedDays(asked, today);
  const isOther = (on: string) => isNamed !== null && !isNamed(on);
  const isKept = (on: string) =>
    (!isWholeWeek(asked) && about.size > 0 && !about.has(on)) || isOther(on);
  const isOnlyAdded = (on: string) =>
    days.find(({ day }) => day === on)?.fullness === 'only_added';
  return {
    /** They named days, and not this one */
    isOther,
    /** Nothing is said about it */
    isKept,
    isOnlyAdded,
    isOver: (on: string) => !isKept(on) && !isOnlyAdded(on),
  };
}

/** The draft didn't know of a late night that was added since. */
export const startLater = (
  blocks: Block[],
  drafted: Shifted[],
  shifted: Shifted[],
): Block[] =>
  blocks.map((block) => {
    const start = shifted.find(({ day }) => day === block.day)?.from;
    const then = drafted.find(({ day }) => day === block.day);
    if (!start || !then || block.startTime >= start) return block;
    const minutes = toMinutes(start) - toMinutes(then.from ?? then.wake);
    const move = (time: string) => fromMinutes(toMinutes(time) + minutes);
    return {
      ...block,
      startTime: move(block.startTime),
      endTime: move(block.endTime),
    };
  });

// A habit and what's good for them follow from the title
const TOPICS: Record<Block['kind'], PlannerTopic | null> = {
  work: 'goal',
  todo: 'todo',
  habit: null,
  move: 'sport',
  care: null,
  people: 'friends',
  free: 'free',
};

/** The draft with what the assistant made of it; its own additions first. */
export function applyTo(
  draft: Block[],
  { days, work = [] }: Pick<z.infer<typeof PlanDays>, 'days' | 'work'>,
): Wanted[] {
  const added = days.flatMap(({ day, add = [] }) =>
    add.map((item) => ({ ...item, day })),
  );
  const changes = new Map<string, Change>(
    days.flatMap((one) =>
      (one.changes ?? []).map((change) => [change.block, change] as const),
    ),
  );
  const steps = new Map(work.map((step) => [step.block, step]));
  const kept = [...new Set(draft.map(({ day }) => day))].flatMap((day) => {
    const blocks = draft.filter((block) => block.day === day);
    const fullness = days.find((one) => one.day === day)?.fullness ?? 'full';
    if (fullness === 'only_added' || fullness === 'free') return [];
    return fullness === 'light' ? lighten(blocks) : blocks;
  });
  const moved: Wanted[] = [];
  const same: Wanted[] = [];
  for (const { id, day, title, startTime, endTime, kind } of kept) {
    const change = changes.get(id);
    if (change?.leaveOut) continue;
    const start =
      change?.startTime && TIME_PATTERN.test(change.startTime)
        ? change.startTime
        : startTime;
    const length = toMinutes(endTime) - toMinutes(startTime);
    const end =
      change?.endTime && TIME_PATTERN.test(change.endTime)
        ? change.endTime
        : later(start, length);
    const isMoved = start !== startTime || end !== endTime;
    const item = {
      day,
      title: (
        steps.get(id)?.title.trim() ||
        change?.title?.trim() ||
        title
      ).slice(0, 200),
      notes: change?.notes ?? steps.get(id)?.firstStep,
      topic: TOPICS[kind],
      startTime: start,
      endTime: end > start ? end : later(start, length),
    };
    (isMoved ? moved : same).push(item);
  }
  // What stays where it was gives way to nothing: it fitted
  return [...added, ...same, ...moved];
}

/** Asked for apart when the plan came without them. */
export const Steps = z.object({
  work: z.array(
    z.object({ block: z.string(), title: z.string(), firstStep: z.string() }),
  ),
});

export type Wanted = z.infer<typeof Item> & {
  day: string;
};

/** A time that's spoken for. */
export interface Taken {
  day: string;
  from: string;
  to: string;
  what: string;
}

// Without an end: what the planner shows it as
const HOUR = 60;
const later = (time: string, minutes: number) => {
  const total =
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes;
  const capped = Math.min(total, 23 * 60 + 59);
  return `${String(Math.floor(capped / 60)).padStart(2, '0')}:${String(capped % 60).padStart(2, '0')}`;
};
/** Until when something takes, up to midnight. */
export const endOf = (
  from: string,
  to: string | null | undefined,
  minutes = HOUR,
) => (to && to > from ? to : later(from, minutes));

interface Timed {
  startTime: string | null;
  endTime: string | null;
}

/** Past midnight, a shift takes what's left of this day. */
export const untilMidnight = ({ startTime, endTime }: Timed) =>
  startTime && endTime && endTime < startTime ? '23:59' : endTime;

/** How much of the day an appointment takes. */
export const minutesAway = (event: Timed) =>
  event.startTime
    ? toMinutes(endOf(event.startTime, untilMidnight(event))) -
      toMinutes(event.startTime)
    : 0;

/**
 * What can go in the planner, and why the rest can't. `now` is
 * 'YYYY-MM-DD HH:MM'.
 */
export function sortOut(
  wanted: Wanted[],
  taken: Taken[],
  titles: { day: string; title: string }[],
  now: string,
) {
  const today = now.slice(0, 10);
  const time = now.slice(11);
  const busy = [...taken];
  const known = new Set(titles.map((row) => nameOf(row.day, row.title)));
  const fits: Wanted[] = [];
  const skipped: string[] = [];
  for (const item of wanted) {
    const { day, startTime, endTime, title } = item;
    const why = (() => {
      if (!DAY_PATTERN.test(day)) return 'day is not YYYY-MM-DD';
      if (day < today) return 'that day is over';
      if (day > addDays(today, 2 * MOST_DAYS)) return 'too far ahead';
      if (known.has(nameOf(day, title))) return 'already planned that day';
      if (!startTime) return null;
      if (!TIME_PATTERN.test(startTime)) return 'startTime is not HH:MM';
      if (endTime && !TIME_PATTERN.test(endTime)) return 'endTime is not HH:MM';
      if (endTime && endTime <= startTime) {
        return 'ends before it starts';
      }
      if (day === today && startTime < time) return `it is ${time} already`;
      const end = endOf(
        startTime,
        untilMidnight({ startTime, endTime: endTime ?? null }),
      );
      const clash = busy.find(
        (other) =>
          other.day === day && other.from < end && other.to > startTime,
      );
      return clash
        ? `overlaps with ${clash.what}, ${clash.from} to ${clash.to}`
        : null;
    })();
    if (why) {
      skipped.push(`${title} (${day} ${startTime ?? ''}): ${why}`);
      continue;
    }
    fits.push(item);
    known.add(nameOf(day, title));
    if (startTime) {
      busy.push({
        day,
        from: startTime,
        to: endOf(
          startTime,
          untilMidnight({ startTime, endTime: endTime ?? null }),
        ),
        what: title,
      });
    }
  }
  return { fits, skipped };
}

const nameOf = (day: string, title: string) =>
  `${day} ${title.trim().toLowerCase()}`;

const lineOf = ({
  startTime,
  endTime,
  title,
}: Pick<Wanted, 'startTime' | 'endTime' | 'title'>) =>
  [startTime && [startTime, endTime].filter(Boolean).join(' – '), title]
    .filter(Boolean)
    .join('  ');

/** The card of one planned day. */
export function describeDay(
  day: string,
  items: Wanted[],
  replaced: number,
  // Their routines at another time than usual
  moved: { startTime: string; title: string }[] = [],
): Pick<ChatAction, 'label' | 'title' | 'detail' | 'lines' | 'path'> {
  return {
    label: !items.length && !replaced && moved.length ? 'Moved' : 'Planned',
    title: formatDay(day),
    detail: replaced
      ? `In place of ${replaced} ${replaced === 1 ? 'thing' : 'things'} from before`
      : '',
    // Some time that day comes last
    lines: [...items, ...moved]
      .toSorted((a, b) =>
        (a.startTime ?? '99').localeCompare(b.startTime ?? '99'),
      )
      .map(lineOf),
    path: `/plan?day=${day}`,
  };
}
