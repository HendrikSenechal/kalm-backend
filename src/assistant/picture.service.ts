import { Injectable } from '@nestjs/common';
import { and, eq, gte } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { GOAL_TERMS, type GoalTerm } from '../common/enums';
import { sportMinutes } from '../common/sport';
import { chatMessage, type MovedRoutine } from '../drizzle/schema';
import {
  addDays,
  dayRange,
  formatDay,
  localNow,
  today,
  weekday,
  weekStart,
} from '../common/dates';
import { JournalService } from '../journal/journal.service';
import { CheckinService } from '../checkin/checkin.service';
import { toSee } from '../friend/friend.rules';
import { FriendService } from '../friend/friend.service';
import { GoalService } from '../goal/goal.service';
import { GuideService } from '../guide/guide.service';
import {
  isDue,
  isPaused,
  missedInARow,
  weekProgress,
} from '../habit/habit.rules';
import { HabitService } from '../habit/habit.service';
import { InsightService, rhythmFor } from '../insight/insight.service';
import { MealService } from '../meal/meal.service';
import { anchorsOn } from '../planner/anchors';
import { PlannerService } from '../planner/planner.service';
import { QuitService } from '../quit/quit.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { WorkoutService } from '../workout/workout.service';
import { aboutThem } from './about-them';
import { draftDays, mondays } from './draft-days';
import { hardMoment, LONG_AGO, needsOf } from './needs';
import { howItGoes, WEEKS_BACK } from './how-it-goes';
import { endOf, minutesAway, type Taken, untilMidnight } from './plan-days';
import { aroundShift, type Shifted, shiftRoutines } from './shift-routines';

const DAYS_BACK = WEEKS_BACK * 7;
// A week says enough from Thursday on; before that, the last whole one does
const ENOUGH_OF_WEEK = 3;
const NOTE_LENGTH = 400;
const MEAL = 30;
// When they didn't say
const WAKE = '08:00';
const BED = '23:00';

// What has to be there first
const byTerm = (a: { term: GoalTerm }, b: { term: GoalTerm }) =>
  GOAL_TERMS.indexOf(a.term) - GOAL_TERMS.indexOf(b.term);
const on = <T extends { day: string }>(rows: T[], day: string) =>
  rows.filter((row) => row.day === day);

/**
 * What the assistant needs to know to plan for you: how it goes lately, and
 * the last four weeks from the journal and everything you track. Nothing from
 * Strava: its agreement doesn't allow it to go to an AI.
 */
