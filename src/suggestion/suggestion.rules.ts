import { type PlannerTopic } from '../common/enums';
import { addDays, dayRange, daysBetween, formatDay } from '../common/dates';
import { isSameSport, sportMinutes } from '../common/sport';
import { type Settings } from '../drizzle/schema';
import { type ToSee } from '../friend/friend.rules';
import {
  type Counts,
  type HabitPlan,
  isDone,
  isDue,
  isPaused,
  missedInARow,
  weekProgress,
} from '../habit/habit.rules';
import { isAbout } from '../planner/topic';

// What's still missing in a week of the planner, to drag into it. In balance:
// what keeps you going (habits, moving, what's due) comes before seeing someone
// a bit earlier, and no kind takes over the list.

export type SuggestionKind =
  'habit' | 'sport' | 'todo' | 'goal' | 'friend' | 'free';

export interface Suggestion {
  id: string;
  kind: SuggestionKind;
  title: string;
  why: string;
  // How many times it's still missing
  times: number;
  minutes: number;
  topic: PlannerTopic | null;
  friendIds: number[] | null;
}

interface Task {
  id: number;
  title: string;
  day: string | null;
  done: boolean;
}

export interface WeekInput {
  // Monday to Sunday
  from: string;
  to: string;
  today: string;
  pauses: Settings['pauses'];
  // How much of everything they want
  week: Settings['week'];
  habits: (HabitPlan & {
    id: number;
    name: string;
    sport: string | null;
    routineId: number | null;
    counts: Counts;
  })[];
  todos: (Task & { isWork: boolean })[];
  goals: (Task & {
    term: 'short' | 'medium' | 'long';
    steps: number;
    stepsDone: number;
  })[];
  friends: ToSee[];
  // From this Monday, and further ahead too
  planned: {
    title: string;
    day: string;
    topic: PlannerTopic;
    isWork: boolean;
    friendIds: number[];
  }[];
  // Of the weeks before it, for what they did longest ago
  before: { title: string; day: string }[];
  // Of the last months, newest first
  workouts: { type: string; day: string }[];
}

type Scored = Suggestion & { score: number };

const MOST = 20;
// Every one more of a kind counts this much less; keeping up all habits matters
const AGAIN = { habit: 4, sport: 9, todo: 9, goal: 9, friend: 9, free: 9 };
// Of the to-dos that are due, more than they wanted in a week
const MOST_DUE = 6;
const HABIT_MINUTES = 15;
// Of one goal in a week
const MOST_OF_GOAL = 3;
// Without a target of your own
const FRIEND_DAYS = 30;
const UNWIND = 58;
const FIRST_MONDAY = '2024-01-01';
const SKIPPED = { weekly: 1, other: 3 };

