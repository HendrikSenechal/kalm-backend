// Finding what helps in your own guide book, without AI: by the words in
// what you say, and by how much a method helped before.

import { type GuideType } from '../common/enums';

export interface GuideCandidate {
  id: number;
  type: GuideType;
  title: string;
  body: string | null;
  tags: string[];
  // How much it helped on average, 1 to 5; null: not used yet
  helped: number | null;
  uses: number;
}

// Different words for the same feeling (English and Dutch)
const FEELINGS: Record<string, string[]> = {
  anxious: [
    'anxious',
    'anxiety',
    'nervous',
    'worried',
    'worrying',
    'worry',
    'panic',
    'scared',
    'afraid',
    'tense',
    'bang',
    'angstig',
    'zenuwachtig',
    'paniek',
  ],
  restless: [
    'restless',
    'fidgety',
    'agitated',
    'focus',
    'concentrate',
    'distracted',
    'onrustig',
  ],
  overwhelmed: [
    'overwhelmed',
    'stress',
    'stressed',
    'too much',
    'busy',
    'pressure',
    'overweldigd',
    'gestrest',
  ],
  sad: [
    'sad',
    'down',
    'low',
    'crying',
    'cry',
    'depressed',
    'empty',
    'hopeless',
    'verdrietig',
    'triest',
    'somber',
  ],
  angry: [
    'angry',
    'anger',
    'mad',
    'furious',
    'irritated',
    'frustrated',
    'annoyed',
    'boos',
    'kwaad',
    'gefrustreerd',
  ],
  'low energy': [
    'low energy',
    'tired',
    'exhausted',
    'drained',
    'no energy',
    'unmotivated',
    'motivation',
    'lazy',
    'moe',
    'futloos',
  ],
  "can't sleep": [
    "can't sleep",
    'cannot sleep',
    'cant sleep',
    'insomnia',
    'awake',
    'sleep',
    'slapen',
    'wakker',
  ],
  urge: [
    'urge',
    'urges',
    'craving',
    'cravings',
    'tempted',
    'temptation',
    'relapse',
    'relapsed',
    'drang',
    'verleiding',
  ],
  lonely: ['lonely', 'alone', 'isolated', 'eenzaam', 'alleen'],
};

const clean = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .trim()} `;
const has = (text: string, words: string) => text.includes(clean(words));

/** The feelings a message is about, by their usual names. */
export function feelingsIn(message: string): string[] {
  const text = clean(message);
  return Object.entries(FEELINGS)
    .filter(([, words]) => words.some((word) => has(text, word)))
    .map(([feeling]) => feeling);
}

/** The entries that fit best, best first; nothing that doesn't fit at all. */
export function matchGuide<T extends GuideCandidate>(
  entries: T[],
  message: string,
  limit = 3,
): T[] {
  const text = clean(message);
  const feelings = feelingsIn(message);
  return (
    entries
      // A trigger's plan is for that situation, not for every time you feel so
      .filter(
        ({ type, title }) =>
          type !== 'trigger' ||
          clean(title)
            .trim()
            .split(' ')
            .some((word) => word.length > 3 && has(text, word)),
      )
      .map((entry) => {
        const about = entry.tags.filter(
          (tag) =>
            has(text, tag) ||
            feelingsIn(tag).some((feeling) => feelings.includes(feeling)),
        ).length;
        const named =
          has(text, entry.title) || entry.type === 'trigger' ? 1 : 0;
        if (!about && !named) return { entry, score: 0 };
        // What helped before goes first, what didn't goes last; one try says
        // less than many (so few uses pull towards the middle)
        const trust = entry.uses / (entry.uses + 2);
        const helped = ((entry.helped ?? 3) - 3) * trust;
        return { entry, score: 10 + about * 1.5 + named * 3 + helped * 2 };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.entry.id - b.entry.id)
      .slice(0, limit)
      .map(({ entry }) => entry)
  );
}