@Injectable()
export class PictureService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly users: UserService,
    private readonly insight: InsightService,
    private readonly checkins: CheckinService,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly planner: PlannerService,
    private readonly quits: QuitService,
    private readonly friends: FriendService,
    private readonly meals: MealService,
    private readonly workouts: WorkoutService,
    private readonly goals: GoalService,
    private readonly guide: GuideService,
    private readonly journal: JournalService,
  ) {}

  /** This week next to the ones before it. */
  async lately(userId: number) {
    const day = today();
    const from = addDays(day, 1 - DAYS_BACK);
    const [{ days }, { weeks }, helpAsked, urges] = await Promise.all([
      this.insight.facts(userId, from, day),
      this.insight.consistency(userId, true),
      this.helpAsked(userId, from),
      this.urges(userId, from),
    ]);
    const done = weekday(day) > ENOUGH_OF_WEEK ? weeks : weeks.slice(0, -1);
    return howItGoes(
      {
        days,
        scores: done
          .slice(-WEEKS_BACK)
          .map(({ score }) => score)
          .filter((score) => score !== null),
        helpAsked,
        urges: urges.map((urge) => urge.day),
      },
      day,
    );
  }

  /** The draft of these days again, to save it. */
  async draft(userId: number, from: string, to: string, except: number[]) {
    const { draft, larger, shifted } = await this.known(
      userId,
      from,
      to,
      except,
    );
    return { draft, larger, shifted };
  }

  async forPlanning(
    userId: number,
    from: string,
    to: string,
    except: number[] = [],
  ) {
    return (await this.known(userId, from, to, except)).picture;
  }

  /** Everything to plan these days with. */
  private async known(
    userId: number,
    from: string,
    to: string,
    // What it planned itself before and does over
    except: number[] = [],
  ) {
    const day = today();
    const start = addDays(day, 1 - DAYS_BACK);
    const shifted = await this.shifted(userId, from, to, except);
    const shiftedOn = (date: string) =>
      shifted.find((one) => one.day === date)!;
    const [
      settings,
      lately,
      { days: facts, hasStrava },
      checkins,
      nights,
      dayPlans,
      entries,
      meals,
      workouts,
      hangouts,
      friends,
      urges,
      habits,
      routines,
      logs,
      before,
      { items: all, events, anchorDays },
      { goals, todos },
      guide,
      { taken, there, now },
    ] = await Promise.all([
      this.users.getSettings(userId),
      this.lately(userId),
      this.insight.facts(userId, start, day),
      this.checkins.getRange(userId, start, day),
      this.checkins.getSleep(userId, start, day),
      this.checkins.getDayPlans(userId, start, to),
      this.journal.getRange(userId, start, day),
      this.meals.getRange(userId, start, day),
      this.workouts.getRange(userId, start, day),
      this.friends.getHangouts(userId, start, to),
      this.friends.getActive(userId),
      this.urges(userId, start),
      this.habits.withCounts(
        userId,
        addDays(weekStart(day), -7 * WEEKS_BACK),
        to,
      ),
      this.routines.getAll(userId),
      this.routines.logs(userId, start, day),
      this.planner.getOwn(userId, start, addDays(day, -1)),
      this.planner.getRange(userId, from, to),
      this.goals.getCurrent(userId),
      this.guide.getAll(userId),
      this.taken(userId, from, to, except, shifted),
    ]);
    const items = all.filter(({ id }) => !except.includes(id));
    const shown = habits.filter(({ sport }) => !(hasStrava && sport));
    const weeks = Array.from({ length: WEEKS_BACK }, (_, index) =>
      addDays(weekStart(day), -7 * (index + 1)),
    );
    const weekAgo = addDays(day, -6);
    const finished = (id: number, inWeek: boolean) =>
      logs.filter(
        (log) =>
          log.routineId === id &&
          log.completedAt &&
          log.day >= weekAgo === inWeek,
      ).length;
    const open = todos.filter(({ done }) => !done);
    const isPlanned = (title: string) =>
      items.some((item) => item.title.toLowerCase() === title.toLowerCase());
    const isHard = lately.state === 'struggling' || lately.state === 'wobbly';
    const skipsBreakfast =
      facts.filter((fact) => fact.day >= weekAgo && fact.breakfast === false)
        .length >= 3;
    const needs = needsOf({
      urges,
      friends: toSee(friends),
      nights: nights
        .filter((night) => night.day >= weekAgo)
        .map((night) => ({
          bedtime: night.bedtime,
          target: rhythmFor(settings, night.day).bed,
        })),
      breakfasts: facts
        .filter((fact) => fact.day >= weekAgo)
        .map(({ breakfast }) => breakfast),
      habits: shown.map((habit) => ({
        name: habit.name,
        weekly: habit.frequency === 'weekly',
        missedInARow: missedInARow(
          habit,
          habit.counts,
          settings.pauses,
          addDays(day, -1),
        ),
      })),
      routines: routines.map(({ id, name }) => ({
        name,
        lastWeek: finished(id, true),
        weeksBefore: finished(id, false) / (WEEKS_BACK - 1),
      })),
      due: [...open, ...goals.filter(({ done }) => !done)]
        .flatMap(({ title, day: by }) =>
          by && by <= to && !isPlanned(title) ? [{ title, day: by }] : [],
        )
        .toSorted((a, b) => a.day.localeCompare(b.day))
        .slice(0, 5),
      matters: goals
        .filter(({ done, term }) => !done && term !== 'long')
        .toSorted(byTerm)
        .map(({ title }) => title),
      helped: guide
        .filter(({ helped }) => helped !== null && helped >= 3)
        .toSorted((a, b) => b.helped! - a.helped!)
        .map(({ title }) => title),
      hard: isHard,
    });
    const doneThisWeek = (habit: (typeof habits)[number]) =>
      weekProgress(habit, habit.counts, settings.pauses, weekStart(day), day)
        .done;
    const draft = draftDays({
      days: dayRange(from, to).map((date) => {
        const { bed, wake } = shiftedOn(date);
        return {
          day: date,
          wake,
          bed,
          from: date === now.slice(0, 10) ? now.slice(11) : null,
          busy: [
            ...on(taken, date),
            ...anchorsOn(settings.rhythm.anchors, anchorDays, date).map(
              ({ name, time }) => ({
                from: time,
                to: endOf(time, null, MEAL),
                what: name,
              }),
            ),
          ],
          away: on(events, date).reduce(
            (sum, event) => sum + minutesAway(event),
            0,
          ),
          titles: on(there, date).map(({ title }) => title),
          paused: isPaused(settings.pauses, date),
        };
      }),
      windDown: settings.rhythm.windDown,
      state: lately.state,
      habits: shown
        // A routine has its own time, and glasses of water none
        .filter(
          ({ routineId, target, name }) =>
            !routineId &&
            target === 1 &&
            !routines.some((routine) => routine.name === name),
        )
        .map((habit) => ({
          name: habit.name,
          when: habit.timeOfDay,
          sport: Boolean(habit.sport),
          minutes: sportMinutes(
            `${habit.name} ${habit.sport ?? ''}`,
            settings.week.sports,
          ),
          days:
            habit.frequency === 'weekly'
              ? []
              : dayRange(from, to).filter((date) =>
                  isDue(habit, date, habit.counts),
                ),
          timesLeft:
            habit.frequency === 'weekly'
              ? Object.fromEntries(
                  mondays(from, to).map((week) => [
                    week,
                    Math.max(
                      0,
                      habit.every -
                        (week === weekStart(day) ? doneThisWeek(habit) : 0),
                    ),
                  ]),
                )
              : null,
        })),
      tasks: [
        ...open.map(({ title, day: by, goalId }) => ({
          title,
          by,
          once: goalId === null,
        })),
        // A goal with to-dos or smaller goals is worked on through those
        ...goals
          .filter(
            ({ id, done }) =>
              !done &&
              ![...open, ...goals.filter((one) => !one.done)].some(
                ({ goalId }) => goalId === id,
              ),
          )
          .toSorted(byTerm)
          .map(({ title, day: by }) => ({ title, by, once: false })),
      ],
      friends: toSee(friends)
        .filter(
          ({ overdue, daysAgo }) =>
            (overdue !== null && overdue >= 0) ||
            (daysAgo !== null && daysAgo >= LONG_AGO),
        )
        .map(({ name }) => name),
      unwind: settings.week.unwind,
      breakfast: skipsBreakfast,
      hardMoment: hardMoment(urges.map(({ time }) => time)),
    });
    const picture = {
      needs,
      // Full days already: the assistant makes them personal
      draft: dayRange(from, to).map((date) => ({
        day: `${formatDay(date).slice(0, 3)} ${date}`,
        blocks: on(draft, date).map(
          ({ id, startTime, endTime, title, kind }) => ({
            id,
            time: `${startTime} to ${endTime}`,
            title,
            kind,
          }),
        ),
      })),
      lately,
      goalText: settings.goalText,
      rhythm: {
        workday: settings.rhythm.workday,
        weekend: settings.rhythm.weekend,
        fixedMoments: settings.rhythm.anchors,
      },
      pauses: settings.pauses,
      toPlan: dayRange(from, to).map((date) => ({
        day: `${formatDay(date).slice(0, 3)} ${date}`,
        wake: shiftedOn(date).wake,
        bed: shiftedOn(date).bed,
        // Moved by the app already where work or a late night asks for it
        routines: routines.map(({ id, name, startTime }) => {
          const at = shiftedOn(date).times.get(id);
          return `${name}: ${at ?? 'no set time'}${at === startTime ? '' : ', moved for this day'}`;
        }),
        // Not at the time in fixedMoments
        movedMoments: on(anchorDays, date).map(
          ({ name, startTime }) => `${name}: ${startTime}`,
        ),
        planned: on(items, date).map((item) => ({
          id: item.id,
          title: item.title,
          from: item.startTime,
          to: item.endTime,
          done: item.done,
        })),
        calendarBusy: on(events, date).map(
          ({ calendar, startTime, endTime }) =>
            `${calendar}: ${startTime ? `${startTime} to ${endTime ?? '?'}` : 'something all day'}`,
        ),
        habitsDue: shown
          .filter(
            (habit) =>
              habit.frequency !== 'weekly' && isDue(habit, date, habit.counts),
          )
          .map(({ name }) => name),
        priorities: on(dayPlans, date).flatMap(({ priorities }) =>
          priorities.map(({ text }) => text),
        ),
      })),
      routines: routines.map((routine) => ({
        name: routine.name,
        timeOfDay: routine.timeOfDay,
        usualTime: routine.startTime,
        minutes: minutesOf(routine),
        steps: routine.steps.map(({ name }) => name),
        finished: `${logs.filter(({ routineId, completedAt }) => routineId === routine.id && completedAt).length} of the last ${DAYS_BACK} days`,
      })),
      habits: shown.map((habit) => {
        const progress = weeks.map((week) =>
          weekProgress(habit, habit.counts, settings.pauses, week, day),
        );
        const sum = (key: 'done' | 'goal') =>
          progress.reduce((total, week) => total + week[key], 0);
        return {
          name: habit.name,
          when: habit.timeOfDay,
          ...(habit.frequency === 'weekly' && { timesAWeek: habit.every }),
          lastFourWeeks: `${sum('done')} of ${sum('goal')}`,
        };
      }),
      // What came of plans before: how full a day can be
      plannedBefore: `${before.filter(({ done }) => done).length} of ${before.length} ticked off`,
      friends: friends.map((friend) => ({
        name: friend.name,
        lastInTouchDaysAgo: friend.daysAgo,
        wantsToSeeEveryDays: friend.everyDays,
        onlyMetWithGroup: friend.withGroup ? friend.group : null,
        feltAfter: friend.feeling,
        birthdayInDays: friend.birthdayIn,
      })),
      urges: urges.map(({ about, day: d, time, kind, triggers, note }) => ({
        about,
        when: `${formatDay(d).slice(0, 3)} ${d} ${time}`,
        kind,
        triggers,
        note: note?.slice(0, NOTE_LENGTH),
      })),
      lastFourWeeks: byDay({
        from: start,
        to: day,
        checkins,
        nights,
        entries,
        meals,
        workouts: hasStrava ? [] : workouts,
        hangouts,
      }).map(({ known }) => known),
      ...(hasStrava && {
        sport: 'Kept out of your sight: draw no conclusions about it',
      }),
    };
    return {
      picture,
      draft,
      shifted,
      // What the blocks of work are about
      larger: goals
        .filter(({ done }) => !done)
        .map(({ title, day: by, why, id }) => ({
          title,
          by,
          why: why?.slice(0, NOTE_LENGTH),
          todos: open
            .filter(({ goalId }) => goalId === id)
            .map((row) => row.title),
        })),
    };
  }

  /** A week to look back on, with the ones before to compare it with. */
  async forReport(userId: number, from: string, week: string, end: string) {
    const [
      settings,
      checkins,
      nights,
      entries,
      meals,
      workouts,
      hangouts,
      urges,
      habits,
      routines,
      logs,
      planned,
      { goals, todos },
      guide,
      { hasStrava },
      friends,
    ] = await Promise.all([
      this.users.getSettings(userId),
      this.checkins.getRange(userId, from, end),
      this.checkins.getSleep(userId, from, end),
      this.journal.getRange(userId, from, end),
      this.meals.getRange(userId, from, end),
      this.workouts.getRange(userId, from, end),
      this.friends.getHangouts(userId, from, end),
      this.urges(userId, from),
      this.habits.withCounts(userId, from, addDays(week, 6)),
      this.routines.getAll(userId),
      this.routines.logs(userId, from, end),
      this.planner.getOwn(userId, week, end),
      this.goals.getAll(userId),
      this.guide.getAll(userId),
      this.insight.facts(userId, from, end),
      this.friends.getActive(userId),
    ]);
    // Today isn't over yet
    const last = end === today() ? addDays(end, -1) : end;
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
        habits: habits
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
        routines: routines.map(({ id, name, startTime }) => ({
          name,
          startTime,
          finishedOnDays: inWeek(logs).filter(
            ({ routineId, completedAt }) => routineId === id && completedAt,
          ).length,
        })),
        urges: urges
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
          ...planned.filter(({ done }) => done),
        ].map(({ title }) => title),
        // Their own methods and insights, to advise with
        guideBook: guide.slice(0, 40).map((entry) => ({
          type: entry.type,
          title: entry.title,
          body: entry.body?.slice(0, NOTE_LENGTH),
          steps: entry.steps.map((step) => step.text),
          helped: entry.helped && Math.round(entry.helped * 10) / 10,
        })),
        friends: friends.map((friend) => ({
          name: friend.name,
          lastInTouchDaysAgo: friend.daysAgo,
          wantsToSeeEveryDays: friend.everyDays,
          onlyMetWithGroup: friend.withGroup ? friend.group : null,
        })),
        openGoals: goals.filter(({ done }) => !done).map(({ title }) => title),
        openTodos: todos
          .filter(({ done }) => !done)
          .slice(0, 20)
          .map(({ title, day: by }) => ({ title, by })),
        ...(hasStrava && {
          sport: 'Kept out of your sight: draw no conclusions about it',
        }),
      },
      days: byDay({
        from,
        to: end,
        checkins,
        nights,
        entries,
        meals,
        workouts: hasStrava ? [] : workouts,
        hangouts,
      }),
    };
  }

  /**
   * When the routines, waking and bed would be on these days, around work and
   * late nights. With the day before and after, as those can change with it.
   */
  async shifted(
    userId: number,
    from: string,
    to: string,
    except: number[],
  ): Promise<Shifted[]> {
    const [start, end] = [addDays(from, -1), addDays(to, 1)];
    const [settings, { items, events, routineDays, anchorDays }, routines] =
      await Promise.all([
        this.users.getSettings(userId),
        this.planner.getRange(userId, start, end),
        this.routines.getAll(userId),
      ]);
    const own = items
      .filter(({ id }) => !except.includes(id))
      .map((item) => ({ ...item, away: false }));
    return shiftRoutines(
      dayRange(start, end).map((day) => ({
        day,
        wake: rhythmFor(settings, day).wake ?? WAKE,
        // The night after it, so tomorrow's
        bed: rhythmFor(settings, addDays(day, 1)).bed ?? BED,
        routines: routines.map((routine) => ({
          id: routine.id,
          timeOfDay: routine.timeOfDay,
          usual: routine.startTime,
          minutes: minutesOf(routine),
          chosen: routineDays.find(
            (row) =>
              row.chosen && row.day === day && row.routineId === routine.id,
          )?.startTime,
        })),
        meals: anchorsOn(settings.rhythm.anchors, anchorDays, day).map(
          ({ time }) => ({
            startTime: time,
            endTime: null,
            away: false,
          }),
        ),
        fixed: [
          ...on(own, day),
          ...on(events, day).map((event) => ({ ...event, away: true })),
        ].flatMap(({ startTime, endTime, away }) =>
          startTime ? [{ startTime, endTime: endTime ?? null, away }] : [],
        ),
      })),
    );
  }

  /** The routines that get another time than they have on that day now. */
  async routinesToMove(
    userId: number,
    shifted: Shifted[],
    from: string,
    to: string,
    now: string,
  ) {
    const [start, end] = [addDays(from, -1), addDays(to, 1)];
    const [routines, days, logs] = await Promise.all([
      this.routines.getAll(userId),
      this.routines.getDays(userId, start, end),
      this.routines.logs(userId, start, end),
    ]);
    const moved = new Map<
      string,
      (MovedRoutine & {
        from: string | null;
        now: string;
        usual: string | null;
      })[]
    >();
    for (const { day, times } of shifted) {
      const rows = routines.flatMap((routine) => {
        const { id, name: title, startTime: usual, timeOfDay } = routine;
        const own = days.find((row) => row.day === day && row.routineId === id);
        const before = own?.startTime ?? usual;
        const at = times.get(id) ?? null;
        if (own?.chosen || at === before) return [];
        // Around the days they asked for, only the night in between
        if (day < from && timeOfDay !== 'evening') return [];
        if (day > to && timeOfDay !== 'morning') return [];
        // Too late to change, or done
        const isOver = (time: string | null) =>
          time !== null && `${day} ${time}` < now;
        if (day < now.slice(0, 10) || isOver(before) || isOver(at)) return [];
        if (
          logs.some(
            (log) => log.day === day && log.routineId === id && log.completedAt,
          )
        ) {
          return [];
        }
        return [
          {
            id,
            title,
            startTime: at === usual ? null : at,
            was: own ? { startTime: own.startTime, chosen: own.chosen } : null,
            from: before,
            now: at ?? 'no set time',
            // Back at it: nothing to add
            usual: at === usual ? null : usual,
          },
        ];
      });
      if (rows.length) moved.set(day, rows);
    }
    return moved;
  }

  /**
   * What's spoken for on these days: yours, your calendars' and the routines,
   * at their times in `shifted` or else as they are now.
   */
  async taken(
    userId: number,
    from: string,
    to: string,
    except: number[],
    shifted: Shifted[] = [],
  ) {
    const [{ items, events, routineDays }, routines] = await Promise.all([
      this.planner.getRange(userId, from, to),
      this.routines.getAll(userId),
    ]);
    const timed = dayRange(from, to).flatMap((day) =>
      routines.flatMap((routine) => {
        const plan = shifted.find((one) => one.day === day);
        const time = plan
          ? plan.times.get(routine.id)
          : (routineDays.find(
              (row) => row.day === day && row.routineId === routine.id,
            )?.startTime ?? routine.startTime);
        return time ? [{ day, time, routine }] : [];
      }),
    );
    const own = items.filter(({ id }) => !except.includes(id));
    const taken: Taken[] = [
      ...[
        ...own.map((item) => ({
          ...item,
          endTime: untilMidnight(item),
          away: false,
        })),
        ...events.map((event) => ({
          ...event,
          title: event.calendar,
          away: true,
        })),
      ].flatMap(({ day, startTime, endTime, title, away }) =>
        startTime
          ? [
              {
                day,
                ...(away
                  ? aroundShift(startTime, endTime ?? endOf(startTime, null))
                  : { from: startTime, to: endOf(startTime, endTime) }),
                what: title,
              },
            ]
          : [],
      ),
      // Up earlier or later than usual: nothing in the night
      ...shifted.flatMap(({ day, from: start }) =>
        start && day >= from && day <= to
          ? [{ day, from: '00:00', to: start, what: 'sleep' }]
          : [],
      ),
      ...timed.map(({ day, time, routine }) => ({
        day,
        from: time,
        to: endOf(time, null, minutesOf(routine)),
        what: routine.name,
      })),
    ];
    // A routine with its own time is on every day already
    const there = [
      ...own.map(({ day, title }) => ({ day, title })),
      ...timed.map(({ day, routine }) => ({ day, title: routine.name })),
    ];
    return { taken, there, now: localNow() };
  }

  // An answer with something to do in it is one they asked help for
  private async helpAsked(userId: number, from: string): Promise<string[]> {
    const rows = await this.db
      .select({ at: chatMessage.createdAt, data: chatMessage.data })
      .from(chatMessage)
      .where(
        and(
          eq(chatMessage.userId, userId),
          eq(chatMessage.role, 'assistant'),
          gte(chatMessage.createdAt, `${from} 00:00:00`),
        ),
      );
    return rows
      .filter(({ data }) => data.suggestions?.length || data.crisis)
      .map(({ at }) =>
        localNow(new Date(`${at.replace(' ', 'T')}Z`)).slice(0, 10),
      );
  }

  private async urges(userId: number, from: string) {
    const active = await this.quits.getActive(userId);
    const all = await Promise.all(
      active.map(async ({ id, name }) =>
        (await this.quits.getOne(userId, id)).logs.map((log) => ({
          ...log,
          about: name,
        })),
      ),
    );
    return all.flat().filter(({ day }) => day >= from);
  }
}

