import { toMinutes } from '../common/dates';
import {
  isAppointment,
  type Movable,
  missedBy,
  rankOf,
  rearrange,
} from './rearrange';

const span = (from: string, to: string) => ({
  from: toMinutes(from),
  to: toMinutes(to),
});
const DAY = span('07:00', '22:00');
const item = (
  id: number,
  from: string,
  to: string | null,
  rank = 20,
  now = { startTime: from as string | null, endTime: to },
): Movable => ({ id, rank, now, want: { startTime: from, endTime: to } });

describe('rearrange', () => {
  it('leaves everything alone that still fits', () => {
    expect(
      rearrange(
        [item(1, '09:00', '10:00'), item(2, '10:00', '11:00')],
        [span('12:00', '13:00')],
        DAY,
      ).size,
    ).toBe(0);
  });

  it('moves only what is in the way, as little as possible', () => {
    const moved = rearrange(
      [item(1, '09:00', '10:00'), item(2, '14:00', '15:00')],
      [span('14:30', '16:00')],
      DAY,
    );
    expect([...moved]).toEqual([[2, { startTime: '13:20', endTime: '14:20' }]]);
  });

  it('nothing before now', () => {
    const moved = rearrange([item(1, '09:00', '10:00')], [], {
      ...DAY,
      from: toMinutes('10:17'),
    });
    expect(moved.get(1)).toEqual({ startTime: '10:20', endTime: '11:20' });
  });

  it('what matters most gets the room, the rest a task without a time', () => {
    const moved = rearrange(
      [item(1, '09:00', '10:00', 50), item(2, '10:00', '11:00', 0)],
      [span('07:00', '09:00'), span('10:00', '22:00')],
      DAY,
    );
    expect(moved.get(2)).toEqual({ startTime: '09:00', endTime: '10:00' });
    expect(moved.get(1)).toEqual({ startTime: null, endTime: null });
  });

  it('shorter when there is no room for all of it', () => {
    const moved = rearrange(
      [item(1, '09:00', '11:00')],
      [span('07:00', '09:00'), span('10:15', '22:00')],
      DAY,
    );
    expect(moved.get(1)).toEqual({ startTime: '09:00', endTime: '10:00' });
  });

  it('goes back to where it belongs once there is room', () => {
    const now = { startTime: '13:20', endTime: '14:20' };
    expect(
      rearrange([item(1, '14:00', '15:00', 20, now)], [], DAY).get(1),
    ).toEqual({ startTime: '14:00', endTime: '15:00' });
    // And stays where it is now as long as there isn't
    expect(
      rearrange(
        [item(1, '14:00', '15:00', 20, now)],
        [span('14:30', '15:00')],
        DAY,
      ).size,
    ).toBe(0);
  });

  it('keeps one without an end without', () => {
    expect(
      rearrange([item(1, '14:00', null)], [span('14:00', '15:00')], DAY).get(1),
    ).toEqual({ startTime: '12:50', endTime: null });
  });
});

describe('what can move', () => {
  it('not what someone counts on', () => {
    expect(isAppointment('Football', true)).toBe(true);
    expect(isAppointment('Tandarts', false)).toBe(true);
    expect(isAppointment('Voetbaltraining', false)).toBe(true);
    expect(isAppointment('Career task: part 1', false)).toBe(false);
  });

  it('what is due and taking care of yourself come first, free time last', () => {
    const order = [
      rankOf('todo', false, { daysLeft: 1, area: 4 }),
      rankOf('sport', false, null),
      rankOf('goal', true, { daysLeft: 30, area: 1 }),
      rankOf('goal', false, { daysLeft: null, area: 3 }),
      rankOf('other', false, null),
      rankOf('free', false, null),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
});

describe('missedBy', () => {
  it('only when the routine was really late', () => {
    const routine = { from: '08:00', minutes: 30 };
    expect(missedBy(routine, '08:35')).toBeNull();
    expect(missedBy(routine, '10:15')).toEqual({ from: '08:00', to: '10:15' });
    // Ticked off in the evening
    expect(missedBy(routine, '21:00')).toBeNull();
  });
});
