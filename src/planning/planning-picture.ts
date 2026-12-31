import {
  addDays,
  dayRange,
  formatDay,
  onDay,
  weekStart,
} from '../common/dates';
import { GOAL_TERMS, type GoalTerm } from '../common/enums';
import { sportMinutes } from '../common/sport';
import { toSee } from '../friend/friend.rules';
import {
  isDue,
  isPaused,
  missedInARow,
  weekProgress,
} from '../habit/habit.rules';
import { rhythmFor } from '../insight/insight.service';
import { anchorsOn } from '../planner/anchors';
import { minutesOf } from '../routine/routine.rules';
import { byDay, NOTE_LENGTH } from './by-day';
import { type Block, draftDays, type DraftInput, mondays } from './draft-days';
import { WEEKS_BACK } from './how-it-goes';
import { hardMoment, isLongAgo, needsOf } from './needs';
import { type PlanningData } from './picture.data';
import { endOf, minutesAway } from './plan-days';

// What a plan is made of, from everything that's known: what it has to
// answer, a draft of full days, and the picture an AI makes them personal with

export const DAYS_BACK = WEEKS_BACK * 7;
const MEAL = 30;
const MOST_DUE = 5;
const HELPED = 3;
const SKIPPED_BREAKFASTS = 3;

// What has to be there first
const byTerm = (a: { term: GoalTerm }, b: { term: GoalTerm }) =>
  GOAL_TERMS.indexOf(a.term) - GOAL_TERMS.indexOf(b.term);
const isOpen = ({ done }: { done: boolean }) => !done;
const shortDay = (day: string) => `${formatDay(day).slice(0, 3)} ${day}`;

const weekAgo = ({ today }: PlanningData) => addDays(today, -6);

/** Without those a workout from Strava may be behind. */
const shownHabits = ({ habits, hasStrava }: PlanningData) =>
  habits.filter(({ sport }) => !(hasStrava && sport));

export function planningNeeds(data: PlanningData): string[] {
  const { settings, facts, goals, todos, items, to, today } = data;
  const since = weekAgo(data);
  const timesFinished = (id: number, isLastWeek: boolean) =>
    data.logs.filter(
      ({ routineId, completedAt, day }) =>
        routineId === id && completedAt && day >= since === isLastWeek,
    ).length;
  const isPlanned = (title: string) =>
    items.some((item) => item.title.toLowerCase() === title.toLowerCase());
  return needsOf({
    urges: data.urges,
    friends: toSee(data.friends),
    nights: data.nights
      .filter(({ day }) => day >= since)
      .map(({ day, bedtime }) => ({
        bedtime,
        target: rhythmFor(settings, day).bed,
      })),
    breakfasts: facts
      .filter(({ day }) => day >= since)
      .map(({ breakfast }) => breakfast),
    habits: shownHabits(data).map((habit) => ({
      name: habit.name,
      weekly: habit.frequency === 'weekly',
      missedInARow: missedInARow(
        habit,
        habit.counts,
        settings.pauses,
        addDays(today, -1),
      ),
    })),
    routines: data.routines.map(({ id, name }) => ({
      name,
      lastWeek: timesFinished(id, true),
      weeksBefore: timesFinished(id, false) / (WEEKS_BACK - 1),
    })),
    due: [...todos.filter(isOpen), ...goals.filter(isOpen)]
      .flatMap(({ title, day }) =>
        day && day <= to && !isPlanned(title) ? [{ title, day }] : [],
      )
      .toSorted((a, b) => a.day.localeCompare(b.day))
      .slice(0, MOST_DUE),
    matters: goals
      .filter(({ done, term }) => !done && term !== 'long')
      .toSorted(byTerm)
      .map(({ title }) => title),
    helped: data.guide
      .filter(({ helped }) => helped !== null && helped >= HELPED)
      .toSorted((a, b) => b.helped! - a.helped!)
      .map(({ title }) => title),
    hard: ['struggling', 'wobbly'].includes(data.lately.state),
  });
}