export function suggest(input: WeekInput): Suggestion[] {
  const { from, to, today, pauses, week, planned, workouts } = input;
  const days = dayRange(from, to).filter(
    (day) => day >= today && !isPaused(pauses, day),
  );
  // Over, or on a break: nothing is missing
  if (!days.length) return [];

  const inWeek = planned.filter(({ day }) => day >= from && day <= to);
  const isPlanned = ({ title }: { title: string }) =>
    planned.some((item) => item.day >= from && isAbout(item.title, title));
  const all: Scored[] = [];
  const add = (
    kind: SuggestionKind,
    id: number | string,
    score: number,
    row: { title: string; why: string; minutes: number } & Partial<Suggestion>,
  ) =>
    all.push({
      id: `${kind}-${id}`,
      kind,
      times: 1,
      topic: null,
      friendIds: null,
      ...row,
      score,
    });

  const isGroup = (title: string) =>
    input.friends.some(
      ({ group, name }) => group !== null && title.includes(name),
    );
  // Of the sports in the settings: on how many days it's done or planned
  const sports = week.sports.map((sport) => {
    const on = new Set(
      [
        ...inWeek
          // Seeing the Football group isn't playing football
          .filter(({ title }) => !isGroup(title))
          .map(({ title, day }) => ({ name: title, day })),
        ...workouts
          .filter(({ day }) => day >= from && day <= to)
          .map(({ type, day }) => ({ name: type, day })),
      ]
        .filter(
          ({ name }) =>
            isAbout(name, sport.name) || isSameSport(name, sport.name),
        )
        .map(({ day }) => day),
    );
    const left = days.filter((day) => !on.has(day)).length;
    return {
      ...sport,
      had: on.size,
      missing: Math.max(0, Math.min(left, sport.times - on.size)),
    };
  });
  const byHabit = new Set<string>();
  for (const habit of input.habits) {
    // A routine has its own place already; eight glasses aren't one moment
    if (habit.routineId || habit.target > 1) continue;
    const { counts, name, sport } = habit;
    const on = new Set(
      inWeek
        .filter(
          (item) =>
            isAbout(item.title, name) ||
            (sport !== null &&
              (isAbout(item.title, sport) || isSameSport(item.title, sport))),
        )
        .map(({ day }) => day),
    );
    const isOpen = (day: string) => !on.has(day) && !isDone(habit, counts, day);
    const progress = weekProgress(habit, counts, pauses, from, to);
    const weekly = habit.frequency === 'weekly';
    const ahead = [...on].filter(
      (day) => day >= today && !isDone(habit, counts, day),
    ).length;
    const open = days.filter(
      (day) =>
        day >= habit.startDay &&
        isOpen(day) &&
        (weekly || isDue(habit, day, counts)),
    ).length;
    const own =
      sport === null
        ? undefined
        : sports.find((one) => isSameSport(one.name, sport));
    if (own) byHabit.add(own.name);
    const due = weekly
      ? Math.min(open, progress.goal - progress.done - ahead)
      : open;
    // More of it in the settings than the habit asks
    const times = Math.max(due, own?.missing ?? 0);
    if (times <= 0) continue;
    const missed = missedInARow(habit, counts, pauses, addDays(today, -1));
    const slips = missed >= (weekly ? SKIPPED.weekly : SKIPPED.other);
    add(sport ? 'sport' : 'habit', habit.id, 80 + 2 * Math.min(missed, 5), {
      title: name,
      times,
      minutes: sport
        ? sportMinutes(`${name} ${sport}`, week.sports)
        : HABIT_MINUTES,
      why: slips
        ? "It's been a while"
        : `${progress.done} of ${progress.goal} this week`,
    });
  }

  for (const [index, sport] of sports.entries()) {
    const { name, minutes, times, had, missing } = sport;
    if (!missing || byHabit.has(name)) continue;
    add('sport', `own-${index}`, 78, {
      title: name,
      times: missing,
      minutes,
      why: `${had} of ${times} this week`,
      topic: 'sport',
    });
  }

  addTasks(input, days, inWeek, isPlanned, add);

  // As many as they want to see, longest past their time first
  const met = new Set(planned.flatMap(({ friendIds }) => friendIds));
  const isMet = ({ metBy }: ToSee) => metBy.some((id) => met.has(id));
  const seenOn = new Set([
    ...inWeek.filter(({ friendIds }) => friendIds.length).map(({ day }) => day),
    // In touch this week already, without a plan
    ...input.friends.flatMap((friend) => {
      const { daysAgo } = friend;
      return daysAgo !== null &&
        !isMet(friend) &&
        addDays(today, -daysAgo) >= from
        ? [addDays(today, -daysAgo)]
        : [];
    }),
  ]);
  input.friends
    .filter(
      (friend) =>
        !isMet(friend) &&
        (friend.daysAgo === null || addDays(today, -friend.daysAgo) < from),
    )
    .map((friend) => {
      const every = friend.everyDays ?? FRIEND_DAYS;
      const past = friend.overdue ?? (friend.daysAgo ?? every) - every;
      return { friend, late: past / every };
    })
    .toSorted((one, other) => other.late - one.late)
    .slice(0, Math.max(0, week.friends.times - seenOn.size))
    .forEach(({ friend: { id, name, daysAgo, friendIds }, late }) =>
      // Only just due comes last; twice as long as you'd like weighs like the rest
      add('friend', id, 32 + 28 * Math.min(1.2, late), {
        title: `See ${name}`,
        minutes: week.friends.minutes,
        why:
          daysAgo === null
            ? 'Not seen yet'
            : `Last in touch ${daysAgo} days ago`,
        topic: 'friends',
        friendIds,
      }),
    );

  addUnwind(input, inWeek, add);
  return balance(all);
}

