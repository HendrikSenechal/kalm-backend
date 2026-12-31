import { addDays, dayRange } from '../common/dates';
import { howItGoes, type Lately } from './how-it-goes';

const TODAY = '2026-12-27';
const month = dayRange(addDays(TODAY, -27), TODAY);
const lately = (
  before: number | null,
  now: number | null,
  rest: Partial<Lately> = {},
): Lately => ({
  days: month.map((day) => ({
    day,
    mood: day >= addDays(TODAY, -6) ? now : before,
    sleepHours: null,
  })),
  scores: [],
  helpAsked: [],
  urges: [],
  ...rest,
});

describe('howItGoes', () => {
  it('knows nothing without data', () =>
    expect(howItGoes(lately(null, null), TODAY)).toEqual({
      state: 'unknown',
      signs: [],
    }));

  it('is steady when a week is like the others', () =>
    expect(
      howItGoes(lately(3.5, 3.4, { scores: [70, 72, 68] }), TODAY).state,
    ).toBe('steady'));

  it('sees a single thing slip', () =>
    expect(
      howItGoes(lately(3.5, 3.5, { scores: [70, 72, 40] }), TODAY),
    ).toEqual({
      state: 'wobbly',
      signs: ['habits, sleep and routines kept for 40%, 71% before'],
    }));

  it('sees a hard week in several things at once', () => {
    const asked = [0, 1, 2, 4].map((ago) => addDays(TODAY, -ago));
    const { state, signs } = howItGoes(
      lately(3.5, 2.5, { helpAsked: asked }),
      TODAY,
    );
    expect(state).toBe('struggling');
    expect(signs).toEqual([
      'mood 2.5 of 5 this week, 3.5 before',
      'asked for help 4 times this week, 0 a week before',
    ]);
  });

  it('takes a very low mood seriously by itself', () =>
    expect(howItGoes(lately(null, 2), TODAY).state).toBe('struggling'));

  it('does not mind asking for help as often as always', () =>
    expect(howItGoes(lately(3.5, 3.5, { helpAsked: month }), TODAY).state).toBe(
      'steady',
    ));

  it('notices going quiet', () =>
    expect(howItGoes(lately(3.5, null), TODAY).state).toBe('wobbly'));
});