/** Full days already: the assistant makes them personal. */
export function planningDraft(data: PlanningData): Block[] {
  const { settings, facts, friends, urges, lately } = data;
  const since = weekAgo(data);
  return draftDays({
    days: draftedDays(data),
    windDown: settings.rhythm.windDown,
    state: lately.state,
    habits: draftedHabits(data),
    tasks: draftedTasks(data),
    friends: toSee(friends)
      .filter(isLongAgo)
      .map(({ name }) => name),
    unwind: settings.week.unwind,
    breakfast:
      facts.filter(({ day, breakfast }) => day >= since && breakfast === false)
        .length >= SKIPPED_BREAKFASTS,
    hardMoment: hardMoment(urges.map(({ time }) => time)),
  });
}

function draftedDays(data: PlanningData): DraftInput['days'] {
  const { from, to, now, settings, shifted, anchorDays } = data;
  return dayRange(from, to).map((day) => {
    const { bed, wake } = shifted.find((one) => one.day === day)!;
    const meals = anchorsOn(settings.rhythm.anchors, anchorDays, day);
    return {
      day,
      wake,
      bed,
      from: day === now.slice(0, 10) ? now.slice(11) : null,
      busy: [
        ...onDay(data.taken, day),
        ...meals.map(({ name, time }) => ({
          from: time,
          to: endOf(time, null, MEAL),
          what: name,
        })),
      ],
      away: onDay(data.events, day).reduce(
        (sum, event) => sum + minutesAway(event),
        0,
      ),
      titles: onDay(data.there, day).map(({ title }) => title),
      paused: isPaused(settings.pauses, day),
    };
  });
}

function draftedHabits(data: PlanningData): DraftInput['habits'] {
  const { from, to, today, settings, routines } = data;
  const thisWeek = weekStart(today);
  return (
    shownHabits(data)
      // A routine has its own time, and glasses of water none
      .filter(
        ({ routineId, target, name }) =>
          !routineId &&
          target === 1 &&
          !routines.some((routine) => routine.name === name),
      )
      .map((habit) => {
        const { name, sport, timeOfDay, counts, every } = habit;
        const isWeekly = habit.frequency === 'weekly';
        const timesLeft = (week: string) =>
          week === thisWeek
            ? every -
              weekProgress(habit, counts, settings.pauses, week, today).done
            : every;
        return {
          name,
          when: timeOfDay,
          sport: Boolean(sport),
          minutes: sportMinutes(`${name} ${sport ?? ''}`, settings.week.sports),
          days: isWeekly
            ? []
            : dayRange(from, to).filter((day) => isDue(habit, day, counts)),
          timesLeft: isWeekly
            ? Object.fromEntries(
                mondays(from, to).map((week) => [
                  week,
                  Math.max(0, timesLeft(week)),
                ]),
              )
            : null,
        };
      })
  );
}

function draftedTasks({ goals, todos }: PlanningData): DraftInput['tasks'] {
  const openTodos = todos.filter(isOpen);
  const openGoals = goals.filter(isOpen);
  // A goal with to-dos or smaller goals is worked on through those
  const hasSteps = ({ id }: { id: number }) =>
    [...openTodos, ...openGoals].some(({ goalId }) => goalId === id);
  return [
    ...openTodos.map(({ title, day: by, goalId }) => ({
      title,
      by,
      once: goalId === null,
    })),
    ...openGoals
      .filter((goal) => !hasSteps(goal))
      .toSorted(byTerm)
      .map(({ title, day: by }) => ({ title, by, once: false })),
  ];
}

/** What the blocks of work are about. */
export const largerGoals = ({ goals, todos }: PlanningData) =>
  goals.filter(isOpen).map(({ title, day: by, why, id }) => ({
    title,
    by,
    why: why?.slice(0, NOTE_LENGTH),
    todos: todos
      .filter((todo) => isOpen(todo) && todo.goalId === id)
      .map((todo) => todo.title),
  }));

