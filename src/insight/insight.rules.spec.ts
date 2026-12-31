import {
  consistencyScore,
  findInsights,
  onTime,
  sleepConsistency,
  type DayFacts,
} from './insight.rules';

const day = (change: Partial<DayFacts>): DayFacts => ({
  day: '2026-12-01',
  mood: null,
  energy: null,
  sleepHours: null,
  workout: false,
  hangout: false,
  breakfast: null,
  routines: null,
  wakeOnTime: null,
  ...change,
});
const times = (n: number, change: Partial<DayFacts>) =>
  Array.from({ length: n }, () => day(change));

describe('findInsights', () => {
  it('tells a clear difference, with its numbers', () => {
    const found = findInsights([
      ...times(4, { mood: 4, sleepHours: 8 }),
      ...times(5, { mood: 2, sleepHours: 5 }),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      key: 'sleep',
      withIt: 4,
      withoutIt: 2,
      days: [4, 5],
    });
  });

  it('says nothing about a few days or a small difference', () => {
    expect(
      findInsights([
        ...times(3, { mood: 5, sleepHours: 8 }),
        ...times(9, { mood: 1, sleepHours: 5 }),
      ]),
    ).toEqual([]);
    expect(
      findInsights([
        ...times(6, { mood: 3, sleepHours: 8 }),
        ...times(6, { mood: 3, sleepHours: 5 }),
      ]),
    ).toEqual([]);
  });
});

describe('consistency', () => {
  it('compares times over midnight', () => {
    expect(onTime('00:10', '23:45')).toBe(true);
    expect(onTime('00:30', '23:45')).toBe(false);
    expect(onTime(null, '23:45')).toBeNull();
  });

  it('only counts what is known', () => {
    const target = { bed: '23:00', wake: '07:00' };
    expect(
      sleepConsistency([
        { bedtime: '23:10', wakeTime: '09:00', target },
        { bedtime: null, wakeTime: '07:15', target },
      ]),
    ).toBeCloseTo(2 / 3);
    expect(sleepConsistency([])).toBeNull();
    expect(consistencyScore([0.5, null, 1])).toBe(75);
    expect(consistencyScore([null])).toBeNull();
  });
});
