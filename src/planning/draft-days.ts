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

interface DraftHabit {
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
interface DraftTask {
  title: string;
  by: string | null;
  // A loose to-do is done in one go; the rest gets time on more days
  once: boolean;
}

interface DraftDay {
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

// 'HH:MM' in the code below, to read it as a time
const clock = toMinutes;
const NOON = clock('12:30');
const SPORT_AT: Record<TimeOfDay, string> = {
  morning: '10:00',
  afternoon: '17:00',
  evening: '19:30',
  anytime: '17:00',
};

const isFree = (day: string) =>
  weekday(day) === 7 || HOLIDAYS.includes(day.slice(5));

// Belonging at the very end of the day
const LAST_OF_DAY =
  /journal|dagboek|diary|write|schrijf|read|lezen|stretch|meditat/i;

/** What's remembered from one day to the next. */
interface Progress {
  // By habit: how many times are left, by the Monday of the week
  left: Map<string, Record<string, number>>;
  lastSport: Map<string, string>;
  doneOnce: Set<string>;
  // Who's next to be in touch with, and the last day there was someone
  people: string[];
  peopleAt: string;
  // Of the tasks that take turns
  turn: number;
}

/** A day being filled. */
interface OpenDay {
  day: string;
  index: number;
  frame: DraftDay;
  wake: number;
  end: number;
  // A day off, or on a break
  isRest: boolean;
  blocks: Omit<Block, 'id'>[];
  /** At the free moment closest to `at`; false when there's none. */
  put: (block: Wish) => boolean;
}

interface Wish {
  kind: Block['kind'];
  title: string;
  minutes: number;
  at: number;
  after: number;
  before: number;
}

/** Whole days around what's there already, never the same week of copies. */
export function draftDays(input: DraftInput): Block[] {
  const progress: Progress = {
    left: new Map(
      input.habits.map((habit) => [habit.name, { ...habit.timesLeft }]),
    ),
    lastSport: new Map(),
    doneOnce: new Set(),
    people: [...input.friends],
    peopleAt: '',
    turn: 0,
  };
  return input.days.flatMap((frame, index) => {
    const open = openDay(frame, index, input.windDown);
    // In this order: what comes first gets the best place
    addMorning(open, input);
    addEvening(open, input);
    addMoving(open, input, progress);
    addWork(open, input, progress);
    addTodos(open, input, progress);
    addAfternoon(open, input);
    addPeople(open, input, progress);
    addFreeTime(open, input);
    return open.blocks
      .toSorted((a, b) => a.startTime.localeCompare(b.startTime))
      .map((block, number) => ({ id: `${open.day}#${number + 1}`, ...block }));
  });
}

function openDay(frame: DraftDay, index: number, windDown: number): OpenDay {
  const { day } = frame;
  const blocks: OpenDay['blocks'] = [];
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

  const put = ({ kind, title, minutes, at, after, before }: Wish): boolean => {
    if (has(title) && kind !== 'work') return false;
    const from = closestFree(busy, {
      minutes,
      at,
      after: Math.max(after, start),
      before: Math.min(before, end),
    });
    if (from === null) return false;
    busy.push({ from, to: from + minutes });
    blocks.push({
      day,
      kind,
      title,
      startTime: fromMinutes(from),
      endTime: fromMinutes(from + minutes),
    });
    return true;
  };

  const isRest = frame.paused || isFree(day);
  return { day, index, frame, wake, end, isRest, blocks, put };
}

/** When there's room for it, as close to `at` as possible. */
function closestFree(
  busy: { from: number; to: number }[],
  { minutes, at, after, before }: Omit<Wish, 'kind' | 'title'>,
): number | null {
  const isOpen = (from: number) =>
    busy.every(
      (other) =>
        from >= other.to + (other.to - other.from > SHORT ? GAP : 0) ||
        from + minutes + (minutes > SHORT ? GAP : 0) <= other.from,
    );
  let best: number | null = null;
  const first = Math.ceil(after / STEP) * STEP;
  for (let from = first; from + minutes <= before; from += STEP) {
    if (best !== null && Math.abs(from - at) >= Math.abs(best - at)) continue;
    if (isOpen(from)) best = from;
  }
  return best;
}

/** The habits of that part of the day that take a moment. */
const smallHabits = ({ day, frame }: OpenDay, input: DraftInput) =>
  frame.paused
    ? []
    : input.habits.filter(
        (habit) => !habit.sport && !habit.timesLeft && habit.days.includes(day),
      );

function addMorning(open: OpenDay, input: DraftInput) {
  const { wake, put } = open;
  if (input.breakfast) {
    put({
      kind: 'care',
      title: 'Breakfast',
      minutes: 20,
      at: wake + 40,
      after: wake,
      before: clock('10:30'),
    });
  }
  for (const { name, when } of smallHabits(open, input)) {
    if (when !== 'morning') continue;
    put({
      kind: 'habit',
      title: name,
      minutes: SHORT,
      at: wake + 45,
      after: wake,
      before: NOON,
    });
  }
}

function addAfternoon(open: OpenDay, input: DraftInput) {
  for (const { name, when } of smallHabits(open, input)) {
    if (when !== 'afternoon') continue;
    open.put({
      kind: 'habit',
      title: name,
      minutes: SHORT,
      at: clock('13:15'),
      after: NOON,
      before: clock('18:30'),
    });
  }
}

/** The evening ends with what belongs there. */
function addEvening(open: OpenDay, input: DraftInput) {
  const { end, put } = open;
  for (const { name, when } of smallHabits(open, input)) {
    if (when !== 'evening') continue;
    put({
      kind: 'habit',
      title: name,
      minutes: SHORT,
      at: LAST_OF_DAY.test(name) ? end - 2 * SHORT : clock('19:15'),
      after: clock('17:30'),
      before: end,
    });
  }
}

/** To move: a sport habit when it's its turn, else outside for a bit. */
function addMoving(open: OpenDay, input: DraftInput, progress: Progress) {
  const { day, index, frame, wake, end, isRest, put } = open;
  const isSporty = frame.titles.some((title) => SPORTY.test(title));
  const sport = frame.paused
    ? undefined
    : input.habits.find((habit) => isItsTurn(habit, day, progress));
  // A number of times a week, but not to move
  const isExtra = sport && !sport.sport;
  if (sport && (isExtra || !isSporty)) {
    const isPlaced = put({
      kind: 'habit',
      title: sport.name,
      minutes: sport.minutes ?? sportMinutes(sport.name),
      at: clock(SPORT_AT[sport.when]),
      after: wake + 60,
      before: end - 60,
    });
    if (isPlaced) {
      progress.lastSport.set(sport.name, day);
      const weeks = progress.left.get(sport.name);
      const week = weekStart(day);
      if (weeks?.[week]) weeks[week]--;
    }
  }
  if (!isSporty && (!sport || isExtra)) {
    put({
      kind: 'move',
      title: OUTSIDE[index % OUTSIDE.length],
      minutes: isRest ? 2 * WALK : WALK,
      at: isRest ? clock('14:30') : clock('16:15'),
      after: clock('10:00'),
      before: clock('19:00'),
    });
  }
}

function isItsTurn(
  habit: DraftHabit,
  day: string,
  { left, lastSport }: Progress,
): boolean {
  if (!habit.timesLeft) return habit.sport && habit.days.includes(day);
  const times = left.get(habit.name)?.[weekStart(day)] ?? 0;
  const last = lastSport.get(habit.name);
  // Spread out, but in time to still make it this week
  const daysLeft = 8 - weekday(day);
  return (
    times > 0 &&
    (times >= daysLeft ||
      !last ||
      daysBetween(last, day) >= Math.floor(7 / (times + 1)) + 1)
  );
}

const openTasks = (day: string, { tasks }: DraftInput, progress: Progress) =>
  tasks.filter(
    (task) => !(task.by && task.by < day) && !progress.doneOnce.has(task.title),
  );

/** Work: what's due soon first, taking turns with what else matters. */
function addWork(open: OpenDay, input: DraftInput, progress: Progress) {
  const { day, wake, put } = open;
  const isUrgent = ({ by }: DraftTask) =>
    by !== null && daysBetween(day, by) <= URGENT_DAYS;
  const larger = openTasks(day, input, progress).filter(({ once }) => !once);
  const queue = [
    ...larger.filter(isUrgent).toSorted((a, b) => a.by!.localeCompare(b.by!)),
    ...larger.filter((task) => !isUrgent(task)),
  ];
  if (!queue.length) return;
  const sizes = WORK[input.state];
  const later = Math.max(0, wake - clock('07:00'));
  // The most urgent opens the day; the others take turns after it
  const others = queue.slice(1);
  const taskOf = (block: number) => {
    if (block % 2 && others.length) {
      return others[progress.turn++ % others.length];
    }
    return block === 0 || isUrgent(queue[0])
      ? queue[0]
      : queue[progress.turn % queue.length];
  };
  for (let block = 0; block < workBlocks(open, queue, sizes); block++) {
    put({
      kind: 'work',
      title: taskOf(block).title,
      minutes: sizes[block],
      at: clock(WORK_AT[block]) + later,
      after: wake + 60,
      before: clock('18:00'),
    });
  }
}

function workBlocks(
  { day, frame, isRest }: OpenDay,
  queue: DraftTask[],
  sizes: number[],
): number {
  if (frame.paused) return 0;
  // On a day off only what can't wait
  if (isRest) {
    return Number(queue.some(({ by }) => by && daysBetween(day, by) <= 2));
  }
  if (weekday(day) === 6 || (frame.away ?? 0) >= WORKDAY) return 1;
  // The same thing three times a day is no plan
  return Math.min(sizes.length, queue.length > 1 ? 3 : 2);
}

/** Loose ends, one or two a day. */
function addTodos(open: OpenDay, input: DraftInput, progress: Progress) {
  const { day, wake, isRest, put } = open;
  if (isRest) return;
  const loose = openTasks(day, input, progress)
    .filter(({ once }) => once)
    .toSorted((a, b) => (a.by ?? '9').localeCompare(b.by ?? '9'));
  for (const { title } of loose.slice(
    0,
    input.state === 'struggling' ? 1 : 2,
  )) {
    const isPlaced = put({
      kind: 'todo',
      title,
      minutes: 30,
      at: clock('15:45'),
      after: wake + 60,
      before: clock('20:00'),
    });
    if (isPlaced) progress.doneOnce.add(title);
  }
}

/** When the evening is hardest, or else a usual time to unwind. */
const eveningAt = ({ end }: OpenDay, { hardMoment }: DraftInput) =>
  hardMoment
    ? Math.min(toMinutes(hardMoment) - 30, end - EVENING)
    : clock('20:00');

/** Someone to be in touch with, every other day at most. */
function addPeople(open: OpenDay, input: DraftInput, progress: Progress) {
  const { day, end, put } = open;
  const { people, peopleAt } = progress;
  if (peopleAt && daysBetween(peopleAt, day) < 2) return;
  const who = people.shift();
  if (who === undefined) return;
  people.push(who);
  const isPlaced = put({
    kind: 'people',
    title: `Call or text ${who}`,
    minutes: 20,
    at: Math.max(clock('19:30'), eveningAt(open, input) - 20),
    after: clock('17:00'),
    before: end,
  });
  if (isPlaced) progress.peopleAt = day;
}

/** Something nice in the evening, and a longer one on a day off. */
function addFreeTime(open: OpenDay, input: DraftInput) {
  const { day, index, frame, end, isRest, put } = open;
  const { unwind } = input;
  if (isRest || weekday(day) === 6) {
    put({
      kind: 'free',
      title: 'Free time',
      minutes: 90,
      at: clock('15:45'),
      after: clock('13:00'),
      before: clock('18:30'),
    });
  }
  // Another one every day, also when only one day is planned
  const calm = unwind.length
    ? unwind[daysBetween('2024-01-01', day) % unwind.length]
    : { name: EVENINGS[index % EVENINGS.length], minutes: EVENING };
  put({
    kind: 'free',
    title: calm.name,
    minutes: Math.min(calm.minutes, LONGEST_EVENING),
    at: eveningAt(open, input),
    after: clock('18:30'),
    before: end,
  });
  if (weekday(day) === 7 && !frame.paused) {
    put({
      kind: 'care',
      title: 'Look ahead at the week',
      minutes: 20,
      at: clock('18:00'),
      after: NOON,
      before: end,
    });
  }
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