/** Everything together, as the AI gets it. */
export function planningPicture(
  data: PlanningData,
  needs: string[],
  draft: Block[],
) {
  const { from, to, start, today, settings, before, hasStrava } = data;
  return {
    needs,
    draft: dayRange(from, to).map((day) => ({
      day: shortDay(day),
      blocks: onDay(draft, day).map(
        ({ id, startTime, endTime, title, kind }) => ({
          id,
          time: `${startTime} to ${endTime}`,
          title,
          kind,
        }),
      ),
    })),
    lately: data.lately,
    goalText: settings.goalText,
    rhythm: {
      workday: settings.rhythm.workday,
      weekend: settings.rhythm.weekend,
      fixedMoments: settings.rhythm.anchors,
    },
    pauses: settings.pauses,
    toPlan: dayRange(from, to).map((day) => dayToPlan(data, day)),
    routines: data.routines.map((routine) => ({
      name: routine.name,
      timeOfDay: routine.timeOfDay,
      usualTime: routine.startTime,
      minutes: minutesOf(routine),
      steps: routine.steps.map(({ name }) => name),
      finished: `${data.logs.filter(({ routineId, completedAt }) => routineId === routine.id && completedAt).length} of the last ${DAYS_BACK} days`,
    })),
    habits: habitsLately(data),
    // What came of plans before: how full a day can be
    plannedBefore: `${before.filter(({ done }) => done).length} of ${before.length} ticked off`,
    friends: data.friends.map((friend) => ({
      name: friend.name,
      lastInTouchDaysAgo: friend.daysAgo,
      wantsToSeeEveryDays: friend.everyDays,
      onlyMetWithGroup: friend.withGroup ? friend.group : null,
      feltAfter: friend.feeling,
      birthdayInDays: friend.birthdayIn,
    })),
    urges: data.urges.map(({ about, day, time, kind, triggers, note }) => ({
      about,
      when: `${shortDay(day)} ${time}`,
      kind,
      triggers,
      note: note?.slice(0, NOTE_LENGTH),
    })),
    lastFourWeeks: byDay(start, today, {
      ...data,
      workouts: hasStrava ? [] : data.workouts,
    }).map(({ known }) => known),
    ...(hasStrava && {
      sport: 'Kept out of your sight: draw no conclusions about it',
    }),
  };
}

function dayToPlan(data: PlanningData, day: string) {
  const { wake, bed, times } = data.shifted.find((one) => one.day === day)!;
  return {
    day: shortDay(day),
    wake,
    bed,
    // Moved by the app already where work or a late night asks for it
    routines: data.routines.map(({ id, name, startTime }) => {
      const at = times.get(id);
      return `${name}: ${at ?? 'no set time'}${at === startTime ? '' : ', moved for this day'}`;
    }),
    // Not at the time in fixedMoments
    movedMoments: onDay(data.anchorDays, day).map(
      ({ name, startTime }) => `${name}: ${startTime}`,
    ),
    planned: onDay(data.items, day).map((item) => ({
      id: item.id,
      title: item.title,
      from: item.startTime,
      to: item.endTime,
      done: item.done,
    })),
    calendarBusy: onDay(data.events, day).map(
      ({ calendar, startTime, endTime }) =>
        `${calendar}: ${startTime ? `${startTime} to ${endTime ?? '?'}` : 'something all day'}`,
    ),
    habitsDue: shownHabits(data)
      .filter(
        (habit) =>
          habit.frequency !== 'weekly' && isDue(habit, day, habit.counts),
      )
      .map(({ name }) => name),
    priorities: onDay(data.dayPlans, day).flatMap(({ priorities }) =>
      priorities.map(({ text }) => text),
    ),
  };
}

/** How often they did each of the last weeks. */
function habitsLately(data: PlanningData) {
  const { today, settings } = data;
  const weeks = Array.from({ length: WEEKS_BACK }, (_, index) =>
    addDays(weekStart(today), -7 * (index + 1)),
  );
  return shownHabits(data).map((habit) => {
    const progress = weeks.map((week) =>
      weekProgress(habit, habit.counts, settings.pauses, week, today),
    );
    const sum = (key: 'done' | 'goal') =>
      progress.reduce((total, week) => total + week[key], 0);
    return {
      name: habit.name,
      when: habit.timeOfDay,
      ...(habit.frequency === 'weekly' && { timesAWeek: habit.every }),
      lastFourWeeks: `${sum('done')} of ${sum('goal')}`,
    };
  });
}
