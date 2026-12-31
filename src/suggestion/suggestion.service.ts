import { Injectable } from '@nestjs/common';
import { addDays, today, weekStart } from '../common/dates';
import { FriendService } from '../friend/friend.service';
import { GoalService } from '../goal/goal.service';
import { HabitService } from '../habit/habit.service';
import { PlannerService } from '../planner/planner.service';
import { UserService } from '../user/user.service';
import { WorkoutService } from '../workout/workout.service';
import { suggest } from './suggestion.rules';

const LOOK_BACK_DAYS = 37;
const WORKOUT_DAYS = 90;
// Seeing someone in two weeks is planned too
const AHEAD_DAYS = 28;
const BEFORE_DAYS = 28;

/** What's still missing in a week, to put in the planner yourself. */
@Injectable()
export class SuggestionService {
  constructor(
    private readonly users: UserService,
    private readonly habits: HabitService,
    private readonly goals: GoalService,
    private readonly friends: FriendService,
    private readonly planner: PlannerService,
    private readonly workouts: WorkoutService,
  ) {}

  async forWeek(userId: number, day: string) {
    const now = today();
    const from = weekStart(day);
    const to = addDays(from, 6);
    if (to < now) return [];
    const [
      { pauses, week },
      habits,
      { goals, todos },
      friends,
      items,
      workouts,
    ] = await Promise.all([
      this.users.getSettings(userId),
      this.habits.withCounts(
        userId,
        addDays(weekStart(now), -LOOK_BACK_DAYS),
        to,
      ),
      this.goals.getAll(userId),
      this.friends.getToSee(userId),
      this.planner.getAbout(
        userId,
        addDays(from, -BEFORE_DAYS),
        addDays(to, AHEAD_DAYS),
      ),
      this.workouts.getRange(userId, addDays(now, -WORKOUT_DAYS), to),
    ]);
    const kinds = await this.planner.describe(
      userId,
      todos.map(({ title }) => ({ title, topic: null, friendIds: null })),
    );
    const found = suggest({
      week,
      from,
      to,
      today: now,
      pauses,
      habits,
      goals,
      todos: todos.map((todo, index) => ({
        ...todo,
        isWork: kinds[index].isWork,
      })),
      friends,
      planned: items
        .filter((item) => item.day >= from)
        .map(({ title, day: on, about }) => ({
          title,
          day: on,
          topic: about.topic,
          isWork: about.isWork,
          friendIds: about.friendIds,
        })),
      before: items.filter((item) => item.day < from),
      workouts,
    });
    // In the colour it gets in the calendar
    const about = await this.planner.describe(userId, found);
    return found.map((row, index) => ({ ...row, about: about[index] }));
  }
}
