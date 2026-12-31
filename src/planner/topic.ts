import { type PlanGroup, type PlannerTopic } from '../common/enums';
import { type Area } from '../drizzle/schema';

/** The names something in the planner can be about. */
export interface Known {
  habits: { name: string; icon: string; sport: string | null }[];
  // `isWork` null: not in an area
  goals: { name: string; isWork: boolean | null; isShort?: boolean }[];
  todos: { name: string; isWork: boolean | null; isShort?: boolean }[];
  friends: string[];
}

export interface About {
  topic: PlannerTopic;
  // For its colour
  group: PlanGroup;
  // Really work or study: what's short-term only gets its colour
  isWork: boolean;
  icon: string | null;
}

// Shorter ones are in too many other words
const SHORTEST = 5;

// In English and Dutch; the first that fits
const WORDS: [PlannerTopic, RegExp][] = [
  [
    'calm',
    /\b(meditat\w*|mediteren|mindful\w*|breath\w*|adem\w*|quiet|stil\w*|journal\w*|dagboek|reflect\w*|therap\w*|psycholo\w*|look ahead|wind.?down|relax\w*|ontspan\w*)\b/,
  ],
  [
    'sport',
    /\b(sport\w*|train(ing|en)?|work ?out|voetbal\w*|football|soccer|padel|tennis|gym|fitness|run|running|jog\w*|lopen|hardlopen|swim\w*|zwem\w*|cycl\w*|bike|fiets\w*|walk\w*|wandel\w*|yoga|stretch\w*|fresh air)\b/,
  ],
  [
    'goal',
    /\b(work|werk\w*|stud(y|ie|eren|ying)|thesis|bachelor\w*|school|les|lesson|class|course|cursus|exam\w*|examen\w*|homework|huiswerk|stage|internship|meeting|vergadering|project|website|deadline|assignment|opdracht)\b/,
  ],
  [
    'meal',
    /\b(breakfast|ontbijt\w*|lunch\w*|dinner|avondeten|middageten|cook\w*|koken|meal\w*|bake|bakken|restaurant|brunch)\b/,
  ],
  [
    'friends',
    /\b(friends?|vriend\w*|party|feest\w*|birthday|verjaardag|drinks|date|family|familie|call or text)\b/,
  ],
  [
    'todo',
    /\b(groceries|boodschappen|clean\w*|poets\w*|kuisen|laundry|was|dentist|tandarts|doctor|dokter|huisarts|kapper|haircut|bank|bill|factuur|appointment|afspraak|post office|errands?|send|book|pay|betalen)\b/,
  ],
  [
    'free',
    /\b(free time|vrije tijd|read\w*|lezen|music|muziek|film|movie|series|hobby|game\w*|puzzle|draw\w*|tekenen|colou?ring|kleuren|guitar|gitaar|tv|televisi\w*|concert|cinema|bioscoop|rest|rusten)\b/,
  ],
];

const WORK_AREA =
  /\b(work|werk|jobs?|career|school|stud(y|ies|ie)|college|university|hogeschool|unief|business|zaak)\b/i;

/** Whether a goal or to-do is in an area for work or study; null: in none. */
export function isWork(
  row: { goalId: number | null; areaId: string | null },
  goals: { id: number; goalId: number | null; areaId: string | null }[],
  areas: Area[],
): boolean | null {
  const seen = new Set<number>();
  let at: typeof row | undefined = row;
  while (at) {
    const { areaId, goalId }: typeof row = at;
    const area = areas.find(({ id }) => id === areaId);
    if (area) return area.id === 'work' || WORK_AREA.test(area.name);
    // Else that of the goal it's part of
    if (goalId === null || seen.has(goalId)) return null;
    seen.add(goalId);
    at = goals.find(({ id }) => id === goalId);
  }
  return null;
}

const JOURNAL = /\b(journal\w*|dagboek\w*|diary)\b/;

const clean = (text: string) => text.trim().toLowerCase();
const letter = /[\p{L}\p{N}]/u;

