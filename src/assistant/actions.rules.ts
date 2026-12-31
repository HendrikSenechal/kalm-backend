import { type ChatAction, type ChatStep } from '../drizzle/schema.types';
import { formatDay } from '../common/dates';
import { type KindName } from './actions.kinds';

type Values = Record<string, unknown>;

const isGroup = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `change` over `old`: groups field by field, lists as a whole. */
export function merge(old: Values, change: Values): Values {
  const result = { ...old };
  for (const [name, value] of Object.entries(change)) {
    if (value === undefined) continue;
    const before = result[name];
    result[name] =
      isGroup(before) && isGroup(value) ? merge(before, value) : value;
  }
  return result;
}

/** The part of `change` that is really different from `old`. */
export function changed(old: Values, change: Values): Values {
  const different = Object.entries(change).flatMap(([name, value]) => {
    const before = old[name];
    if (isGroup(before) && isGroup(value)) {
      const inner = changed(before, value);
      return Object.keys(inner).length ? [[name, inner] as const] : [];
    }
    return JSON.stringify(before ?? null) === JSON.stringify(value ?? null)
      ? []
      : [[name, value] as const];
  });
  // Nothing new: then what was said
  return different.length ? Object.fromEntries(different) : change;
}

// What it's called on the card, and the screen it's on
const LABELS: Record<KindName, [name: string, path: string]> = {
  plan: ['plan', '/plan'],
  todo: ['to-do', '/todo'],
  goal: ['goal', '/todo'],
  idea: ['idea for the app', '/track/notes/ideas'],
  reading: ['reading list', '/track/notes/reading'],
  note: ['note', '/track/notes'],
  note_list: ['list in Notes', '/track/notes'],
  habit: ['habit', '/track/habits'],
  habit_log: ['habit', '/track/habits'],
  routine: ['routine', '/track/routines'],
  routine_time: ['routine on one day', '/plan'],
  planned_day: ['planned day', '/plan'],
  meal_time: ['meal on one day', '/plan'],
  routine_log: ['routine', '/track/routines'],
  checkin: ['check-in', '/track/mood'],
  journal: ['journal', '/journal'],
  sleep: ['sleep', '/track/sleep'],
  day_plan: ['priorities', '/'],
  meal: ['meal', '/track/meals'],
  favourite_meal: ['favourite meal', '/track/meals'],
  water: ['water', '/track/meals'],
  workout: ['workout', '/track/sports'],
  friend: ['friend', '/track/friends'],
  hangout: ['time with friends', '/track/friends'],
  guide: ['guide book', '/guide'],
  guide_use: ['what helped', '/guide'],
  letting_go: ['letting go', '/track/letting-go'],
  letting_go_log: ['letting go', '/track/letting-go'],
  settings: ['settings', '/settings'],
  calendar: ['calendar', '/settings'],
  profile: ['settings', '/settings'],
};

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

const words = (name: string) =>
  name.replace(/([A-Z])/g, (letter) => ` ${letter.toLowerCase()}`);

// "Bed 23:00, wake 07:00": the parts of a change, readable
function spell(name: string, value: unknown): string {
  if (value === null) return `${words(name)} off`;
  if (typeof value === 'boolean') {
    return `${words(name)} ${value ? 'on' : 'off'}`;
  }
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      isGroup(item)
        ? Object.entries(item)
            .filter(([part, inner]) => part !== 'id' && inner !== null)
            .map(([, inner]) => text(inner))
            .join(' ')
        : text(item),
    );
    return `${words(name)}: ${items.join(', ') || 'none'}`;
  }
  if (isGroup(value)) {
    return Object.entries(value)
      .map(([part, inner]) => spell(part, inner))
      .join(', ');
  }
  return `${words(name)} ${text(value)}`;
}

