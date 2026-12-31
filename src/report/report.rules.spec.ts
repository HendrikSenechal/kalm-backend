import {
  compare,
  isEnough,
  knowsNumbers,
  planOf,
  weekToWrite,
} from './report.rules';

// 28 December 2026 is a Monday
describe('weekToWrite', () => {
  it('starts on Monday morning', () => {
    expect(weekToWrite('2026-12-27 18:00', null)).toBeNull();
    expect(weekToWrite('2026-12-28 08:59', null)).toBeNull();
    expect(weekToWrite('2026-12-28 09:00', null)).toBe('2026-12-21');
  });
  it('catches up until Wednesday', () => {
    expect(weekToWrite('2026-12-30 23:00', null)).toBe('2026-12-21');
    expect(weekToWrite('2026-12-31 08:00', null)).toBeNull();
  });
  it('writes one made during the week again, and one made after it not', () => {
    expect(weekToWrite('2026-12-28 10:00', '2026-12-27')).toBe('2026-12-21');
    expect(weekToWrite('2026-12-28 10:00', '2026-12-28')).toBeNull();
  });
});

it('makes a step fit the planner, or leaves it out', () => {
  const step = {
    planTitle: ' Call An ',
    weekday: 2,
    startTime: '20:30',
    minutes: 500,
  };
  expect(planOf(step)).toEqual({
    title: 'Call An',
    weekday: 2,
    startTime: '20:30',
    minutes: 120,
  });
  expect(planOf({ ...step, weekday: 0 })).toBeNull();
  expect(planOf({ ...step, startTime: '8pm' })).toBeNull();
  expect(planOf({ ...step, startTime: '23:30' })).toBeNull();
});

it('needs three days', () => {
  expect(isEnough(['a', 'a', 'b'])).toBe(false);
  expect(isEnough(['a', 'b', 'c'])).toBe(true);
});

describe('knowsNumbers', () => {
  const source = '{"mood":2.5,"bed":"02:10","percent":64}';
  it('lets through what it got, and small counts', () =>
    expect(
      knowsNumbers('Mood 2,5 and 64%, to bed at 2:10 on 4 nights', source),
    ).toBe(true));
  it('stops made-up ones', () => {
    expect(knowsNumbers('Mood 3.8', source)).toBe(false);
    expect(knowsNumbers('You slept 9 hours', source)).toBe(false);
  });
});

it('compares the week with the ones before', () => {
  const point = (day: string, value: number) => ({ day, value, goal: 5 });
  expect(
    compare(
      [
        {
          key: 'mood',
          points: [
            point('2026-12-14', 4),
            point('2026-12-15', 4),
            point('2026-12-16', 5),
            point('2026-12-21', 2),
            point('2026-12-22', 3),
          ],
        },
        { key: 'water', points: [point('2026-12-14', 1)] },
      ],
      '2026-12-21',
    ),
  ).toEqual({
    mood: {
      thisWeek: { average: 2.5, goal: 5, percentOfGoal: 50, days: 2 },
      weeksBefore: { average: 4.3, goal: 5, percentOfGoal: 87, days: 3 },
    },
  });
});
