import { Injectable } from '@nestjs/common';
import { type Settings } from '../drizzle/schema.types';
import { addDays, localNow, weekStart } from '../common/dates';
import { isLow, toneFor } from '../assistant/tone';
import { CheckinService } from '../checkin/checkin.service';
import { pathOf, toSee } from '../friend/friend.rules';
import { FriendService } from '../friend/friend.service';
import {
  isDone,
  isDue,
  isPaused,
  missedInARow,
  weekProgress,
} from '../habit/habit.rules';
import { GoalService } from '../goal/goal.service';
import { HabitService } from '../habit/habit.service';
import { rhythmFor } from '../insight/insight.service';
import { MealService } from '../meal/meal.service';
import { NotificationService } from '../notification/notification.service';
import { type AnchorDay, anchorsOn } from '../planner/anchors';
import { PlannerService } from '../planner/planner.service';
import { QuitService } from '../quit/quit.service';
import { habitNudge } from '../reminder/nudge';
import { RoutineService } from '../routine/routine.service';
import { type ResultOf } from '../types/result-of';
import { UserService } from '../user/user.service';
import { WorkoutService } from '../workout/workout.service';

const LOOK_BACK_DAYS = 37;
const FRIENDS_SHOWN = 3;
const BIRTHDAY_DAYS = 7;

const sum = (values: (number | null)[]) =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0);

type Friends = ResultOf<FriendService['getActive']>;

const dueHabits = (
  habits: ResultOf<HabitService['withCounts']>,
  { pauses }: Settings,
  day: string,
) =>
  habits
    .filter((habit) => isDue(habit, day, habit.counts))
    .map((habit) => ({
      id: habit.id,
      name: habit.name,
      icon: habit.icon,
      timeOfDay: habit.timeOfDay,
      target: habit.target,
      unit: habit.unit,
      sport: habit.sport,
      routineId: habit.routineId,
      count: habit.counts[day] ?? 0,
      done: isDone(habit, habit.counts, day),
      week: weekProgress(habit, habit.counts, pauses, weekStart(day), day),
      missed: missedInARow(habit, habit.counts, pauses, addDays(day, -1)),
    }));

const withLogs = (
  routines: ResultOf<RoutineService['getFor']>,
  logs: ResultOf<RoutineService['logs']>,
) =>
  routines.map((routine) => {
    const log = logs.find(({ routineId }) => routineId === routine.id);
    return {
      ...routine,
      done: log?.done ?? [],
      completedAt: log?.completedAt ?? null,
    };
  });

const eaten = (
  meals: ResultOf<MealService['getRange']>,
  water: { ml: number } | undefined,
  { targets }: Settings,
) => ({
  meals: meals.map(({ id, kind, description, kcal }) => ({
    id,
    kind,
    description,
    kcal,
  })),
  kcal: sum(meals.map((meal) => meal.kcal)),
  protein: sum(meals.map((meal) => meal.protein)),
  carbs: sum(meals.map((meal) => meal.carbs)),
  fat: sum(meals.map((meal) => meal.fat)),
  waterMl: water?.ml ?? 0,
  targets,
});

const friendsToSee = (friends: Friends) =>
  toSee(friends)
    .filter(({ overdue }) => overdue !== null && overdue >= 0)
    .slice(0, FRIENDS_SHOWN)
    .map((one) => ({
      id: one.id,
      name: one.name,
      daysAgo: one.daysAgo,
      path: pathOf(one),
    }));

const birthdaysSoon = (friends: Friends) =>
  friends
    .filter(
      ({ birthdayIn }) => birthdayIn !== null && birthdayIn <= BIRTHDAY_DAYS,
    )
    .map(({ id, name, birthdayIn }) => ({ id, name, birthdayIn }));

/** Everything on the Today screen, in one go. */
@Injectable()
export class TodayService {
  constructor(
    private readonly users: UserService,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly checkins: CheckinService,
    private readonly meals: MealService,
    private readonly workouts: WorkoutService,
    private readonly planner: PlannerService,
    private readonly friends: FriendService,
    private readonly goals: GoalService,
    private readonly quits: QuitService,
    private readonly notifications: NotificationService,
  ) {}

