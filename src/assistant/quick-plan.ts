import { addDays, today, weekday } from '../common/dates';
import { feelingsIn } from '../guide/guide.match';

interface QuickPlan {
  title: string;
  day: string;
  startTime: string;
  endTime: string | null;
}

const WEEKDAYS = [
  /mon(?:day)?|maandag/,
  /tue(?:sday)?|dinsdag/,
  /wed(?:nesday)?|woensdag/,
  /thu(?:rsday)?|donderdag/,
  /fri(?:day)?|vrijdag/,
  /sat(?:urday)?|zaterdag/,
  /sun(?:day)?|zondag/,
];

// 13u, 13u30, 13h, 13:30, 1 pm, 13 uur, or just 13
const TIME = String.raw`(\d{1,2})(?:(?:[:.]|\s?[uh])(\d{2})|\s?(u(?:ur)?|h|am|pm))?(?![\d:])\b`;
const RANGE = new RegExp(
  String.raw`\b(?:(?:between|from|tussen|van)\s+)?${TIME}\s*(?:-|–|and|to|until|till|en|tot)\s*${TIME}`,
  'i',
);
const MOMENT = new RegExp(String.raw`\b(?:at|om|from|vanaf)\s+${TIME}`, 'i');

const INTENT =
  /\b(?:(?:i(?:'m| am)?|ik)\s+)?(?:(?:want|need|have|going|plan)\s+to|wanna|gonna|wil|ga|moet)\s+(?:ik\s+)?|^\s*(?:please\s+)?(?:plan|schedule|add|put|zet|voeg)\s+(?:in\s+)?/i;
const NOT =
  /\?|\b(?:not|never|cancel|move|don'?t|can'?t|won'?t|niet|geen|verplaats)\b/i;

type Found = [hour: string, minutes?: string, unit?: string];

function toTime([hour, minutes, unit]: Found, other?: string): string | null {
  const half = (unit ?? other ?? '').toLowerCase();
  let value = Number(hour);
  if (half === 'pm' && value < 12) value += 12;
  if (half === 'am' && value === 12) value = 0;
  if (value > 23 || Number(minutes ?? 0) > 59) return null;
  return `${String(value).padStart(2, '0')}:${minutes ?? '00'}`;
}

/** The day that's named, and the words for it. */
export function findDay(text: string, now: string): [string, RegExp] | null {
  const words: [RegExp, number][] = [
    [/\b(?:the )?day after tomorrow\b|\bovermorgen\b/i, 2],
    [/\btomorrow\b|(?<!'s )\bmorgen\b/i, 1],
    [/\btoday\b|\bvandaag\b/i, 0],
  ];
  for (const [pattern, days] of words) {
    if (pattern.test(text)) return [addDays(now, days), pattern];
  }
  for (const [index, name] of WEEKDAYS.entries()) {
    const pattern = new RegExp(
      String.raw`\b(?:(?:on|this|op|deze)\s+)?(?:${name.source})\b`,
      'i',
    );
    if (pattern.test(text)) {
      // The coming one; on the day itself, the one after
      return [addDays(now, (index + 1 - weekday(now) + 7) % 7 || 7), pattern];
    }
  }
  return null;
}

// It may be about more than a moment in the planner
const MORE =
  /\b(?:remind|remember|herinner\w*|onthou\w*|goal|doel|habit|gewoonte|delete|change|routine|because|since|want|omdat|then|dan|also|ook|so that|zodat|if|when|als|until|till|tot)\b/i;

/** Whether the planner is all it takes, so no AI is needed for it. */
export function isPlain(message: string): boolean {
  const plan = quickPlan(message);
  return plan !== null && !/\d/.test(plan.title) && !MORE.test(plan.title);
}

/**
 * "Tomorrow between 13u and 16u I want to work on my thesis" without AI, in
 * English or Dutch. Null unless it's plainly something to plan: with a day, a
 * time and the wish to do it, and without a feeling that asks for an answer.
 */
export function quickPlan(message: string, now = today()): QuickPlan | null {
  const text = message
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');
  if (NOT.test(text) || /[.!;]\s/.test(text) || feelingsIn(text).length) {
    return null;
  }
  // "Next friday" is this week's to one and next week's to another
  if (/\b(?:next|volgende|every|each|elke|iedere)\b/i.test(text)) return null;
  const found = findDay(text, now);
  if (!found || !INTENT.test(text)) return null;
  const [day, dayWords] = found;

  let startTime: string | null = null;
  let endTime: string | null = null;
  let timeWords = RANGE;
  const range = RANGE.exec(text);
  if (range) {
    const [, h1, m1, u1, h2, m2, u2] = range;
    // Just "1 to 4" could be anything
    if (!m1 && !u1 && !m2 && !u2) return null;
    startTime = toTime([h1, m1, u1], m1 ? undefined : u2);
    endTime = toTime([h2, m2, u2]);
    // "11 to 1 pm" starts in the morning
    if (startTime && endTime && !u1 && startTime > endTime) {
      startTime = toTime([h1, m1]);
    }
    if (!startTime || !endTime || endTime <= startTime) return null;
  } else {
    const moment = MOMENT.exec(text);
    if (!moment || (!moment[2] && !moment[3])) return null;
    timeWords = MOMENT;
    startTime = toTime([moment[1], moment[2], moment[3]]);
    if (!startTime) return null;
  }

  const title = text
    .replace(timeWords, ' ')
    .replace(dayWords, ' ')
    .replace(INTENT, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:-]+|[\s,:-]+$/g, '')
    .replace(/\s+(?:in|on|to|at|for)$/i, '');
  if (title.length < 2 || title.length > 100) return null;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    day,
    startTime,
    endTime,
  };
}
