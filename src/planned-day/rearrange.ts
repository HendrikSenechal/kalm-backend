import { type PlannerTopic } from '../common/enums';
import { type Slot } from '../drizzle/schema.types';
import { fromMinutes, toMinutes } from '../common/dates';

// How the rest of a planned day makes room when something changes. The app
// works it out itself: at once, and with times that fit

/** Minutes of the day. */
export interface Span {
  from: number;
  to: number;
}

export interface Movable {
  id: number;
  now: Slot;
  // Where it belongs, and how long it is there
  want: Slot & { startTime: string };
  // The lower, the more it matters
  rank: number;
}

const HOUR = 60;
const LAST = 1439;
const STEP = 5;
const GAP = 10;
// What there's no room for becomes shorter first, but not less than this
const SHORTEST = 30;

/** An end past midnight, or none, as minutes of this day. */
export const spanOf = ({ startTime, endTime }: Slot): Span => {
  const from = toMinutes(startTime!);
  if (!endTime) return { from, to: Math.min(LAST, from + HOUR) };
  const to = toMinutes(endTime);
  return { from, to: to > from ? to : LAST };
};

const isFree = ({ from, to }: Span, taken: Span[], gap = 0) =>
  taken.every((one) => one.from >= to + gap || one.to <= from - gap);

function nearest(
  minutes: number,
  at: number,
  within: Span,
  taken: Span[],
  gap: number,
): Span | null {
  let best: Span | null = null;
  const first = Math.ceil(within.from / STEP) * STEP;
  for (let from = first; from + minutes <= within.to; from += STEP) {
    const span = { from, to: from + minutes };
    const isCloser = !best || Math.abs(from - at) < Math.abs(best.from - at);
    if (isCloser && isFree(span, taken, gap)) best = span;
  }
  return best;
}

/**
 * Where everything goes that can move, around what can't (`busy`): where it
 * belongs if that's free, or else as close to it as possible. What matters
 * most chooses first and the rest makes way for it. Null: no room, so it's a
 * task for some time that day. Only what gets another place is in it.
 */
export function rearrange(
  items: Movable[],
  busy: Span[],
  within: Span,
): Map<number, Slot> {
  const placed: Span[] = [];
  const changed = new Map<number, Slot>();
  const inOrder = [...items].sort(
    (a, b) =>
      a.rank - b.rank || a.want.startTime.localeCompare(b.want.startTime),
  );
  inOrder.forEach((item, index) => {
    const want = spanOf(item.want);
    const minutes = want.to - want.from;
    const now = item.now.startTime ? spanOf(item.now) : null;
    const taken = [...busy, ...placed];
    // Those are better left alone, if it can go somewhere else
    const others = inOrder
      .slice(index + 1)
      .map((other) => spanOf(other.want))
      .filter((span) => isFree(span, taken));
    const short = Math.max(SHORTEST, Math.ceil(minutes / 2 / STEP) * STEP);
    const find = (length: number, around: Span[], gap: number) =>
      nearest(length, want.from, within, around, gap);
    const isOpen = (span: Span) => span.from >= within.from;
    const span =
      (isOpen(want) && isFree(want, taken) && want) ||
      (now &&
        now.to - now.from === minutes &&
        isOpen(now) &&
        isFree(now, [...taken, ...others]) &&
        now) ||
      find(minutes, [...taken, ...others], GAP) ||
      find(minutes, [...taken, ...others], 0) ||
      find(minutes, taken, 0) ||
      (short < minutes &&
        (find(short, [...taken, ...others], 0) || find(short, taken, 0))) ||
      null;
    if (span) placed.push(span);
    const slot: Slot = {
      startTime: span && fromMinutes(span.from),
      // One without an end stays without
      endTime:
        span &&
        (item.want.endTime || span.to - span.from !== minutes
          ? span === want
            ? item.want.endTime
            : fromMinutes(span.to)
          : null),
    };
    if (
      slot.startTime !== item.now.startTime ||
      slot.endTime !== item.now.endTime
    ) {
      changed.set(item.id, slot);
    }
  });
  return changed;
}

// Somewhere to be at that time, or with a team: only you move that
const APPOINTMENT =
  /\b(appointment|afspraak|dentist|tandarts|doctor|dokter|huisarts|kapper|haircut|hairdresser|therap\w*|psycholo\w*|physio\w*|kine\w*|hospital|ziekenhuis|meeting|vergadering|interview|sollicitatie|class|les|lesson|exam\w*|examen\w*|match|wedstrijd|training|football|voetbal\w*|soccer|padel|tennis|basket\w*|volley\w*|hockey|party|feest\w*|birthday|verjaardag|wedding|trouw\w*|concert|cinema|bioscoop|theat\w*|restaurant|reservation|reservatie|train|trein|flight|vlucht|pick up|ophalen)\b/i;

export const isAppointment = (title: string, isWithFriend: boolean) =>
  isWithFriend || APPOINTMENT.test(title);

const CARE: PlannerTopic[] = ['calm', 'habit', 'sport', 'meal', 'journal'];
const DAYS_SOON = 7;

/**
 * How much it matters that it stays: what has to be done by tomorrow, then
 * taking care of yourself and what's due this week, work, the other to-dos,
 * and free time last. `daysLeft` and `area` (its place in what matters to
 * you) are those of the to-do or goal it's about.
 */
export function rankOf(
  topic: PlannerTopic,
  isWork: boolean,
  about: { daysLeft: number | null; area: number } | null,
): number {
  const { daysLeft = null, area = 0 } = about ?? {};
  const first = (() => {
    if (daysLeft !== null && daysLeft <= 1) return 0;
    if (CARE.includes(topic)) return 1;
    if (daysLeft !== null && daysLeft <= DAYS_SOON) return 1;
    if (isWork || topic === 'work') return 2;
    if (about || topic === 'todo' || topic === 'goal') return 3;
    return topic === 'free' ? 5 : 4;
  })();
  return first * 10 + Math.min(area, 9);
}

// Ticked off much later than that, it's no late morning
const LATEST = 5 * HOUR;
const LITTLE = 10;

/**
 * When a routine just turned out late: what was planned from its start until
 * it was finished didn't happen.
 */
export function missedBy(
  routine: { from: string; minutes: number },
  finishedAt: string,
): { from: string; to: string } | null {
  const late =
    toMinutes(finishedAt) - toMinutes(routine.from) - routine.minutes;
  return late > LITTLE && late <= LATEST
    ? { from: routine.from, to: finishedAt }
    : null;
}
