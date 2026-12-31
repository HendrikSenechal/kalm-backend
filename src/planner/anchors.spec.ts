import { anchorsOn } from './anchors';

describe('anchorsOn', () => {
  const anchors = [
    { name: 'Lunch', time: '12:30' },
    { name: 'Dinner', time: '18:30' },
  ];
  const moved = [{ name: 'Dinner', day: '2026-12-30', startTime: '20:30' }];

  it('moves only that moment, only on that day', () => {
    expect(anchorsOn(anchors, moved, '2026-12-30')).toEqual([
      { name: 'Lunch', time: '12:30' },
      { name: 'Dinner', time: '20:30' },
    ]);
    expect(anchorsOn(anchors, moved, '2026-12-31')).toEqual(anchors);
  });
});
