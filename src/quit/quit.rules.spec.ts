import { isMilestone, quitStats, type QuitEvent } from './quit.rules';

const event = (
  day: string,
  kind: QuitEvent['kind'] = 'slip',
  time = '22:00',
  triggers: string[] = [],
): QuitEvent => ({ kind, day, time, triggers });

describe('quitStats', () => {
  it('counts from the start without slips', () => {
    const stats = quitStats('2026-12-01', [], '2026-12-08');
    expect(stats.daysFree).toBe(7);
    expect(stats.longest).toBe(7);
    expect(stats.recent).toEqual({ free: 8, days: 8 });
    expect(stats.hardest).toBeNull();
  });

  it('starts at zero, also when the start is still to come', () => {
    expect(quitStats('2026-12-08', [], '2026-12-08').daysFree).toBe(0);
    const early = quitStats('2026-12-10', [], '2026-12-08');
    expect(early.daysFree).toBe(0);
    expect(early.recent).toEqual({ free: 0, days: 0 });
  });

  it('keeps what came before a slip', () => {
    const stats = quitStats(
      '2026-11-01',
      [event('2026-11-21'), event('2026-11-21'), event('2026-11-26')],
      '2026-11-28',
    );
    expect(stats.daysFree).toBe(2);
    expect(stats.longest).toBe(20);
    expect(stats.slips).toBe(2);
    expect(stats.recent).toEqual({ free: 26, days: 28 });
  });

  it('only looks at the last 30 days for the recent ones', () => {
    const stats = quitStats('2026-01-01', [event('2026-02-01')], '2026-12-08');
    expect(stats.recent).toEqual({ free: 30, days: 30 });
  });

  it('does not end the run for an urge', () => {
    const stats = quitStats(
      '2026-12-01',
      [event('2026-12-05', 'urge')],
      '2026-12-08',
    );
    expect(stats.daysFree).toBe(7);
    expect(stats.urges).toBe(1);
  });

  it('takes a free day only as an answer', () => {
    const day = '2026-12-08';
    expect(quitStats('2026-12-01', [event(day, 'urge')], day).answered).toBe(
      false,
    );
    const stats = quitStats('2026-12-01', [event(day, 'free')], day);
    expect(stats.answered).toBe(true);
    expect(stats.daysFree).toBe(7);
    expect(stats.hardest).toBeNull();
  });

  it('leaves out what was before the start', () => {
    const stats = quitStats('2026-12-01', [event('2026-11-20')], '2026-12-08');
    expect(stats.slips).toBe(0);
    expect(stats.daysFree).toBe(7);
  });

  it('finds the triggers and the hardest moment', () => {
    const stats = quitStats(
      '2026-12-01',
      [
        event('2026-12-02', 'urge', '23:00', ['bored', 'alone']),
        event('2026-12-03', 'urge', '22:00', ['bored']),
        event('2026-12-04', 'urge', '19:00', ['stress']),
        event('2026-12-05', 'urge', '09:00', []),
      ],
      '2026-12-08',
    );
    expect(stats.triggers[0]).toEqual({ name: 'bored', count: 2 });
    expect(stats.hardest).toBe('in the evening');
  });
});

describe('isMilestone', () => {
  it('knows the days worth a word', () => {
    expect([0, 1, 2, 7, 30, 365, 730].filter(isMilestone)).toEqual([
      1, 7, 30, 365, 730,
    ]);
  });
});
