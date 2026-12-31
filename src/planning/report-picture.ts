import { addDays, formatDay } from '../common/dates';
import { weekProgress } from '../habit/habit.rules';
import { aboutThem } from './about-them';
import { byDay, NOTE_LENGTH } from './by-day';
import { type ReportData } from './picture.data';

const MOST_ENTRIES = 40;
const MOST_TODOS = 20;

/** A week to look back on, with the ones before to compare it with. */
export function reportPicture(data: ReportData, today: string) {
  const { from, week, end, settings, goals, todos, hasStrava } = data;
  // Today isn't over yet
  const last = end === today ? addDays(end, -1) : end;
  const inWeek = <T extends { day: string }>(rows: T[]) =>
    rows.filter(({ day }) => day >= week && day <= end);
  const isDoneInWeek = ({ doneDay }: { doneDay: string | null }) =>
    doneDay !== null && doneDay >= week && doneDay <= end;
  return {
    about: {
      whoTheyAre: aboutThem(settings.aboutMe, end),
      whatTheyWorkTowards: settings.goalText,
      rhythm: {
        workday: settings.rhythm.workday,
        weekend: settings.rhythm.weekend,
      },
      pauses: settings.pauses.filter(
        (pause) => pause.from <= end && (!pause.to || pause.to >= week),
      ),
      habits: data.habits
        .filter(({ sport }) => !(hasStrava && sport))
        .map((habit) => {
          const { done, soFar } = weekProgress(
            habit,
            habit.counts,
            settings.pauses,
            week,
            last,
          );
          return { name: habit.name, done, wasDue: soFar };
        }),
      routines: data.routines.map(({ id, name, startTime }) => ({
        name,
        startTime,
        finishedOnDays: inWeek(data.logs).filter(
          ({ routineId, completedAt }) => routineId === id && completedAt,
        ).length,
      })),
      urges: data.urges
        .filter(({ day }) => day <= end)
        .map(({ about, day, time, kind, triggers, note }) => ({
          about,
          when: `${formatDay(day)} ${time}`,
          thisWeek: day >= week,
          kind,
          triggers,
          note: note?.slice(0, NOTE_LENGTH),
        })),
      finished: [
        ...todos.filter(isDoneInWeek),
        ...goals.filter(isDoneInWeek),
        ...data.planned.filter(({ done }) => done),
      ].map(({ title }) => title),
      // Their own methods and insights, to advise with
      guideBook: data.guide.slice(0, MOST_ENTRIES).map((entry) => ({
        type: entry.type,
        title: entry.title,
        body: entry.body?.slice(0, NOTE_LENGTH),
        steps: entry.steps.map((step) => step.text),
        helped: entry.helped && Math.round(entry.helped * 10) / 10,
      })),
      friends: data.friends.map((friend) => ({
        name: friend.name,
        lastInTouchDaysAgo: friend.daysAgo,
        wantsToSeeEveryDays: friend.everyDays,
        onlyMetWithGroup: friend.withGroup ? friend.group : null,
      })),
      openGoals: goals.filter(({ done }) => !done).map(({ title }) => title),
      openTodos: todos
        .filter(({ done }) => !done)
        .slice(0, MOST_TODOS)
        .map(({ title, day: by }) => ({ title, by })),
      ...(hasStrava && {
        sport: 'Kept out of your sight: draw no conclusions about it',
      }),
    },
    days: byDay(from, end, {
      ...data,
      workouts: hasStrava ? [] : data.workouts,
    }),
  };
}
