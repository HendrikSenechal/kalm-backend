import {
  describeDay,
  minutesAway,
  sortOut,
  untilMidnight,
  type Wanted,
} from './plan-days';

const NOW = '2026-12-28 10:00';
const at = (
  startTime: string | null,
  endTime: string | null,
  title: string,
  day = '2026-12-28',
): Wanted => ({ day, startTime, endTime, title });

describe('sortOut', () => {
  it('keeps clear of what is there and of itself', () => {
    const { fits, skipped } = sortOut(
      [
        at('13:00', '14:00', 'Walk'),
        at('14:00', '15:00', 'Thesis'),
        at('14:30', '15:30', 'Groceries'),
        at('18:00', null, 'Cook'),
        at(null, null, 'Laundry'),
      ],
      [{ day: '2026-12-28', from: '18:30', to: '19:00', what: 'Dentist' }],
      [],
      NOW,
    );
    expect(fits.map(({ title }) => title)).toEqual([
      'Walk',
      'Thesis',
      'Laundry',
    ]);
    expect(skipped).toEqual([
      'Groceries (2026-12-28 14:30): overlaps with Thesis, 14:00 to 15:00',
      'Cook (2026-12-28 18:00): overlaps with Dentist, 18:30 to 19:00',
    ]);
  });

  it('refuses the past, bad times and the same thing twice', () => {
    const { fits, skipped } = sortOut(
      [
        at(null, null, 'Yesterday', '2026-12-27'),
        at('09:00', '09:30', 'This morning'),
        at('9u', null, 'Bad'),
        at('15:00', '14:00', 'Backwards'),
        at(null, null, 'call mum'),
      ],
      [],
      [{ day: '2026-12-28', title: 'Call mum' }],
      NOW,
    );
    expect(fits).toEqual([]);
    expect(skipped).toHaveLength(5);
  });
});

it('shows a planned day in order', () =>
  expect(
    describeDay(
      '2026-12-28',
      [
        at(null, null, 'Laundry'),
        at('13:00', '14:00', 'Walk'),
        at('09:00', null, 'Thesis'),
      ],
      1,
    ),
  ).toEqual({
    label: 'Planned',
    title: 'Mon 28 Dec',
    detail: 'In place of 1 thing from before',
    lines: ['09:00  Thesis', '13:00 – 14:00  Walk', 'Laundry'],
    path: '/plan?day=2026-12-28',
  }));

describe('a night shift', () => {
  const night = { startTime: '22:00', endTime: '06:00' };
  it('takes the evening until midnight', () => {
    expect(untilMidnight(night)).toBe('23:59');
    expect(minutesAway(night)).toBe(119);
    expect(minutesAway({ startTime: '09:00', endTime: '17:00' })).toBe(480);
    expect(minutesAway({ startTime: null, endTime: null })).toBe(0);
  });
});
