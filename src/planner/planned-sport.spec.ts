import { plannedAs, sportAround } from './planned-sport';

const item = (title: string, startTime: string | null, done = false) => ({
  title,
  startTime,
  done,
});
const run = { type: 'running', time: '07:30' };

describe('plannedAs', () => {
  it('finds it at whatever time', () =>
    expect(
      plannedAs([item('Study', '07:30'), item('Go for a run', '18:00')], run, 1)
        ?.title,
    ).toBe('Go for a run'));

  it('takes the nearest of two', () =>
    expect(
      plannedAs([item('Run', '18:00'), item('Lopen', '08:00')], run, 1)?.title,
    ).toBe('Lopen'));

  it('ticks off one for each workout', () => {
    const items = [item('Run', '08:00', true), item('Run', '18:00')];
    expect(plannedAs(items, run, 1)).toBeUndefined();
    expect(plannedAs(items, run, 2)?.startTime).toBe('18:00');
  });

  it.each(['Buy running shoes', 'Cycling', 'Run errands', 'Call mom'])(
    'leaves "%s"',
    (title) => expect(plannedAs([item(title, null)], run, 1)).toBeUndefined(),
  );
});

describe('sportAround', () => {
  const sports = ['running', 'football', 'Padel'];

  it('knows a stopwatch from the plan', () => {
    const items = [item('Dinner', '18:30'), item('Football training', '19:00')];
    expect(sportAround(items, '18:33', sports)).toBe('football');
    expect(
      sportAround([item('Padel with Tom', '18:00')], '18:33', sports),
    ).toBe('Padel');
  });

  it('does not guess', () => {
    expect(
      sportAround([item('Football training', '10:00')], '18:33', sports),
    ).toBeUndefined();
    expect(
      sportAround([item('Football training', null)], '18:33', sports),
    ).toBeUndefined();
  });
});
