import { type CheckinService } from '../checkin/checkin.service';
import { addDays, dayRange, formatDay, weekStart } from '../common/dates';
import { type Settings } from '../drizzle/schema.types';
import { type FriendService } from '../friend/friend.service';
import { type GoalService } from '../goal/goal.service';
import { missedInARow, weekProgress } from '../habit/habit.rules';
import { type HabitService } from '../habit/habit.service';
import { type InsightService } from '../insight/insight.service';
import { type IdeaService } from '../idea/idea.service';
import { type PlannerService } from '../planner/planner.service';
import { type QuitService } from '../quit/quit.service';
import { type RoutineService } from '../routine/routine.service';
import { type ResultOf } from '../types/result-of';
import { aboutThem } from '../planning/about-them';
import { type Guide } from './answers';
import { type ChatRow } from './chat.store';
import { type howItGoes } from '../planning/how-it-goes';

// What the assistant gets to see while chatting. Of Garmin only the nights:
// with workouts from there, neither those nor the habits they complete

const MOST_GOALS = 30;
const MOST_TODOS = 40;
// Of a method: enough to choose by, the app shows the rest
const GUIDE_LENGTH = 160;

type Goals = ResultOf<GoalService['getCurrent']>;

/** Small AIs count days wrong. */
export const namedDaysFrom = (from: string, to: string) =>
  dayRange(from, to)
    .map((date, index) =>
      [
        formatDay(date).slice(0, 3),
        date,
        ['(today)', '(tomorrow)', '(the day after tomorrow)'][index],
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join(', ');

/** What it did earlier in the conversation. */
export const changesIn = (history: Pick<ChatRow, 'id' | 'data'>[]) =>
  history.flatMap(({ id, data }) =>
    (data.actions ?? []).map(({ title, state, step }, index) => ({
      ref: `${id}-${index}`,
      title,
      state,
      ...(step && { what: step.kind, key: step.key }),
    })),
  );

export const whoTheyAre = (settings: Settings, day: string) => ({
  ...aboutThem(settings.aboutMe, day),
  // The app shows their numbers
  peopleToCall: settings.emergencyContacts.map(({ name, kind }) => ({
    name,
    kind: kind ?? 'unknown',
  })),
});

export const guideBook = (guide: Guide) =>
  guide.map(({ id, type, title, body, steps, tags, helped, uses }) => ({
    id,
    type,
    title,
    body: body?.slice(0, GUIDE_LENGTH),
    // What to do then: that's what a trigger is about
    steps: type === 'trigger' ? steps.map((step) => step.text) : null,
    tags,
    helped: helped === null ? null : Math.round(helped * 10) / 10,
    uses: uses || null,
  }));

export const habitsThisWeek = (
  habits: ResultOf<HabitService['withCounts']>,
  { pauses }: Settings,
  day: string,
  hasGarmin: boolean,
) =>
  habits
    .filter(({ sport }) => !(hasGarmin && sport))
    .map((habit) => {
      const { id, name, frequency, counts, routineId, target } = habit;
      const week = weekStart(day);
      const { done, goal } = weekProgress(habit, counts, pauses, week, day);
      return {
        id,
        name,
        thisWeek: `${done} of ${goal}`,
        today: `${counts[day] ?? 0} of ${target}`,
        // Done by finishing it, so there's nothing else to tick off
        byRoutine: routineId,
        // Days it was due, or weeks for a number of times a week
        skippedIn: frequency === 'weekly' ? 'weeks' : 'days',
        skippedInARow: missedInARow(habit, counts, pauses, addDays(day, -1)),
      };
    });

export const recently = ({
  lately,
  moods,
  nights,
  lateNights,
  facts: { days, hasGarmin },
  habits,
  patterns,
  planned,
  goals: { areas, goals, todos },
  quits,
}: {
  lately: ReturnType<typeof howItGoes>;
  moods: ResultOf<CheckinService['getRange']>;
  nights: (ResultOf<CheckinService['getSleep']>[number] & {
    goal: string | null;
  })[];
  lateNights: number;
  facts: ResultOf<InsightService['facts']>;
  habits: ReturnType<typeof habitsThisWeek>;
  patterns: ResultOf<InsightService['insights']>;
  planned: ResultOf<PlannerService['getOwn']>;
  goals: Goals;
  quits: ResultOf<QuitService['getActive']>;
}) => ({
  lately,
  checkins: moods.map((row) => ({
    when: `${row.day} ${row.time}`,
    mood: row.mood,
    energy: row.energy,
    tags: row.tags,
    note: row.note?.slice(0, 500),
  })),
  sleep: nights.map((night) => ({
    day: night.day,
    bedtime: night.bedtime,
    bedtimeGoal: night.goal,
    wakeTime: night.wakeTime,
    score: night.score,
    rested: night.rested,
  })),
  lateNightsInARow: lateNights || null,
  days: days.map(({ day, breakfast, hangout, workout }) => ({
    day,
    breakfast: breakfast ?? 'no meals logged',
    sawFriends: hangout,
    ...(hasGarmin ? {} : { moved: workout }),
  })),
  ...(hasGarmin
    ? { sport: 'Kept out of your sight: draw no conclusions about it' }
    : {}),
  habits,
  patterns: patterns.map((pattern) => pattern.text),
  planned: planned.map(({ notes: _, done, ...item }) => ({
    ...item,
    done: done || null,
  })),
  areas,
  goals: openGoals(goals),
  todos: openTodos(todos),
  lettingGo: quits.map((quit) => ({
    id: quit.id,
    name: quit.name,
    why: quit.reason,
    insteadIWill: quit.plan,
    daysSinceLastTime: quit.daysFree,
    lastDays: `${quit.recent.free} of ${quit.recent.days} without`,
    triggers: quit.triggers.map(({ name: trigger }) => trigger),
    hardest: quit.hardest,
  })),
});

const openGoals = (goals: Goals['goals']) =>
  goals
    .filter(({ done }) => !done)
    .slice(0, MOST_GOALS)
    .map((row) => ({
      id: row.id,
      title: row.title,
      term: row.term,
      partOf: row.goalId,
      area: row.area,
      by: row.day,
      why: row.why?.slice(0, 200),
      steps: `${row.stepsDone} of ${row.steps} done`,
    }));

/** Today so far, and what there is to tick off or change on it. */
export const todaySoFar = (
  routines: ResultOf<RoutineService['getFor']>,
  logs: ResultOf<RoutineService['logs']>,
  water: { ml: number }[],
) => ({
  waterMl: water[0]?.ml ?? 0,
  routines: routines.map(({ id, name, startTime, steps }) => {
    const done = logs.find(({ routineId }) => routineId === id)?.done ?? [];
    return {
      id,
      name,
      at: startTime,
      done: `${done.length} of ${steps.length}`,
    };
  }),
});

/** What things are called, with the ids to use them. */
export const namesOf = (
  friends: ResultOf<FriendService['getNames']>,
  lists: ResultOf<IdeaService['getOwnLists']>,
  { rhythm }: Settings,
) => ({
  friends,
  lists: lists.map(({ id, name }) => ({ id, name })),
  meals: rhythm.anchors,
});

/** Most important first. */
const openTodos = (todos: Goals['todos']) =>
  todos
    .filter(({ done }) => !done)
    .slice(0, MOST_TODOS)
    .map((row) => ({
      id: row.id,
      title: row.title,
      goalId: row.goalId,
      term: row.term,
      area: row.area,
      by: row.day,
      remindAt: row.time,
    }));
