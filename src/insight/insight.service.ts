import { Injectable } from '@nestjs/common';
import {
  addDays,
  dayRange,
  hoursBetween,
  isWeekend,
  today,
  weekStart,
} from '../common/dates';
import { CheckinService } from '../checkin/checkin.service';
import { FriendService } from '../friend/friend.service';
import { HabitService, type HabitWithCounts } from '../habit/habit.service';
import { isPaused, weekProgress } from '../habit/habit.rules';
import { QuitService } from '../quit/quit.service';
import { MealService } from '../meal/meal.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { WorkoutService } from '../workout/workout.service';
import { goalLines } from './goal-lines';
import { type Rhythm, type Settings } from '../drizzle/schema.types';
import {
  consistencyScore,
  type DayFacts,
  findInsights,
  onTime,
  sleepConsistency,
} from './insight.rules';

const EVER = '1000-01-01';
const INSIGHT_DAYS = 60;
const TREND_WEEKS = 8;

/** The target of the night that ends on this day. */
export const rhythmFor = (settings: Settings, day: string): Rhythm =>
  isWeekend(day) ? settings.rhythm.weekend : settings.rhythm.workday;

const mean = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

@Injectable()
export class InsightService {
  constructor(
    private readonly users: UserService,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly checkins: CheckinService,
    private readonly meals: MealService,
    private readonly workouts: WorkoutService,
    private readonly friends: FriendService,
    private readonly quits: QuitService,
  ) {}

  /** What's known about each day, without the paused ones. */
  async facts(userId: number, from: string, to: string) {
    const [settings, moods, nights, meals, workouts, hangouts, routineLogs] =
      await Promise.all([
        this.users.getSettings(userId),
        this.checkins.getRange(userId, from, to),
        this.checkins.getSleep(userId, from, to),
        this.meals.getRange(userId, from, to),
        this.workouts.getRange(userId, from, to),
        this.friends.getHangouts(userId, from, to),
        this.routines.logs(userId, from, to),
      ]);
    const days = dayRange(from, to)
      .filter((day) => !isPaused(settings.pauses, day))
      .map((day): DayFacts => {
        const of = <T extends { day: string }>(rows: T[]) =>
          rows.filter((row) => row.day === day);
        const [night] = of(nights);
        const eaten = of(meals);
        return {
          day,
          mood: mean(of(moods).map(({ mood }) => mood)),
          energy: mean(
            of(moods)
              .map(({ energy }) => energy)
              .filter((energy) => energy !== null),
          ),
          sleepHours:
            night?.bedtime && night.wakeTime
              ? hoursBetween(night.bedtime, night.wakeTime)
              : null,
          workout: of(workouts).length > 0,
          hangout: of(hangouts).length > 0,
          breakfast: eaten.length
            ? eaten.some(({ kind }) => kind === 'breakfast')
            : null,
          routines: routineLogs.length
            ? of(routineLogs).some(({ completedAt }) => completedAt !== null)
            : null,
          wakeOnTime: onTime(night?.wakeTime, rhythmFor(settings, day).wake),
        };
      });
    return {
      days,
      // Garmin's workouts stay between you and the app, so not to an AI
      hasGarmin: workouts.some(({ fromGarmin }) => fromGarmin),
    };
  }

  /**
   * Everything tracked next to its goal, for the chart; without what comes
   * from Garmin `forAi`.
   */
  async goalLines(userId: number, from: string, to: string, forAi = false) {
    const [
      settings,
      habits,
      routines,
      routineLogs,
      moods,
      nights,
      meals,
      water,
      workouts,
      friends,
      hangouts,
      quits,
    ] = await Promise.all([
      this.users.getSettings(userId),
      this.habits.withCounts(userId, from, to),
      this.routines.getAll(userId),
      // Since the start: when something began, or was last
      this.routines.logs(userId, EVER, to),
      this.checkins.getRange(userId, from, to),
      this.checkins.getSleep(userId, from, to),
      this.meals.getRange(userId, from, to),
      this.meals.getWater(userId, from, to),
      this.workouts.getRange(userId, EVER, to),
      this.friends.getActive(userId),
      this.friends.getHangouts(userId, EVER, to),
      this.quits.getActive(userId),
    ]);
    const slips = await Promise.all(
      quits.map(async ({ id, startDay }) => ({
        startDay,
        slips: (await this.quits.getOne(userId, id)).logs
          .filter(({ kind }) => kind === 'slip')
          .map(({ day }) => day),
      })),
    );
    const hidden = forAi && workouts.some(({ fromGarmin }) => fromGarmin);
    return goalLines(
      {
        habits: habits.filter(({ sport }) => !(hidden && sport)),
        routines,
        routineLogs,
        moods,
        nights,
        meals,
        water,
        workouts: hidden ? [] : workouts,
        friends,
        hangouts,
        quits: slips,
      },
      {
        waterMl: settings.targets.waterMl,
        sportMinutes: settings.targets.sportMinutes,
        rhythm: (day) => rhythmFor(settings, day),
        isPaused: (day) => isPaused(settings.pauses, day),
      },
      from,
      to,
      today(),
    );
  }

