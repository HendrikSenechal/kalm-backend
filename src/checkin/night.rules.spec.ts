import { lateBy, lateNights } from './night.rules';

const night = (bedtime: string | null, goal: string | null = '23:00') => ({
  bedtime,
  goal,
});

describe('lateBy', () => {
  it.each([
    ['23:40', '23:00', 40],
    ['02:30', '23:00', 210],
    ['00:20', '00:00', 20],
    ['23:30', '00:00', -30],
    ['22:15', '23:00', -45],
  ])('%s for %s: %i', (bedtime, goal, minutes) =>
    expect(lateBy(bedtime, goal)).toBe(minutes),
  );
});

describe('lateNights', () => {
  it('counts back to the last night on time', () =>
    expect(
      lateNights([
        night('02:00'),
        night('23:10'),
        night('01:00'),
        night('03:06'),
      ]),
    ).toEqual({ inARow: 2, last: '03:06' }));

  it('skips nights it knows nothing about', () =>
    expect(
      lateNights([
        night('01:00'),
        night(null),
        night('02:00'),
        night('05:00', null),
      ]),
    ).toEqual({ inARow: 2, last: '02:00' }));

  it('starts over after one on time', () =>
    expect(lateNights([night('02:00'), night('23:30')])).toEqual({
      inARow: 0,
      last: null,
    }));
});
