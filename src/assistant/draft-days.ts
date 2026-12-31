import {
  addDays,
  daysBetween,
  fromMinutes,
  toMinutes,
  weekday,
  weekStart,
} from '../common/dates';
import { type TimeOfDay } from '../common/enums';
import { sportMinutes } from '../common/sport';

// Full days, worked out by the app itself. The assistant only makes them
// personal: asked to think up a whole week, small AIs stop after a few things.

export interface DraftHabit {
  name: string;
  when: TimeOfDay;
  sport: boolean;
  // Left out: what it usually takes, by its name
  minutes?: number;
  // The days it's due, or for a number of times a week: how many are left in
  // each week, by its Monday
  days: string[];
  timesLeft: Record<string, number> | null;
}

/** Something to work on, most important first. */
export interface DraftTask {
  title: string;
  by: string | null;
  // A loose to-do is done in one go; the rest gets time on more days
  once: boolean;
}

export interface DraftDay {
  day: string;
  wake: string;
  bed: string;
  // From when on it can be planned: today that is now
  from: string | null;
  // Meals, routines, appointments: with a time already
  busy: { from: string; to: string; what: string }[];
  // Minutes of it in their own calendars, like a shift at work
  away?: number;
  // What's on it without a time too
  titles: string[];
  // On a break from habits and goals
  paused: boolean;
}

export interface DraftInput {
  days: DraftDay[];
  windDown: number;
  state: 'unknown' | 'steady' | 'wobbly' | 'struggling';
  habits: DraftHabit[];
  tasks: DraftTask[];
  // Not in touch for a while, longest first
  friends: string[];
  // What they like to unwind with
  unwind: { name: string; minutes: number }[];
  // Breakfast is skipped often
  breakfast: boolean;
  // The moment urges mostly come: something is on just before it
  hardMoment: string | null;
}

export interface Block {
  id: string;
  day: string;
  startTime: string;
  endTime: string;
  title: string;
  // 'work' is part of something larger, 'todo' done in one go
  kind: 'work' | 'todo' | 'habit' | 'move' | 'care' | 'people' | 'free';
}

const STEP = 5;
const GAP = 10;
const SHORT = 15;
const WALK = 30;
const EVENING = 60;
const LONGEST_EVENING = 90;
const URGENT_DAYS = 7;
// A day at work already: at most one thing to work on next to it
const WORKDAY = 6 * 60;
const NO_OF_LIGHT = 4;
// Minutes of each block of work: a hard week asks for small ones
const WORK = {
  steady: [90, 90, 90],
  unknown: [90, 90, 60],
  wobbly: [75, 60, 45],
  struggling: [45, 30],
};
const WORK_AT = ['09:00', '10:45', '14:00'];
// Belgian ones with a fixed date
const HOLIDAYS = [
  '01-01',
  '05-01',
  '07-21',
  '08-15',
  '11-01',
  '11-11',
  '12-25',
];
const SPORTY =
  /sport|train|voetbal|football|soccer|padel|tennis|gym|fitness|\brun|lopen|swim|zwem|cycl|fiets|\bwalk|wandel|yoga/i;
const OUTSIDE = ['Walk outside', 'Walk with music or a podcast', 'Fresh air'];
const EVENINGS = [
  'Read or listen to music',
  'Film or series',
  'Time for a hobby',
  'Draw, write or make something',
  'Game or puzzle',
];

const isFree = (day: string) =>
  weekday(day) === 7 || HOLIDAYS.includes(day.slice(5));

