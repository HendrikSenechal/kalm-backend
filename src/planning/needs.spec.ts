import { type Known, needsOf } from './needs';

const nothing: Known = {
  urges: [],
  friends: [],
  nights: [],
  breakfasts: [],
  habits: [],
  routines: [],
  due: [],
  matters: [],
  helped: [],
  hard: false,
};

describe('needsOf', () => {
  it('asks nothing when nothing is up', () =>
    expect(needsOf(nothing)).toEqual([]));

  it('finds the hour of the urges, also past midnight', () => {
    const at = (time: string) => ({ about: 'X', time, triggers: ['alone'] });
    expect(
      needsOf({
        ...nothing,
        urges: [at('21:15'), at('21:40'), at('22:00')],
      })[0],
    ).toMatch(/around 21:40, with: alone\..*starts around 21:00/);
    expect(
      needsOf({
        ...nothing,
        urges: [at('23:50'), at('00:10'), at('00:20')],
      })[0],
    ).toMatch(/around 00:10, with: alone\..*starts around 23:30/);
  });

  it('sees late nights, also past midnight', () => {
    const night = (bedtime: string) => ({ bedtime, target: '23:00' });
    expect(
      needsOf({
        ...nothing,
        nights: [night('02:10'), night('23:10'), night('01:00')],
      })[0],
    ).toMatch(/around 01:00, while they aim for 23:00/);
    expect(
      needsOf({ ...nothing, nights: [night('23:10'), night('22:40')] }),
    ).toEqual([]);
  });

  it('names who to be in touch with', () =>
    expect(
      needsOf({
        ...nothing,
        friends: [
          { name: 'An', daysAgo: 20, overdue: 6 },
          { name: 'Bo', daysAgo: 2, overdue: null },
        ],
      })[0],
    ).toContain('An (20 days).'));
});
