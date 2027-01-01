import { Injectable } from '@nestjs/common';
import { CheckinService } from '../checkin/checkin.service';
import { lateNights } from '../checkin/night.rules';
import { addDays, localNow, today, weekStart } from '../common/dates';
import { FriendService } from '../friend/friend.service';
import { GoalService } from '../goal/goal.service';
import { HabitService } from '../habit/habit.service';
import { IdeaService } from '../idea/idea.service';
import { InsightService, rhythmFor } from '../insight/insight.service';
import { MealService } from '../meal/meal.service';
import { PlannerService } from '../planner/planner.service';
import { PictureService } from '../planning/picture.service';
import { QuitService } from '../quit/quit.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { type Guide } from './answers';
import { type PromptContext } from './assistant.prompt';
import {
  changesIn,
  guideBook,
  habitsThisWeek,
  namedDaysFrom,
  namesOf,
  recently,
  todaySoFar,
  whoTheyAre,
} from './chat-context';
import { type ChatRow } from './chat.store';
import { toneFor } from './tone';

const RECENT_DAYS = 7;
const COMING_DAYS = 14;
// Before this week, to see what's been skipped for longer
const HABIT_DAYS = 37;

/** Gathers what the assistant gets to see of them with every message. */
@Injectable()
export class ContextService {
  constructor(
    private readonly users: UserService,
    private readonly insight: InsightService,
    private readonly checkins: CheckinService,
    private readonly goals: GoalService,
    private readonly quits: QuitService,
    private readonly planner: PlannerService,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly meals: MealService,
    private readonly friends: FriendService,
    private readonly ideas: IdeaService,
    private readonly picture: PictureService,
  ) {}

  async forChat(
    userId: number,
    guide: Guide,
    history: ChatRow[],
  ): Promise<PromptContext> {
    const day = today();
    const from = addDays(day, 1 - RECENT_DAYS);
    const until = addDays(day, COMING_DAYS);
    const week = weekStart(day);
    const [
      { name, settings },
      moods,
      nights,
      facts,
      patterns,
      allHabits,
      planned,
      goals,
      quits,
      lastMood,
      lately,
      routines,
      logs,
      water,
      friends,
      lists,
    ] = await Promise.all([
      this.users.getProfile(userId),
      this.checkins.getRange(userId, from, day),
      this.checkins.getSleep(userId, from, day),
      this.insight.facts(userId, from, day),
      this.insight.insights(userId, true),
      this.habits.withCounts(
        userId,
        addDays(week, -HABIT_DAYS),
        addDays(week, 6),
      ),
      this.planner.getOwn(userId, day, until),
      this.goals.getCurrent(userId),
      this.quits.getActive(userId, day),
      this.checkins.lastMood(userId),
      this.picture.lately(userId),
      this.routines.getFor(userId, day),
      this.routines.logs(userId, day, day),
      this.meals.getWater(userId, day, day),
      this.friends.getNames(userId),
      this.ideas.getOwnLists(userId),
    ]);
    const habits = habitsThisWeek(allHabits, settings, day, facts.hasGarmin);
    const withGoal = nights.map((night) => ({
      ...night,
      goal: rhythmFor(settings, night.day).bed,
    }));
    const late = lateNights(withGoal).inARow;
    const skipped = Math.max(
      late,
      ...habits.map((habit) => habit.skippedInARow),
    );
    return {
      now: localNow(),
      days: namedDaysFrom(day, until),
      changes: changesIn(history),
      name,
      about: whoTheyAre(settings, day),
      // Firmer is no help in a hard week
      tone:
        lately.state === 'struggling'
          ? 'gentle'
          : toneFor(skipped, lastMood, settings.maxTone),
      guide: guideBook(guide),
      recent: {
        today: todaySoFar(routines, logs, water),
        ...recently({
          lately,
          moods,
          nights: withGoal,
          lateNights: late,
          facts,
          habits,
          patterns,
          planned,
          goals,
          quits,
        }),
        ...namesOf(friends, lists, settings),
      },
    };
  }
}
