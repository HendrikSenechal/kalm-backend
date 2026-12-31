import { type Area } from '../drizzle/schema';
import { addDays } from '../common/dates';
import { type GoalTerm, takesLonger } from '../common/enums';

interface Item {
  id: number;
  title: string;
  goalId: number | null;
  areaId: string | null;
  day: string | null;
  doneDay: string | null;
}
type Goal = Item & { term: GoalTerm };
type Todo = Item & { term: GoalTerm | null };

/**
 * What matters most first: by the order of the areas, then by day (without
 * one last). Without an area comes after them all, and what's done at the end.
 */
export function byImportance(areas: Area[]) {
  const rank = (area: string | null) => {
    const index = areas.findIndex(({ id }) => id === area);
    return index < 0 ? areas.length : index;
  };
  type Sortable = Pick<Item, 'id' | 'day' | 'doneDay'> & {
    area: string | null;
  };
  return (a: Sortable, b: Sortable) =>
    Number(a.doneDay !== null) - Number(b.doneDay !== null) ||
    rank(a.area) - rank(b.area) ||
    (a.day ?? '9999').localeCompare(b.day ?? '9999') ||
    a.id - b.id;
}

/**
 * Goals and to-dos as they're shown: in order of importance, `area` its own or
 * else that of its goal, and how far each goal is.
 */
export function arrange<G extends Goal, T extends Todo>(
  goals: G[],
  todos: T[],
  areas: Area[],
) {
  // An area that was removed counts as none
  const known = (id: string | null) =>
    areas.some((area) => area.id === id) ? id : null;
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const parentOf = (goal: Goal) => {
    const parent = goal.goalId === null ? null : byId.get(goal.goalId);
    // Also after one of them got another term
    return parent && takesLonger(parent.term, goal.term) ? parent : null;
  };
  // Its own, or else that of the first goal above it that has one
  const areaOf = (goal: Goal): string | null => {
    const parent = parentOf(goal);
    return known(goal.areaId) ?? (parent && areaOf(parent));
  };

  const order = byImportance(areas);
  return {
    goals: goals
      .map((goal) => {
        const steps = [
          ...todos.filter(({ goalId }) => goalId === goal.id),
          ...goals.filter((other) => parentOf(other)?.id === goal.id),
        ];
        return {
          ...goal,
          goalId: parentOf(goal)?.id ?? null,
          areaId: known(goal.areaId),
          area: areaOf(goal),
          done: goal.doneDay !== null,
          steps: steps.length,
          stepsDone: steps.filter(({ doneDay }) => doneDay !== null).length,
        };
      })
      .sort(order),
    todos: todos
      .map((todo) => {
        const goal = todo.goalId === null ? null : byId.get(todo.goalId);
        return {
          ...todo,
          areaId: known(todo.areaId),
          area: known(todo.areaId) ?? (goal ? areaOf(goal) : null),
          goal: goal?.title ?? null,
          // Which of the three lists it's on, and how soon its day is near
          term: goal?.term ?? todo.term ?? ('short' as GoalTerm),
          done: todo.doneDay !== null,
        };
      })
      .sort(order),
  };
}

/** Days, weeks or months: what fits something for that day. */
export function termFor(day: string | null, today: string): GoalTerm {
  if (!day || day <= addDays(today, 7)) return 'short';
  return day <= monthLater(today) ? 'medium' : 'long';
}

const FILL_UP_TO = 3;

// The same day a month later, or the last one of a shorter month
function monthLater(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

/**
 * Whether there's one day, week or month left at most, by its term: what's red
 * in the webapp (dueTone in src/lib/todo.js).
 */
export function isNear(day: string, term: GoalTerm, today: string): boolean {
  if (term === 'long') return day <= monthLater(today);
  return day <= addDays(today, term === 'medium' ? 7 : 1);
}

/**
 * The to-dos for today: what's nearly due or late, whatever its area, filled up
 * with the most important ones without a day. What has a day waits until it's
 * near. `todos` is in order of importance.
 */
export function forToday<
  T extends { day: string | null; doneDay: string | null; term: GoalTerm },
>(todos: T[], today: string): T[] {
  const due = ({ day, doneDay, term }: T) =>
    doneDay === today || (!doneDay && day !== null && isNear(day, term, today));
  const must = todos.filter(due).length;
  let room = Math.max(0, FILL_UP_TO - must);
  return todos.filter(
    (todo) =>
      due(todo) || (todo.doneDay === null && todo.day === null && room-- > 0),
  );
}
