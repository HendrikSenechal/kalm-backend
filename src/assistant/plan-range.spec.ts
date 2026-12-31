import { planRange } from './plan-range';

// A Tuesday
const NOW = '2026-12-29 10:00';
const NIGHT = '2026-12-29 21:00';

describe('planRange', () => {
  it.each([
    ['Plan my day', '2026-12-29', '2026-12-29'],
    ['Plan my day tomorrow', '2026-12-30', '2026-12-30'],
    ['plan tomorrow for me', '2026-12-30', '2026-12-30'],
    ['Plan mijn dag morgen', '2026-12-30', '2026-12-30'],
    ['Can you plan friday? I work until 17:00', '2027-01-01', '2027-01-01'],
    ['Plan my week', '2026-12-29', '2027-01-03'],
    ['Plan the rest of the week', '2026-12-29', '2027-01-03'],
    ['Plan next week', '2027-01-04', '2027-01-10'],
    ['Plan the next 3 days', '2026-12-29', '2026-12-31'],
    ['Plan my weekend', '2027-01-02', '2027-01-03'],
  ])('knows the days of "%s"', (text, from, to) => {
    expect(planRange(text, NOW)).toEqual({ from, to });
  });

  it.each([
    'Plan football tomorrow at 14:00',
    'What is planned today?',
    'Plan Monday to Thursday',
    'Plan the coming weeks',
    'I feel anxious',
    'Can you plan a dinner with Tom this week?',
  ])('leaves "%s" to the AI', (text) => {
    expect(planRange(text, NOW)).toBeNull();
  });

  it('starts tomorrow once it is evening', () => {
    expect(planRange('Plan my day', NIGHT)).toEqual({
      from: '2026-12-30',
      to: '2026-12-30',
    });
  });

  it('takes seven days when little is left of the week', () => {
    expect(planRange('Plan my week', '2027-01-02 09:00')).toEqual({
      from: '2027-01-02',
      to: '2027-01-08',
    });
  });
});
