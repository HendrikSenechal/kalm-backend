import { inOrder } from './journal.order';

describe('inOrder', () => {
  it('has the day in order, an evening without a time last', () => {
    const rows = [
      { id: 1, day: '2026-12-28', time: null, moment: 'evening' as const },
      { id: 2, day: '2026-12-28', time: '23:10', moment: 'other' as const },
      { id: 3, day: '2026-12-28', time: '07:20', moment: 'morning' as const },
      { id: 4, day: '2026-12-27', time: '21:00', moment: 'evening' as const },
      { id: 5, day: '2026-12-28', time: '07:20', moment: 'other' as const },
    ];
    expect(inOrder(rows).map(({ id }) => id)).toEqual([4, 3, 5, 2, 1]);
  });
});