/** Whole days around what's there already, never the same week of copies. */
export function draftDays(input: DraftInput): Block[] {
  const { days, state, habits, tasks, windDown } = input;
  const left = new Map(
    habits.map((habit) => [habit.name, { ...habit.timesLeft }]),
  );
  const lastSport = new Map<string, string>();
  const doneOnce = new Set<string>();
  const people = [...input.friends];
  let peopleAt = '';
  let turn = 0;

  return days.flatMap((frame, index) => {
    const { day } = frame;
    const blocks: Omit<Block, 'id'>[] = [];
    const wake = toMinutes(frame.wake);
    const bed = toMinutes(frame.bed);
    // A bedtime past midnight: the day ends at midnight here
    const end = (bed <= wake ? 1440 : bed) - windDown;
    const start = Math.max(wake, frame.from ? toMinutes(frame.from) : 0);
    const busy = frame.busy.map((row) => ({
      from: toMinutes(row.from),
      to: toMinutes(row.to),
    }));
    const has = (title: string) =>
      [...frame.titles, ...blocks.map((block) => block.title)].some(
        (one) => one.trim().toLowerCase() === title.trim().toLowerCase(),
      );

    // At the free moment closest to `at`, between `after` and `before`
    const put = (
      kind: Block['kind'],
      title: string,
      minutes: number,
      at: number,
      after: number,
      before: number,
    ): boolean => {
      if (has(title) && kind !== 'work') return false;
      const first = Math.ceil(Math.max(after, start) / STEP) * STEP;
      let best: number | null = null;
      for (
        let from = first;
        from + minutes <= Math.min(before, end);
        from += STEP
      ) {
        const isOpen = busy.every(
          (other) =>
            from >= other.to + (other.to - other.from > SHORT ? GAP : 0) ||
            from + minutes + (minutes > SHORT ? GAP : 0) <= other.from,
        );
        if (
          isOpen &&
          (best === null || Math.abs(from - at) < Math.abs(best - at))
        ) {
          best = from;
        }
      }
      if (best === null) return false;
      busy.push({ from: best, to: best + minutes });
      blocks.push({
        day,
        kind,
        title,
        startTime: fromMinutes(best),
        endTime: fromMinutes(best + minutes),
      });
      return true;
    };
    const clock = toMinutes;
    const noon = clock('12:30');
    const isRest = frame.paused || isFree(day);

    // The morning
    if (input.breakfast) {
      put('care', 'Breakfast', 20, wake + 40, wake, clock('10:30'));
    }
    const small = frame.paused
      ? []
      : habits.filter(
          (habit) =>
            !habit.sport && !habit.timesLeft && habit.days.includes(day),
        );
    for (const { name } of small.filter(({ when }) => when === 'morning')) {
      put('habit', name, SHORT, wake + 45, wake, noon);
    }

    // The evening ends with what belongs there
    for (const { name } of small.filter(({ when }) => when === 'evening')) {
      const isLast =
        /journal|dagboek|diary|write|schrijf|read|lezen|stretch|meditat/i;
      put(
        'habit',
        name,
        SHORT,
        isLast.test(name) ? end - 2 * SHORT : clock('19:15'),
        clock('17:30'),
        end,
      );
    }

    // To move: a sport habit when it's its turn, else outside for a bit
    const isSporty = frame.titles.some((title) => SPORTY.test(title));
    const week = weekStart(day);
    const sport = frame.paused
      ? undefined
      : habits.find((habit) => {
          if (!habit.sport && !habit.timesLeft) return false;
          if (!habit.timesLeft) return habit.days.includes(day);
          const times = left.get(habit.name)?.[week] ?? 0;
          const last = lastSport.get(habit.name);
          // Spread out, but in time to still make it this week
          const daysLeft = 8 - weekday(day);
          return (
            times > 0 &&
            (times >= daysLeft ||
              !last ||
              daysBetween(last, day) >= Math.floor(7 / (times + 1)) + 1)
          );
        });
    const isExtra = sport && !sport.sport;
    if (sport && (isExtra || !isSporty)) {
      const at = {
        morning: clock('10:00'),
        afternoon: clock('17:00'),
        evening: clock('19:30'),
        anytime: clock('17:00'),
      }[sport.when];
      if (
        put(
          'habit',
          sport.name,
          sport.minutes ?? sportMinutes(sport.name),
          at,
          wake + 60,
          end - 60,
        )
      ) {
        lastSport.set(sport.name, day);
        const weeks = left.get(sport.name);
        if (weeks?.[week]) weeks[week]--;
      }
    }
    if (!isSporty && (!sport || isExtra)) {
      put(
        'move',
        OUTSIDE[index % OUTSIDE.length],
        isRest ? 2 * WALK : WALK,
        isRest ? clock('14:30') : clock('16:15'),
        clock('10:00'),
        clock('19:00'),
      );
    }

    // Work: what's due soon first, taking turns with what else matters
    const open = tasks.filter(
      (task) => !(task.by && task.by < day) && !doneOnce.has(task.title),
    );
    const isUrgent = ({ by }: DraftTask) =>
      by !== null && daysBetween(day, by) <= URGENT_DAYS;
    const larger = open.filter(({ once }) => !once);
    const queue = [
      ...larger.filter(isUrgent).toSorted((a, b) => a.by!.localeCompare(b.by!)),
      ...larger.filter((task) => !isUrgent(task)),
    ];
    const sizes = WORK[state];
    const wanted = frame.paused
      ? 0
      : isRest
        ? // On a day off only what can't wait
          Number(larger.some(({ by }) => by && daysBetween(day, by) <= 2))
        : weekday(day) === 6
          ? 1
          : // The same thing three times a day is no plan
            Math.min(sizes.length, queue.length > 1 ? 3 : 2);
    const most = (frame.away ?? 0) >= WORKDAY ? 1 : wanted;
    const later = Math.max(0, wake - clock('07:00'));
    for (
      let block = 0;
      block < Math.min(wanted, most) && queue.length;
      block++
    ) {
      // The most urgent opens the day; the others take turns after it
      const others = queue.slice(1);
      const task =
        block % 2 === 0 || !others.length
          ? queue[
              block === 0 ? 0 : isUrgent(queue[0]) ? 0 : turn % queue.length
            ]
          : others[turn++ % others.length];
      put(
        'work',
        task.title,
        sizes[block],
        clock(WORK_AT[block]) + later,
        wake + 60,
        clock('18:00'),
      );
    }
    // Loose ends, one or two a day
    if (!isRest) {
      const loose = open
        .filter(({ once }) => once)
        .toSorted((a, b) => (a.by ?? '9').localeCompare(b.by ?? '9'));
      for (const task of loose.slice(0, state === 'struggling' ? 1 : 2)) {
        if (
          put('todo', task.title, 30, clock('15:45'), wake + 60, clock('20:00'))
        ) {
          doneOnce.add(task.title);
        }
      }
    }
    for (const { name } of small.filter(({ when }) => when === 'afternoon')) {
      put('habit', name, SHORT, clock('13:15'), noon, clock('18:30'));
    }

    // Someone to be in touch with, every other day at most
    const evening = input.hardMoment
      ? Math.min(toMinutes(input.hardMoment) - 30, end - EVENING)
      : clock('20:00');
    const hasPeople =
      people.length > 0 && (!peopleAt || daysBetween(peopleAt, day) >= 2);
    if (hasPeople) {
      const who = people.shift()!;
      people.push(who);
      if (
        put(
          'people',
          `Call or text ${who}`,
          20,
          Math.max(clock('19:30'), evening - 20),
          clock('17:00'),
          end,
        )
      ) {
        peopleAt = day;
      }
    }

    // Another one every day, also when only one day is planned
    const calm = input.unwind.length
      ? input.unwind[daysBetween('2024-01-01', day) % input.unwind.length]
      : { name: EVENINGS[index % EVENINGS.length], minutes: EVENING };
    // Something nice, and a longer one on a day off
    if (isRest || weekday(day) === 6) {
      put(
        'free',
        'Free time',
        90,
        clock('15:45'),
        clock('13:00'),
        clock('18:30'),
      );
    }
    put(
      'free',
      calm.name,
      Math.min(calm.minutes, LONGEST_EVENING),
      evening,
      clock('18:30'),
      end,
    );
    if (weekday(day) === 7 && !frame.paused) {
      put('care', 'Look ahead at the week', 20, clock('18:00'), noon, end);
    }

    return blocks
      .toSorted((a, b) => a.startTime.localeCompare(b.startTime))
      .map((block, number) => ({ id: `${day}#${number + 1}`, ...block }));
  });
}

/** Of a lighter day: what was due anyway, and what's good for them. */
export function lighten(blocks: Block[]): Block[] {
  const order: Block['kind'][] = [
    'work',
    'habit',
    'move',
    'people',
    'free',
    'care',
    'todo',
  ];
  const kept: Block[] = [];
  // One of each kind, then what's left
  for (const all of [true, false]) {
    for (const kind of order) {
      const more = blocks.find(
        (block) => block.kind === kind && !kept.includes(block),
      );
      if (more && kept.length < NO_OF_LIGHT && (all || kind !== 'work')) {
        kept.push(more);
      }
    }
  }
  return kept.toSorted((a, b) => a.startTime.localeCompare(b.startTime));
}

/** The Mondays of the weeks these days are in. */
export const mondays = (from: string, to: string) => {
  const all: string[] = [];
  for (let day = weekStart(from); day <= to; day = addDays(day, 7)) {
    all.push(day);
  }
  return all;
};
