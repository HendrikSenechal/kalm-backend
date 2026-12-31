import { addDays } from '../common/dates';
import {
  aroundShift,
  type Fixed,
  shiftRoutines,
  type ShiftDay,
} from './shift-routines';

const DAY = '2027-02-02';
const MORNING = 1;
const EVENING = 2;

const day = (offset: number, over: Partial<ShiftDay> = {}): ShiftDay => ({
  day: addDays(DAY, offset),
  wake: '07:00',
  bed: '23:00',
  routines: [
    { id: MORNING, timeOfDay: 'morning', usual: '07:15', minutes: 30 },
    { id: EVENING, timeOfDay: 'evening', usual: '22:15', minutes: 30 },
  ],
  fixed: [],
  ...over,
});
const work = (startTime: string, endTime: string): Fixed => ({
  startTime,
  endTime,
  away: true,
});

/** Yesterday, today and tomorrow, with what's on them. */
function times(fixed: Record<number, Fixed[]>, over: Partial<ShiftDay> = {}) {
  const [before, today, after] = shiftRoutines(
    [-1, 0, 1].map((offset) =>
      day(offset, { ...over, fixed: fixed[offset] ?? [] }),
    ),
  );
  return {
    before,
    today,
    after,
    morning: today.times.get(MORNING),
    evening: today.times.get(EVENING),
  };
}

describe('aroundShift', () => {
  it('leaves time to get ready and go home', () => {
    expect(aroundShift('06:00', '14:00')).toEqual({
      from: '05:00',
      to: '14:45',
    });
    expect(aroundShift('00:00', '06:00')).toEqual({
      from: '00:00',
      to: '06:45',
    });
    expect(aroundShift('22:00', '06:00')).toEqual({
      from: '21:00',
      to: '23:59',
    });
  });
});

describe('shiftRoutines', () => {
  it('leaves an ordinary day alone', () => {
    const { today, morning, evening } = times({ 0: [work('09:00', '17:00')] });
    expect([morning, evening, today.wake, today.bed]).toEqual([
      '07:15',
      '22:15',
      '07:00',
      '23:00',
    ]);
  });

  it('comes before an early shift, with an earlier night before it', () => {
    const { before, today, morning, evening } = times({
      0: [work('06:00', '14:00')],
    });
    expect(morning).toBe('04:30');
    expect([today.wake, today.from]).toEqual(['04:15', '04:30']);
    expect(evening).toBe('22:15');
    expect(before.times.get(EVENING)).toBe('20:15');
    expect(before.bed).toBe('21:00');
  });

  it('waits until enough sleep after a night shift', () => {
    const { today, after, evening } = times({
      0: [work('22:00', '06:00')],
      1: [work('00:00', '06:00')],
    });
    expect(evening).toBe('20:30');
    expect(today.bed).toBe('23:00');
    expect(after.wake).toBe('14:30');
    expect(after.times.get(MORNING)).toBe('14:45');
    expect(after.times.get(EVENING)).toBe('22:15');
  });

  it('comes later after a late evening, but still before work', () => {
    const party = { startTime: '20:00', endTime: '01:00', away: false };
    expect(times({ [-1]: [party] }).morning).toBe('09:45');
    expect(times({ [-1]: [party], 0: [work('10:00', '18:00')] }).morning).toBe(
      '08:30',
    );
  });

  it('goes after a late shift, or before what takes the whole evening', () => {
    expect(times({ 0: [work('14:00', '22:00')] }).evening).toBe('22:45');
    expect(times({ 0: [work('20:00', '23:45')] }).evening).toBe('18:30');
  });

  it('moves to before dinner, not into it', () => {
    const dinner = { startTime: '18:30', endTime: null, away: false };
    const day = { meals: [dinner] };
    expect(times({ 0: [work('20:00', '23:45')] }, day).evening).toBe('18:00');
    expect(times({}, day).evening).toBe('22:15');
  });

  it("keeps what they chose, and doesn't invent a time", () => {
    const { today } = times(
      { 0: [work('06:00', '14:00')] },
      {
        routines: [
          {
            id: MORNING,
            timeOfDay: 'morning',
            usual: '07:15',
            minutes: 30,
            chosen: '05:00',
          },
          { id: 3, timeOfDay: 'afternoon', usual: '14:00', minutes: 10 },
          { id: 4, timeOfDay: 'evening', usual: null, minutes: 10 },
        ],
      },
    );
    expect([...today.times.values()]).toEqual(['05:00', '14:00', null]);
  });

  it('leaves days away for what they are', () => {
    const { today, morning } = times({
      0: [work('00:00', '23:59')],
    });
    expect(morning).toBe('07:15');
    expect(today.wake).toBe('07:00');
  });

  it('leaves a routine before a late weekend morning', () => {
    const { today, morning, evening } = times({}, { wake: '09:00' });
    expect([today.wake, morning, evening]).toEqual(['09:00', '07:15', '22:15']);
  });

  it('puts two in a row before work', () => {
    const { today } = times(
      { 0: [work('07:30', '15:00')] },
      {
        routines: [
          { id: 1, timeOfDay: 'morning', usual: '07:00', minutes: 15 },
          { id: 2, timeOfDay: 'morning', usual: '07:15', minutes: 30 },
        ],
      },
    );
    expect([...today.times.values()]).toEqual(['05:45', '06:00']);
  });
});