type Rows<T extends (...args: never[]) => Promise<unknown[]>> = Awaited<
  ReturnType<T>
>;

/** The days with something on them: what's known, and what they wrote. */
function byDay({
  from,
  to,
  checkins,
  nights,
  entries,
  meals,
  workouts,
  hangouts,
}: {
  from: string;
  to: string;
  checkins: Rows<CheckinService['getRange']>;
  nights: Rows<CheckinService['getSleep']>;
  entries: Rows<JournalService['getRange']>;
  meals: Rows<MealService['getRange']>;
  workouts: Rows<WorkoutService['getRange']>;
  hangouts: Rows<FriendService['getHangouts']>;
}) {
  return dayRange(from, to).flatMap((date) => {
    const [night] = on(nights, date);
    const written = on(entries, date);
    const known = {
      moods: on(checkins, date).map((row) => ({
        at: row.time,
        mood: row.mood,
        energy: row.energy ?? undefined,
        tags: row.tags.length ? row.tags : undefined,
        note: row.note?.slice(0, NOTE_LENGTH),
      })),
      slept: night && [night.bedtime, night.wakeTime].join(' to '),
      rested: night?.rested ?? undefined,
      ate: on(meals, date).map(
        (row) => `${row.time} ${row.kind}: ${row.description.slice(0, 60)}`,
      ),
      moved: on(workouts, date).map(({ type, time }) =>
        [time, type].filter(Boolean).join(' '),
      ),
      saw: on(hangouts, date).map(({ friends: who, activity, feeling }) =>
        [
          who.map(({ name }) => name).join(', '),
          activity,
          feeling && `felt ${feeling} of 5`,
        ]
          .filter(Boolean)
          .join(', '),
      ),
      journal: written.map(
        ({ time, moment, text }) =>
          `${[time, moment !== 'other' && moment].filter(Boolean).join(' ')}: ${text.slice(0, NOTE_LENGTH)}`,
      ),
    };
    const filled = Object.entries(known).filter(([, value]) =>
      Array.isArray(value) ? value.length : value,
    );
    if (!filled.length) return [];
    return [
      {
        date,
        known: {
          day: `${formatDay(date).slice(0, 3)} ${date}`,
          ...Object.fromEntries(filled),
        },
        // Whole, to look for signs of danger
        written: [
          ...on(checkins, date).map(({ note }) => note),
          ...written.map(({ text }) => text),
        ].filter((text): text is string => Boolean(text)),
      },
    ];
  });
}

const minutesOf = ({ steps }: { steps: { minutes: number | null }[] }) =>
  steps.reduce((sum, { minutes }) => sum + (minutes ?? 0), 0) || 30;
