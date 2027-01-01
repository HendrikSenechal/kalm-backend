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

/** What's said before bedtime when the last nights were late. */
export function bedtimeNudge(
  bed: string,
  { inARow, last }: { inARow: number; last: string | null },
  tone: Tone,
): string {
  if (!inARow) {
    return `Bedtime is at ${bed}. Dim the lights and put the screens away.`;
  }
  if (tone === 'direct') {
    return `${inARow} late nights in a row, the last one at ${last}. You chose ${bed} for a reason: put the screens away now, or pick a bedtime you'll keep.`;
  }
  if (tone === 'balanced') {
    return `${inARow} late nights in a row, the last one at ${last}. What can wait until tomorrow? Half an hour earlier already counts.`;
  }
  return `Bedtime is at ${bed}, and the last one was at ${last}. A bit earlier tonight is enough.`;
}
