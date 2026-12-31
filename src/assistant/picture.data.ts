import { type CheckinService } from '../checkin/checkin.service';
import { type Settings } from '../drizzle/schema';
import { type FriendService } from '../friend/friend.service';
import { type GoalService } from '../goal/goal.service';
import { type GuideService } from '../guide/guide.service';
import { type HabitService } from '../habit/habit.service';
import { type InsightService } from '../insight/insight.service';
import { type JournalService } from '../journal/journal.service';
import { type MealService } from '../meal/meal.service';
import { type PlannerService } from '../planner/planner.service';
import { type QuitService } from '../quit/quit.service';
import { type RoutineService } from '../routine/routine.service';
import { type WorkoutService } from '../workout/workout.service';
import { type howItGoes } from './how-it-goes';
import { type ScheduleService } from './schedule.service';
import { type Shifted } from './shift-routines';

// What the services give, for the pictures made of it

type Result<T extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<T>
>;

export type Urge = Result<QuitService['getOne']>['logs'][number] & {
  /** What they are letting go of */
  about: string;
};

/** The days that were. */
export interface Tracked {
  checkins: Result<CheckinService['getRange']>;
  nights: Result<CheckinService['getSleep']>;
  entries: Result<JournalService['getRange']>;
  meals: Result<MealService['getRange']>;
  workouts: Result<WorkoutService['getRange']>;
  hangouts: Result<FriendService['getHangouts']>;
}

interface Common extends Tracked {
  settings: Settings;
  urges: Urge[];
  habits: Result<HabitService['withCounts']>;
  routines: Result<RoutineService['getAll']>;
  logs: Result<RoutineService['logs']>;
  friends: Result<FriendService['getActive']>;
  goals: Result<GoalService['getAll']>['goals'];
  todos: Result<GoalService['getAll']>['todos'];
  guide: Result<GuideService['getAll']>;
  /** Then nothing about sport may go to an AI */
  hasStrava: boolean;
}

export interface PlanningData extends Common, Result<ScheduleService['taken']> {
  /** The days to plan */
  from: string;
  to: string;
  today: string;
  /** From when on there's a look back */
  start: string;
  lately: ReturnType<typeof howItGoes>;
  facts: Result<InsightService['facts']>['days'];
  dayPlans: Result<CheckinService['getDayPlans']>;
  /** Planned on the days before today */
  before: Result<PlannerService['getOwn']>;
  /** On the days to plan, without what's planned again */
  items: Result<PlannerService['getRange']>['items'];
  events: Result<PlannerService['getRange']>['events'];
  anchorDays: Result<PlannerService['getRange']>['anchorDays'];
  shifted: Shifted[];
}

export interface ReportData extends Common {
  from: string;
  /** The Monday of the week to look back on */
  week: string;
  end: string;
  /** In that week */
  planned: Result<PlannerService['getOwn']>;
}
