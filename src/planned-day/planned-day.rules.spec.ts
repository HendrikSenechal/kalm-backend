import {
  type Around,
  busySpans,
  dayLimits,
  dayNow,
  describe as tell,
  isChanged,
  missedSpans,
  movableItems,
  pinnedNow,
  placeForTodo,
  seenAfter,
  seenNow,
  todosToOffer,
} from './planned-day.rules';

const DAY = '2027-03-10';
const EMPTY = { pinned: [], offered: [], seen: null };

const item = (id: number, title: string, startTime: string | null, x = {}) => ({
  id,
  title,
  day: DAY,
  startTime,
  endTime: startTime && `${startTime.slice(0, 2)}:45`,
  done: false,
  about: { topic: 'goal', isWork: true, friendIds: [] },
  ...x,
});

const around = (x = {}) =>
  ({
    items: [item(1, 'Study', '10:00'), item(2, 'Read', '14:00')],
    events: [],
    failedCalendars: [],
    routineDays: [],
    anchorDays: [],
    todos: [],
    goals: [],
    areas: [],
    logs: [],
    routines: [
      {
        id: 7,
        timeOfDay: 'morning',
        startTime: '08:00',
        steps: [{ minutes: 20 }],
      },
      { id: 8, timeOfDay: 'evening', startTime: '21:00', steps: [] },
    ],
    settings: {
      pauses: [],
      rhythm: { anchors: [{ name: 'Lunch', time: '12:30' }] },
    },
    ...x,
  }) as unknown as Around;

const EARLY = '2027-03-09 12:00';
// As it is right after planning it
const left = (x = {}) => ({
  ...EMPTY,
  seen: seenNow(dayNow(DAY, EMPTY, around(x), EARLY)),
});

it('sees no change in a day that is as it was left', () => {
  const state = left();
  const now = dayNow(DAY, state, around(), EARLY);
  expect(isChanged(now, state.seen, [])).toBe(false);
  expect(pinnedNow(now)).toEqual([]);
});

it('pins what was moved by hand, and what is new', () => {
  const state = left();
  const items = [item(1, 'Study', '11:00'), item(3, 'Swim', '16:00')];
  const now = dayNow(DAY, state, around({ items }), EARLY);
  expect(isChanged(now, state.seen, [])).toBe(true);
  expect(pinnedNow(now)).toEqual([1, 3]);
});

it('notices another time for a meal, and an appointment', () => {
  const state = left();
  const anchorDays = [{ name: 'Lunch', day: DAY, startTime: '13:00' }];
  const events = [{ day: DAY, startTime: '09:00', endTime: '11:00' }];
  for (const x of [{ anchorDays }, { events }]) {
    const now = dayNow(DAY, state, around(x), EARLY);
    expect(isChanged(now, state.seen, [])).toBe(true);
  }
});

it('keeps what it knew of a calendar that does not answer', () => {
  const events = [{ day: DAY, startTime: '09:00', endTime: '11:00' }];
  const state = left({ events });
  const now = dayNow(DAY, state, around({ failedCalendars: ['Work'] }), EARLY);
  expect(isChanged(now, state.seen, [])).toBe(false);
});

it('leaves what is done, over, pinned or with someone where it is', () => {
  const items = [
    item(1, 'Study', '10:00'),
    item(2, 'Read', '14:00'),
    item(3, 'Walk', '15:00', { done: true }),
    item(4, 'Dentist', '16:00'),
    item(5, 'Draw', '17:00'),
  ];
  const state = left({ items });
  const now = dayNow(DAY, state, around({ items }), `${DAY} 12:00`);
  expect(movableItems(now, [5], []).map(({ id }) => id)).toEqual([2]);
});

it('moves what a late routine ran over', () => {
  const state = left();
  const logs = [{ day: DAY, routineId: 7, completedAt: '10:30' }];
  const now = dayNow(DAY, state, around({ logs }), `${DAY} 10:30`);
  const missed = missedSpans(now);
  expect(missed).toEqual([{ from: '08:00', to: '10:30' }]);
  expect(movableItems(now, [1], missed).map(({ id }) => id)).toEqual([1, 2]);
});

it('goes around routines, meals and appointments', () => {
  const events = [{ day: DAY, startTime: '16:00', endTime: null }];
  const now = dayNow(DAY, left(), around({ events }), EARLY);
  const busy = busySpans(now, now.items, now.times);
  // The routines, lunch, and the appointment of an hour
  expect(busy).toContainEqual({ from: 480, to: 500 });
  expect(busy).toContainEqual({ from: 1260, to: 1290 });
  expect(busy).toContainEqual({ from: 750, to: 780 });
  expect(busy.some(({ from, to }) => from <= 960 && to >= 1020)).toBe(true);
  expect(busy).toHaveLength(4);
});

it('fills a day from waking until the evening routine', () => {
  const sleep = { day: DAY, wake: '07:30', bed: '23:00', from: null } as never;
  const later = dayNow(DAY, left(), around(), EARLY);
  expect(dayLimits(later, sleep, later.times)).toEqual({ from: 450, to: 1260 });
  const today = dayNow(DAY, left(), around(), `${DAY} 11:00`);
  expect(dayLimits(today, sleep, [])).toEqual({ from: 660, to: 1380 });
});

it('offers at most two to-dos that are due and not planned yet', () => {
  const todo = (id: number, title: string, x = {}) => ({
    id,
    title,
    day: DAY,
    time: null,
    done: false,
    ...x,
  });
  const todos = [
    todo(1, 'Study'),
    todo(2, 'Pay rent'),
    todo(3, 'Post letter', { done: true }),
    todo(4, 'Buy bread'),
    todo(5, 'Call bank'),
  ];
  const ids = (state = left(), x = {}) =>
    todosToOffer(dayNow(DAY, state, around({ todos, ...x }), EARLY)).map(
      ({ id }) => id,
    );
  expect(ids()).toEqual([2, 4]);
  expect(ids({ ...left(), offered: [2] as never[] })).toEqual([4]);
});

it('gives a to-do its own time, or none when the day is full', () => {
  const within = { from: 480, to: 1320 };
  const todo = { day: DAY, time: '15:30' };
  expect(placeForTodo(todo, DAY, [], within)).toEqual({
    startTime: '15:30',
    endTime: '16:00',
  });
  expect(placeForTodo(todo, DAY, [within], within)).toBeNull();
});

it('remembers where something belongs when it had to move', () => {
  const now = dayNow(DAY, left(), around(), EARLY);
  const slot = { startTime: '15:00', endTime: '15:45' };
  const { items } = seenAfter(now, now.times, new Map([[2, slot]]), [], []);
  expect(items[1]).toEqual({
    id: 2,
    ...slot,
    want: { startTime: '14:00', endTime: '14:45' },
  });
});

it('tells what moved', () =>
  expect(
    tell({
      at: '',
      items: [
        {
          id: 1,
          title: 'Study',
          was: { startTime: '10:00', endTime: null },
          now: { startTime: '15:00', endTime: null },
        },
        {
          id: 2,
          title: 'Read',
          was: { startTime: '14:00', endTime: null },
          now: { startTime: null, endTime: null },
        },
      ],
      added: [{ id: 3, title: 'Pay rent', startTime: '16:00' }],
      routines: [],
    }),
  ).toBe('Study at 15:00, no room for Read, Pay rent at 16:00'));