  /** The patterns in the last two months. */
  async insights(userId: number, forAi = false) {
    const { days, hasGarmin } = await this.facts(
      userId,
      addDays(today(), 1 - INSIGHT_DAYS),
      today(),
    );
    return findInsights(days).filter(
      ({ key }) => !(forAi && hasGarmin && key.startsWith('workout')),
    );
  }

  /** The week's score and the ones before it. */
  async consistency(userId: number, forAi = false) {
    const thisWeek = weekStart(today());
    const from = addDays(thisWeek, -7 * (TREND_WEEKS - 1));
    // Today isn't over yet
    const until = addDays(today(), -1);
    const [settings, all, nights, routines, logs, workouts] = await Promise.all(
      [
        this.users.getSettings(userId),
        this.habits.withCounts(userId, from, addDays(thisWeek, 6)),
        this.checkins.getSleep(userId, from, today()),
        this.routines.getAll(userId),
        this.routines.logs(userId, from, today()),
        this.workouts.getRange(userId, from, today()),
      ],
    );
    // Habits done by a workout say something about Garmin's data too
    const hidden = forAi && workouts.some(({ fromGarmin }) => fromGarmin);
    const habits = all.filter(({ sport }) => !(hidden && sport));
    const weeks = Array.from({ length: TREND_WEEKS }, (_, index) => {
      const start = addDays(from, index * 7);
      const end = addDays(start, 6);
      const habitShare = this.habitShare(habits, settings, start, until);
      const sleep = sleepConsistency(
        nights
          .filter(
            ({ day }) =>
              day >= start && day <= end && !isPaused(settings.pauses, day),
          )
          .map((night) => ({
            bedtime: night.bedtime,
            wakeTime: night.wakeTime,
            target: rhythmFor(settings, night.day),
          })),
      );
      const routineShare = this.routineShare(
        routines.map(({ id }) => id),
        logs,
        settings,
        start,
        until < end ? until : end,
      );
      return {
        start,
        score: consistencyScore([habitShare, sleep, routineShare]),
        habits: percent(habitShare),
        sleep: percent(sleep),
        routines: percent(routineShare),
      };
    });
    return { current: weeks[weeks.length - 1], weeks };
  }

  private habitShare(
    habits: HabitWithCounts[],
    { pauses }: Settings,
    start: string,
    until: string,
  ): number | null {
    let done = 0;
    let due = 0;
    for (const habit of habits) {
      const week = weekProgress(habit, habit.counts, pauses, start, until);
      done += Math.min(week.done, week.soFar);
      due += week.soFar;
    }
    return due ? done / due : null;
  }

  // From the first time a routine was done: before that it wasn't one yet
  private routineShare(
    ids: number[],
    logs: { routineId: number; day: string; completedAt: string | null }[],
    { pauses }: Settings,
    start: string,
    end: string,
  ): number | null {
    let done = 0;
    let due = 0;
    for (const id of ids) {
      const own = logs.filter(
        (log) => log.routineId === id && log.completedAt !== null,
      );
      const first = own.map(({ day }) => day).sort()[0];
      if (!first) continue;
      const days = dayRange(start, end).filter(
        (day) => day >= first && !isPaused(pauses, day),
      );
      due += days.length;
      done += own.filter(({ day }) => days.includes(day)).length;
    }
    return due ? done / due : null;
  }
}

const percent = (share: number | null) =>
  share === null ? null : Math.round(share * 100);