  async get(userId: number) {
    const now = localNow();
    const day = now.slice(0, 10);
    const week = weekStart(day);
    const [
      profile,
      habits,
      routines,
      logs,
      checkins,
      [sleep],
      plan,
      meals,
      [water],
      workouts,
      agenda,
      friends,
      { todos, goals },
      quits,
      message,
      lastMood,
    ] = await Promise.all([
      this.users.getProfile(userId),
      this.habits.withCounts(
        userId,
        addDays(week, -LOOK_BACK_DAYS),
        addDays(week, 6),
      ),
      this.routines.getFor(userId, day),
      this.routines.logs(userId, day, day),
      this.checkins.getRange(userId, day, day),
      this.checkins.getSleep(userId, day, day),
      this.checkins.getDayPlan(userId, day),
      this.meals.getRange(userId, day, day),
      this.meals.getWater(userId, day, day),
      this.workouts.getRange(userId, day, day),
      this.planner.getRange(userId, day, day),
      this.friends.getActive(userId),
      this.goals.getToday(userId, day),
      this.quits.getActive(userId, day),
      this.notifications.latestToday(userId),
      this.checkins.lastMood(userId),
    ]);
    const { settings } = profile;
    const paused = isPaused(settings.pauses, day);

    const due = dueHabits(habits, settings, day);

    return {
      day,
      name: profile.name,
      paused,
      checkins,
      sleep: sleep ?? null,
      plan,
      message: paused
        ? null
        : (message ?? this.message(due, lastMood, settings)),
      habits: due.map(({ missed: _, ...habit }) => habit),
      routines: withLogs(routines, logs),
      agenda,
      food: eaten(meals, water, settings),
      workouts,
      friends: friendsToSee(friends),
      birthdays: birthdaysSoon(friends),
      todos,
      goals,
      quits: quits.filter(({ onToday }) => onToday),
      next: this.nextAnchor(settings, routines, agenda.anchorDays, now),
    };
  }

  // Something to say when no notification did: made here, without AI
  private message(
    habits: { name: string; done: boolean; missed: number }[],
    lastMood: number | null,
    settings: Settings,
  ) {
    const say = (title: string, body: string, path: string) => ({
      id: null,
      title,
      body,
      path,
    });
    if (isLow(lastMood)) {
      return say(
        'Be gentle with yourself today',
        'Want to look at something that helped you before?',
        '/assistant',
      );
    }
    const [skipped] = habits
      .filter(({ done, missed }) => !done && missed >= 3)
      .sort((a, b) => b.missed - a.missed);
    if (!skipped) return null;
    return say(
      skipped.name,
      habitNudge(
        skipped.name,
        skipped.missed,
        toneFor(skipped.missed, lastMood, settings.maxTone),
      ),
      '/track/habits',
    );
  }

  /** What's next in the daily rhythm: a routine, an anchor or bedtime. */
  private nextAnchor(
    settings: Settings,
    routines: { name: string; startTime: string | null }[],
    moved: AnchorDay[],
    now: string,
  ) {
    const day = now.slice(0, 10);
    const time = now.slice(11);
    const { bed } = rhythmFor(settings, addDays(day, 1));
    const moments = [
      { name: 'Wake up', time: rhythmFor(settings, day).wake },
      ...routines.map(({ name, startTime }) => ({ name, time: startTime })),
      ...anchorsOn(settings.rhythm.anchors, moved, day),
      // After midnight it's the last of the day
      { name: 'Bedtime', time: bed && bed < '12:00' ? '23:59' : bed },
    ].flatMap(({ name, time: at }) =>
      at !== null && at > time ? [{ name, time: at }] : [],
    );
    const [next] = moments.sort((a, b) => a.time.localeCompare(b.time));
    return next
      ? { name: next.name, time: next.name === 'Bedtime' ? bed! : next.time }
      : null;
  }
}
