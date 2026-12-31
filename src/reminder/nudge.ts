import { type Tone } from '../common/enums';

/** What's said about a habit that's still open today. Firm, never shaming. */
export function habitNudge(name: string, missed: number, tone: Tone): string {
  if (tone === 'direct') {
    return `${name} was skipped ${missed} times in a row. You chose this for a reason: do the smallest version of it today, or decide to change it.`;
  }
  if (tone === 'balanced') {
    return `${name} has slipped ${missed} times now. What's in the way? Two minutes of it also counts.`;
  }
  return missed > 1
    ? `${name} has been quiet for a bit. No pressure, a small start is enough.`
    : `Time for ${name}, whenever you're ready.`;
}