/** Time to unwind, each time with something else: longest ago first. */
function addUnwind(
  { from, week, habits, planned, before }: WeekInput,
  inWeek: WeekInput['planned'],
  add: (
    kind: SuggestionKind,
    id: number | string,
    score: number,
    row: Pick<Suggestion, 'title' | 'why' | 'minutes' | 'times' | 'topic'>,
  ) => void,
) {
  const { free, unwind } = week;
  const moments = inWeek.filter(
    ({ title, topic }) =>
      topic === 'free' || unwind.some(({ name }) => isAbout(title, name)),
  ).length;
  const missing = free.times - moments;
  if (missing <= 0) return;

  const past = [...before, ...planned];
  // What's never planned takes turns too: every week starts further in the list
  const turn = Math.floor(daysBetween(FIRST_MONDAY, from) / 7) * free.times;
  const options = unwind
    .map(({ name, minutes }, index) => ({
      name,
      minutes,
      index,
      place: (index + unwind.length - (turn % unwind.length)) % unwind.length,
      last: past
        .filter(({ title }) => isAbout(title, name))
        .reduce((latest, { day }) => (day > latest ? day : latest), ''),
    }))
    // Those that are a habit are suggested as one
    .filter(({ name }) => !habits.some((habit) => isAbout(name, habit.name)))
    .toSorted((a, b) => a.last.localeCompare(b.last) || a.place - b.place);
  if (!options.length) {
    add('free', 0, UNWIND, {
      title: 'Free time',
      times: missing,
      minutes: free.minutes,
      why: 'A moment for yourself',
      topic: 'free',
    });
  }
  options.slice(0, missing).forEach(({ name, minutes, index }, place) =>
    add('free', `own-${index}`, UNWIND, {
      title: name,
      // More times than there are options: the first ones come again
      times: Math.ceil((missing - place) / options.length),
      minutes,
      why: 'Time to unwind',
      topic: 'free',
    }),
  );
}

/** The blocks for work and for other to-dos, filled with what's on the list. */
function addTasks(
  { week, todos, goals, today, to }: WeekInput,
  days: string[],
  inWeek: WeekInput['planned'],
  isPlanned: (task: { title: string }) => boolean,
  add: (
    kind: SuggestionKind,
    id: number,
    score: number,
    row: { title: string; why: string; minutes: number; times?: number },
  ) => void,
) {
  const soonest = (a: Task, b: Task) =>
    (a.day ?? '9').localeCompare(b.day ?? '9');
  const isDue = ({ day }: Task) => day !== null && day <= to;
  const why = ({ day }: Task, otherwise: string) =>
    day === null
      ? otherwise
      : day < today
        ? `Late since ${formatDay(day)}`
        : `Due ${formatDay(day)}`;
  const open = todos
    .filter((todo) => !todo.done && !isPlanned(todo))
    .toSorted(soonest);

  const isWork = (item: WeekInput['planned'][number]) =>
    item.isWork || item.topic === 'goal';
  const work = [
    ...open
      .filter((todo) => todo.isWork)
      .map((task) => ({ task, kind: 'todo' as const, most: 1 })),
    ...goals
      // With steps, those are what to do
      .filter((goal) => !goal.done && goal.steps <= goal.stepsDone)
      .map((task) => ({
        task,
        kind: 'goal' as const,
        most: Math.min(
          days.length,
          MOST_OF_GOAL -
            inWeek.filter(({ title }) => isAbout(title, task.title)).length,
        ),
      })),
  ]
    .toSorted((a, b) => soonest(a.task, b.task))
    .map((one) => ({ ...one, times: 0 }));
  let left = week.work.times - inWeek.filter(isWork).length;
  // Everything gets a turn before something gets its second
  for (let turn = 0; turn < MOST_OF_GOAL && left > 0; turn++) {
    for (const one of work) {
      if (left > 0 && one.times < one.most) {
        one.times++;
        left--;
      }
    }
  }
  for (const { task, kind, most, times } of work) {
    // What's due this week shows, also when that's more than they wanted
    const shown = times || (week.work.times && most > 0 && isDue(task) ? 1 : 0);
    if (!shown) continue;
    add(kind, task.id, isDue(task) ? 88 : 64, {
      title: task.title,
      times: shown,
      minutes: week.work.minutes,
      why: why(task, 'Time to work on it'),
    });
  }

  const others = inWeek.filter(
    (item) => item.topic === 'todo' && !isWork(item),
  ).length;
  if (!week.todos.times) return;
  open
    .filter((todo) => !todo.isWork)
    .filter(
      (todo, index) =>
        index < week.todos.times - others || (isDue(todo) && index < MOST_DUE),
    )
    .forEach((todo) =>
      add('todo', todo.id, isDue(todo) ? 88 : 50, {
        title: todo.title,
        minutes: week.todos.minutes,
        why: why(todo, 'On your list'),
      }),
    );
}

/** The best first, but each next one of the same kind has to be better. */
function balance(all: Scored[]): Suggestion[] {
  const left = all.toSorted((a, b) => b.score - a.score);
  const picked: Scored[] = [];
  while (left.length && picked.length < MOST) {
    const worth = ({ kind, score }: Scored) =>
      score -
      AGAIN[kind] * picked.filter((other) => other.kind === kind).length;
    const best = left.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    left.splice(left.indexOf(best), 1);
    picked.push(best);
  }
  return picked.map(({ score: _, ...suggestion }) => suggestion);
}
