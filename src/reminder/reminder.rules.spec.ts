import { addDays, clockDistance } from '../common/dates';
import { DEFAULT_SETTINGS } from '../drizzle/default-settings';
import { type Settings } from '../drizzle/schema.types';
import { checkupTime, isTime, movedAlong, windDownNow } from './reminder.rules';

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  rhythm: {
    workday: { bed: '23:00', wake: '07:00' },
    weekend: { bed: '00:15', wake: '09:00' },
    windDown: 30,
    anchors: [],
  },
};

describe('movedAlong', () => {
  const routine = (startTime: string, usualTime: string | null) => ({
    startTime,
    usualTime,
    isMoved: startTime !== usualTime,
  });

  it('moves as much as the routine does', () => {
    expect(movedAlong('08:00', [routine('07:15', '07:15')])).toBe('08:00');
    expect(movedAlong('07:10', [routine('04:30', '07:15')])).toBe('04:25');
    expect(movedAlong('21:00', [routine('23:30', '20:00')])).toBe('23:59');
    expect(movedAlong('21:00', [routine('19:30', null)])).toBe('19:30');
    expect(movedAlong('08:00', [])).toBe('08:00');
  });
});

describe('windDownNow', () => {
  // 2026-12-21 is a Monday
  it('comes half an hour before a bedtime in the evening', () => {
    expect(windDownNow(settings, '2026-12-21', '22:29')).toBeNull();
    expect(windDownNow(settings, '2026-12-21', '22:30')).toEqual({
      wakeDay: '2026-12-22',
      bed: '23:00',
    });
    expect(windDownNow(settings, '2026-12-21', '23:00')).toBeNull();
  });

  it('is about the same night before and after midnight', () => {
    const night = { wakeDay: '2026-12-26', bed: '00:15' };
    expect(windDownNow(settings, '2026-12-25', '23:50')).toEqual(night);
    expect(windDownNow(settings, '2026-12-26', '00:10')).toEqual(night);
  });
});

describe('isTime', () => {
  it('still counts a little later, not hours later', () => {
    expect(isTime('08:00', '08:00')).toBe(true);
    expect(isTime('08:00', '08:29')).toBe(true);
    expect(isTime('08:00', '08:30')).toBe(false);
    expect(isTime('08:00', '07:59')).toBe(false);
    expect(isTime(null, '08:00')).toBe(false);
  });
});

describe('checkupTime', () => {
  const others = ['08:00', '12:30', '20:30', null];
  const times = Array.from({ length: 200 }, (_, n) =>
    checkupTime(`1-${addDays('2026-01-01', n)}`, others),
  );

  it('stays the same all day, and differs from day to day', () => {
    expect(checkupTime('1-2026-01-01', others)).toBe(times[0]);
    expect(new Set(times).size).toBeGreaterThan(100);
  });

  it('comes in the daytime, an hour from the others', () => {
    for (const time of times) {
      expect(time! >= '10:00' && time! < '20:00').toBe(true);
      expect(clockDistance(time!, '12:30')).toBeGreaterThanOrEqual(60);
      expect(clockDistance(time!, '20:30')).toBeGreaterThanOrEqual(60);
    }
  });
});