/** Whether a name is in it as a whole word: not "An" in "Plan". */
function hasName(text: string, name: string): boolean {
  if (!name) return false;
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const before = text[at - 1] ?? ' ';
    const after = text[at + name.length] ?? ' ';
    if (!letter.test(before) && !letter.test(after)) return true;
  }
  return false;
}

// Something for or about a friend, without seeing them
const NOT_WITH =
  /\b(gifts?|presents?|cadeau\w*|buy|kopen|order|bestellen|pay|betalen|send|sturen|ask|vragen)\b/;
const CALL =
  /\b(call|phone|text|message|sms|bel|bellen|opbellen|appen|bericht|facetime|videocall)\b/;

export const isCall = (title: string): boolean => CALL.test(clean(title));

/** The friends something is with: the ones chosen, or named in its title. */
export function friendsIn(
  { title, friendIds }: { title: string; friendIds: number[] | null },
  friends: { id: number; name: string }[],
): number[] {
  if (friendIds) {
    return friends
      .filter(({ id }) => friendIds.includes(id))
      .map(({ id }) => id);
  }
  const text = clean(title);
  if (NOT_WITH.test(text)) return [];
  const first = (name: string) => name.trim().split(/\s+/)[0];
  return friends
    .filter(({ name }) => {
      if (hasName(text, clean(name))) return true;
      // Only the first name: with its capital, and when nobody else has it
      return (
        hasName(title, first(name)) &&
        friends.filter((other) => first(other.name) === first(name)).length ===
          1
      );
    })
    .map(({ id }) => id);
}

/** The same thing, also as "Career task: part 1" of "Finish my career task". */
function isSame(title: string, name: string): boolean {
  if (title === name) return true;
  const start = title.split(':')[0].trim();
  return (
    (name.length >= SHORTEST && hasName(title, name)) ||
    (start.length >= SHORTEST && hasName(name, start))
  );
}

export const isAbout = (title: string, name: string): boolean =>
  isSame(clean(title), clean(name));

/** What it's about, for its colour: what you chose, or what the title says. */
export function aboutOf(
  { title, topic }: { title: string; topic: PlannerTopic | null },
  known: Known,
  // Whether friends were chosen for it
  isWithFriend = false,
): About {
  const text = clean(title);
  const is = ({ name }: { name: string }) => isSame(text, clean(name));
  const habit = known.habits.find(is);
  const goal = known.goals.find(is);
  const todo = known.todos.find(is);
  const withFriend =
    isWithFriend || known.friends.some((name) => hasName(text, clean(name)));
  const byWords = WORDS.find(([, words]) => words.test(text))?.[0];

  const found: PlannerTopic =
    topic ??
    ((habit && (habit.sport ? 'sport' : 'habit')) ||
      (goal && 'goal') ||
      (todo && 'todo') ||
      (withFriend && 'friends') ||
      (byWords ?? 'other'));

  const inWork = goal?.isWork ?? todo?.isWork ?? null;
  const group = ((): PlanGroup => {
    if (
      found === 'work' ||
      found === 'sport' ||
      found === 'friends' ||
      found === 'journal' ||
      found === 'personal'
    ) {
      return found;
    }
    if (found === 'goal' || found === 'todo' || found === 'habit') {
      if (inWork) return 'work';
      if (JOURNAL.test(text)) return 'journal';
      if (withFriend || byWords === 'friends') return 'friends';
      if (byWords === 'sport') return 'sport';
      if (inWork === false) return 'personal';
      // In no area: what the words say, and a goal is work unless they don't
      if (byWords === 'goal') return 'work';
      return found === 'goal' && !byWords ? 'work' : 'personal';
    }
    if (JOURNAL.test(text)) return 'journal';
    return withFriend || byWords === 'friends' ? 'friends' : 'personal';
  })();
  // What's short-term is green, unless it's in an area that isn't work
  const isShort =
    (found === 'goal' || found === 'todo') &&
    inWork === null &&
    Boolean((goal ?? todo)?.isShort);
  return {
    topic: found,
    // A habit shows its own
    icon: found === 'habit' ? (habit?.icon ?? null) : null,
    group: isShort && group === 'personal' ? 'work' : group,
    isWork: group === 'work',
  };
}
