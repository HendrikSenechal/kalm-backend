import {
  isDue,
  missedInARow,
  weekProgress,
  type HabitPlan,
} from './habit.rules';

// 2026-12-21 is a Monday
const habit = (change: Partial<HabitPlan> = {}): HabitPlan => ({
  frequency: 'daily',
  weekdays: [],
  every: 1,
  startDay: '2026-11-01',
  target: 1,
  ...change,
});

describe('isDue', () => {
  it('starts on its first day', () => {
    expect(isDue(habit(), '2026-10-31', {})).toBe(false);
    expect(isDue(habit(), '2026-11-01', {})).toBe(true);
  });

  it('follows the weekdays, Sunday included', () => {
    const plan = habit({ frequency: 'weekdays', weekdays: [1, 7] });
    expect(isDue(plan, '2026-12-21', {})).toBe(true);
    expect(isDue(plan, '2026-12-22', {})).toBe(false);
    expect(isDue(plan, '2026-12-27', {})).toBe(true);
  });

  it('counts every so many days from the start, over the clock change', () => {
    const plan = habit({
      frequency: 'interval',
      every: 3,
      startDay: '2026-10-23',
    });
    expect(isDue(plan, '2026-10-26', {})).toBe(true);
    expect(isDue(plan, '2026-10-27', {})).toBe(false);
  });

  it('leaves a weekly habit off the list once the week has enough', () => {
    const plan = habit({ frequency: 'weekly', every: 2 });
    const counts = { '2026-12-21': 1, '2026-12-23': 1 };
    expect(isDue(plan, '2026-12-22', { '2026-12-21': 1 })).toBe(true);
    expect(isDue(plan, '2026-12-24', counts)).toBe(false);
    expect(isDue(plan, '2026-12-23', counts)).toBe(true);
    expect(isDue(plan, '2026-12-28', counts)).toBe(true);
  });
});

describe('weekProgress', () => {
  it('leaves paused days out instead of counting them as missed', () => {
    const counts = { '2026-12-21': 1, '2026-12-22': 1 };
    const pauses = [{ from: '2026-12-23', to: '2026-12-25' }];
    expect(
      weekProgress(habit(), counts, pauses, '2026-12-21', '2026-12-26'),
    ).toEqual({ done: 2, goal: 4, soFar: 3 });
  });

  it('only counts a day with the whole target as done', () => {
    const plan = habit({ target: 8 });
    const counts = { '2026-12-21': 7, '2026-12-22': 8 };
    expect(
      weekProgress(plan, counts, [], '2026-12-21', '2026-12-22').done,
    ).toBe(1);
  });

  it('is only behind on a weekly habit when the days run out', () => {
    const plan = habit({ frequency: 'weekly', every: 3 });
    expect(weekProgress(plan, {}, [], '2026-12-21', '2026-12-23').soFar).toBe(
      0,
    );
    expect(weekProgress(plan, {}, [], '2026-12-21', '2026-12-26').soFar).toBe(
      2,
    );
  });
});

describe('missedInARow', () => {
  it('counts back to the last time it was done, over paused days', () => {
    const pauses = [{ from: '2026-12-24', to: '2026-12-25' }];
    expect(
      missedInARow(habit(), { '2026-12-22': 1 }, pauses, '2026-12-26'),
    ).toBe(2);
  });

  it('does not count the days it was not due', () => {
    const plan = habit({ frequency: 'weekdays', weekdays: [1] });
    expect(missedInARow(plan, { '2026-12-07': 1 }, [], '2026-12-26')).toBe(2);
  });

  it('counts weeks for a number of times a week', () => {
    const plan = habit({ frequency: 'weekly', every: 2 });
    const counts = { '2026-12-01': 1, '2026-12-02': 1, '2026-12-08': 1 };
    expect(missedInARow(plan, counts, [], '2026-12-20')).toBe(2);
  });

  it('is nothing for a new habit', () => {
    expect(
      missedInARow(habit({ startDay: '2026-12-26' }), {}, [], '2026-12-25'),
    ).toBe(0);
  });
});
