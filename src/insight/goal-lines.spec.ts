import { goalLines, type Tracked } from './goal-lines';

const nothing: Tracked = {
  habits: [],
  routines: [],
  routineLogs: [],
  moods: [],
  nights: [],
  meals: [],
  water: [],
  workouts: [],
  friends: [],
  hangouts: [],
  quits: [],
};
const goals = {
  waterMl: 2000,
  sportMinutes: 30,
  rhythm: () => ({ bed: '23:00', wake: '07:00' }),
  isPaused: (day: string) => day === '2026-12-23',
};
const lines = (tracked: Partial<Tracked>) =>
  Object.fromEntries(
    goalLines(
      { ...nothing, ...tracked },
      goals,
      '2026-12-21',
      '2026-12-31',
      '2026-12-25',
    ).map(({ key, points }) => [
      key,
      points.map(({ day, value, goal }) => [day.slice(8), value, goal]),
    ]),
  );

describe('goalLines', () => {
  it('has no points without data', () =>
    expect(Object.values(lines({})).flat()).toEqual([]));

  it('adds up sport, with rest days at 0, but not paused or unfinished', () =>
    expect(
      lines({
        workouts: [
          { day: '2026-12-22', minutes: 20 },
          { day: '2026-12-22', minutes: 25 },
        ],
      }).sports,
    ).toEqual([
      ['22', 45, 30],
      ['24', 0, 30],
    ]));

  it('takes the mean mood, the hours slept and the main meals', () => {
    const day = '2026-12-22';
    const found = lines({
      moods: [
        { day, mood: 2 },
        { day, mood: 5 },
      ],
      nights: [{ day, bedtime: '00:30', wakeTime: '06:30' }],
      meals: [
        { day, kind: 'lunch' },
        { day, kind: 'snack' },
        { day, kind: 'lunch' },
      ],
    });
    expect(found.mood).toEqual([['22', 3.5, 5]]);
    expect(found.sleep).toEqual([['22', 6, 8]]);
    expect(found.meals).toEqual([['22', 1, 3]]);
  });

  it('counts habits that are due, and weekly ones only when done', () => {
    const habit = {
      weekdays: [],
      startDay: '2026-12-22',
      target: 1,
    };
    expect(
      lines({
        habits: [
          {
            ...habit,
            frequency: 'daily',
            every: 1,
            counts: { '2026-12-22': 1 },
          },
          {
            ...habit,
            frequency: 'weekly',
            every: 2,
            counts: { '2026-12-24': 1 },
          },
        ],
      }).habits,
    ).toEqual([
      ['22', 1, 1],
      ['24', 1, 2],
    ]);
  });

  it('counts part of a routine, from the first time', () =>
    expect(
      lines({
        routines: [{ id: 1, steps: [{ id: 'a' }, { id: 'b' }] }],
        routineLogs: [
          { routineId: 1, day: '2026-12-22', done: ['a'], completedAt: null },
        ],
      }).routines,
    ).toEqual([
      ['22', 0.5, 1],
      ['24', 0, 1],
    ]));

  it('drops slowly when a friend is not seen, and for a slip that day', () => {
    const found = lines({
      friends: [{ id: 1, everyDays: 2 }],
      hangouts: [{ day: '2026-12-21', friends: [{ id: 1 }] }],
      quits: [{ startDay: '2026-12-23', slips: ['2026-12-24'] }],
    });
    expect(found.friends.map(([, value]) => value)).toEqual([
      1, 1, 1, 0.67, 0.5,
    ]);
    expect(found.lettingGo.map(([, value]) => value)).toEqual([1, 0, 1]);
  });
});
