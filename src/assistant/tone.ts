import { TONES, type Tone } from '../common/enums';

// From this many skipped in a row the tone goes up a step, and another one
const FIRMER_AT = [3, 6];
// On a bad day it's always gentle
const LOW_MOOD = 2;

/**
 * How firm to be: gentle at first, firmer after skipping the same thing
 * again and again, never firmer than `max`, and always gentle when the last
 * mood was low.
 */
export function toneFor(
  missedInARow: number,
  lastMood: number | null,
  max: Tone,
): Tone {
  if (lastMood !== null && lastMood <= LOW_MOOD) return 'gentle';
  const step = FIRMER_AT.filter((times) => missedInARow >= times).length;
  return TONES[Math.min(step, TONES.indexOf(max))];
}

export const isLow = (mood: number | null) => mood !== null && mood <= LOW_MOOD;
