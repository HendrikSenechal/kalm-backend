import { looksLikeCrisis } from './crisis';
import { toneFor } from './tone';
import { type GuideType } from '../common/enums';
import { feelingsIn, matchGuide } from '../guide/guide.match';

describe('looksLikeCrisis', () => {
  it.each([
    'I want to die',
    "I don't want to live anymore",
    'I don’t wanna be here',
    'thinking about suicide again',
    'I keep hurting myself',
    'everyone is better off without me',
    'ik wil niet meer leven',
    'Ik denk aan zelfmoord',
    'ik wil dood',
    'I want to end it all',
    'I want to be dead',
  ])('sees it in "%s"', (text) => expect(looksLikeCrisis(text)).toBe(true));

  it.each([
    'I feel restless and tired',
    'my phone is dead',
    'this deadline is killing me',
    'I cut my hair myself',
    'I want to live healthier',
    'I had a bad day at work',
    'ik wil graag meer slapen',
  ])('does not see it in "%s"', (text) =>
    expect(looksLikeCrisis(text)).toBe(false),
  );
});

describe('toneFor', () => {
  it('starts gentle and gets firmer, never past the limit', () => {
    expect(toneFor(1, 4, 'direct')).toBe('gentle');
    expect(toneFor(3, 4, 'direct')).toBe('balanced');
    expect(toneFor(6, 4, 'direct')).toBe('direct');
    expect(toneFor(9, 4, 'balanced')).toBe('balanced');
    expect(toneFor(9, null, 'gentle')).toBe('gentle');
  });

  it('is always gentle on a low day', () => {
    expect(toneFor(9, 2, 'direct')).toBe('gentle');
  });
});

describe('matchGuide', () => {
  const entry = (
    id: number,
    title: string,
    tags: string[],
    helped: number | null = null,
    uses = 0,
    type: GuideType = 'method',
  ) => ({ id, type, title, body: null, tags, helped, uses });

  it('reads feelings in English and Dutch', () => {
    expect(feelingsIn('Ik ben zo onrustig')).toEqual(['restless']);
    expect(feelingsIn("I'm worried and can't sleep")).toEqual([
      'anxious',
      "can't sleep",
    ]);
  });

  it('puts what helped before first and leaves out what does not fit', () => {
    const entries = [
      entry(1, 'Breathing', ['anxious'], 2, 5),
      entry(2, 'Walk', ['anxious', 'angry'], 4.8, 5),
      entry(3, 'Music', ['sad']),
      entry(4, 'Grounding', ['anxious']),
    ];
    expect(
      matchGuide(entries, 'I feel really nervous').map(({ id }) => id),
    ).toEqual([2, 4, 1]);
  });

  it('gives a trigger only when its situation is named', () => {
    const entries = [
      entry(1, 'Full inbox', ['anxious'], null, 0, 'trigger'),
      entry(2, 'Walk', ['anxious']),
    ];
    const ids = (message: string) =>
      matchGuide(entries, message).map(({ id }) => id);
    expect(ids('I feel anxious')).toEqual([2]);
    expect(ids('My inbox is a mess')).toEqual([1]);
  });
});
