import { type CheckinService } from '../checkin/checkin.service';
import { addDays, dayRange, formatDay, weekStart } from '../common/dates';
import { type ChatData, type Settings } from '../drizzle/schema.types';
import { type GoalService } from '../goal/goal.service';
import { missedInARow, weekProgress } from '../habit/habit.rules';
import { type HabitService } from '../habit/habit.service';
import { type InsightService } from '../insight/insight.service';
import { type PlannerService } from '../planner/planner.service';
import { type QuitService } from '../quit/quit.service';
import { type ResultOf } from '../types/result-of';
import { aboutThem } from './about-them';
import { type Guide } from './answers';
import { type howItGoes } from './how-it-goes';

// What the assistant gets to see while chatting. Nothing from Strava (its API
// agreement): with workouts from there, neither the habits they complete

const MOST_GOALS = 30;
const MOST_TODOS = 40;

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
export const changesIn = (history: { data: ChatData }[]) =>
  history.flatMap(({ data }) =>
    (data.actions ?? []).map(({ title, state, step }) => ({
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
    body,
    steps: steps.map((step) => step.text),
    tags,
    helped: helped === null ? null : Math.round(helped * 10) / 10,
    uses,
  }));

export const habitsThisWeek = (
  habits: ResultOf<HabitService['withCounts']>,
  { pauses }: Settings,
  day: string,
  hasStrava: boolean,
) =>
  habits
    .filter(({ sport }) => !(hasStrava && sport))
    .map((habit) => {
      const { id, name, frequency, counts } = habit;
      const week = weekStart(day);
      const { done, goal } = weekProgress(habit, counts, pauses, week, day);
      return {
        id,
        name,
        thisWeek: `${done} of ${goal}`,
        // Days it was due, or weeks for a number of times a week
        skippedIn: frequency === 'weekly' ? 'weeks' : 'days',
        skippedInARow: missedInARow(habit, counts, pauses, addDays(day, -1)),
      };
    });

export const recently = ({
  lately,
  moods,
  nights,
  facts: { days, hasStrava },
  habits,
  patterns,
  planned,
  goals: { areas, goals, todos },
  quits,
}: {
  lately: ReturnType<typeof howItGoes>;
  moods: ResultOf<CheckinService['getRange']>;
  nights: ResultOf<CheckinService['getSleep']>;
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
    wakeTime: night.wakeTime,
    rested: night.rested,
  })),
  days: days.map(({ day, breakfast, hangout, workout }) => ({
    day,
    breakfast: breakfast ?? 'no meals logged',
    sawFriends: hangout,
    ...(hasStrava ? {} : { moved: workout }),
  })),
  ...(hasStrava
    ? { sport: 'Kept out of your sight: draw no conclusions about it' }
    : {}),
  habits,
  patterns: patterns.map((pattern) => pattern.text),
  planned: planned.map(({ notes: _, ...item }) => item),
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
