import { isPlain, quickPlan } from './quick-plan';

// A Sunday
const NOW = '2026-12-27';

describe('quickPlan', () => {
  it.each([
    [
      'Tomorrow between 13u and 16u i want to work on my bachelorproef',
      ['Work on my bachelorproef', '2026-12-28', '13:00', '16:00'],
    ],
    [
      'Morgen tussen 13u en 16u30 wil ik aan mijn bachelorproef werken',
      ['Aan mijn bachelorproef werken', '2026-12-28', '13:00', '16:30'],
    ],
    [
      'I want to call mom on friday at 5 pm.',
      ['Call mom', '2027-01-01', '17:00', null],
    ],
    [
      'Add dentist tomorrow from 1 to 2 pm',
      ['Dentist', '2026-12-28', '13:00', '14:00'],
    ],
    [
      'I need to study today 11 to 1 pm',
      ['Study', '2026-12-27', '11:00', '13:00'],
    ],
    ['zondag om 10:30 ga ik lopen', ['Lopen', '2027-01-03', '10:30', null]],
  ])('plans "%s"', (text, [title, day, startTime, endTime]) =>
    expect(quickPlan(text!, NOW)).toEqual({ title, day, startTime, endTime }),
  );

  it.each([
    'I want to sleep better',
    'What do I have tomorrow at 13:00?',
    "I don't want to go tomorrow at 13:00",
    'Tomorrow at 14:00 I have to present and I feel anxious',
    'Next friday at 14:00 I want to swim',
    'I want to run 5 to 10 km tomorrow',
    'Move my therapy tomorrow to 15:00',
    'Tomorrow at 25:00 I want to run',
  ])('leaves "%s" alone', (text) => expect(quickPlan(text, NOW)).toBeNull());
});

describe('isPlain', () => {
  it.each([
    ['Tomorrow between 13u and 16u I want to work on my thesis', true],
    ['Tomorrow at 14:00 I have to work until 20:00', false],
    ['Remind me tomorrow at 10:00, I have to call the dentist', false],
    ['I feel anxious', false],
  ])('"%s": %s', (text, plain) => expect(isPlain(text)).toBe(plain));
});