function titleOf(kind: KindName, values: Values, change: Values): string {
  switch (kind) {
    case 'meal':
    case 'favourite_meal':
      return text(values.description);
    case 'workout':
      return text(values.type);
    case 'water':
      return `${text(values.ml)} ml of water`;
    case 'checkin':
      return `Mood ${text(values.mood)} of 5`;
    case 'journal':
      return text(values.text);
    case 'hangout':
      return text(values.activity ?? 'Seen friends');
    case 'sleep':
    case 'settings':
    case 'profile': {
      const parts = Object.entries(change)
        .map(([name, value]) =>
          isGroup(value) ? spell('', value) : spell(name, value),
        )
        .join(', ')
        .trim();
      return parts || 'Changed';
    }
    case 'day_plan':
      return (
        ((values.priorities ?? []) as { text: string }[])
          .map((priority) => priority.text)
          .join(', ') || 'How the day went'
      );
    default:
      return text(values.title ?? values.name);
  }
}

function detailOf(kind: KindName, values: Values, change: Values): string {
  const { day, startTime, endTime, time } = values as Record<string, string>;
  const when = [
    day && formatDay(day),
    startTime && endTime ? `${startTime} – ${endTime}` : (startTime ?? time),
  ];
  switch (kind) {
    case 'plan':
      return [
        ...when,
        !startTime && 'some time that day',
        change.done === true && 'done',
        change.done === false && 'not done yet',
      ]
        .filter(Boolean)
        .join(', ');
    case 'todo':
    case 'goal':
    case 'idea':
    case 'reading':
    case 'note':
      return [
        kind === 'note' && text(values.list),
        (kind === 'goal' || (kind === 'todo' && !values.goalId)) &&
          values.term &&
          `${text(values.term)}-term`,
        day && `by ${formatDay(day)}`,
        kind === 'todo' && day && text(values.time),
        change.done === true && 'done',
        change.done === false && 'not done yet',
      ]
        .filter(Boolean)
        .join(', ');
    case 'note_list':
      return Object.keys(change).length ? '' : 'With everything on it';
    case 'habit_log':
      return `${when[0]}, ${values.count ? `${text(values.count)}×` : 'not done'}`;
    case 'planned_day':
      return `${when[0]}, ${values.planned ? 'planned' : 'not planned anymore'}`;
    case 'routine_time':
    case 'meal_time':
      return `${when[0]}, ${startTime ?? 'at the usual time'}`;
    case 'routine_log': {
      const done = (values.done as string[]).length;
      return `${when[0]}, ${done} of ${(values.steps as []).length} steps`;
    }
    case 'guide_use':
      return `Helped ${text(values.helped)} of 5`;
    case 'favourite_meal':
      return values.kcal ? `${text(values.kcal)} kcal` : '';
    case 'calendar':
      return text(values.color);
    case 'habit':
    case 'routine':
    case 'friend':
    case 'guide':
    case 'letting_go':
      // What changed; the whole of it is a tap away
      return Object.keys(change)
        .filter((name) => !['name', 'title'].includes(name))
        .map(words)
        .join(', ');
    default:
      return when.filter(Boolean).join(', ');
  }
}

/** The card in the chat for something done, or asked. */
// To the right day, or the right list in Notes
function pathOf(kind: KindName, path: string, values: Values): string {
  if (['/plan', '/journal'].includes(path)) {
    return `${path}?day=${text(values.day)}`;
  }
  if (kind === 'note' || kind === 'note_list') {
    return `${path}?list=${encodeURIComponent(text(values.list ?? values.name))}`;
  }
  return path;
}

export function describeAction(
  kind: KindName,
  values: Values,
  change: Values,
  isNew: boolean,
  key: ChatStep['key'],
): Pick<ChatAction, 'label' | 'title' | 'detail' | 'path'> {
  const [name, path] = LABELS[kind];
  const all = { ...values, ...(key.day && { day: key.day }) };
  const title = titleOf(kind, all, change);
  return {
    label: `${isNew ? 'Added' : Object.keys(change).length ? 'Changed' : 'To delete'}: ${name}`,
    title: (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, 200),
    detail: detailOf(kind, all, change).slice(0, 200),
    path: pathOf(kind, path, all),
  };
}
