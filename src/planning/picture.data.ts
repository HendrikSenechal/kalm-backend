import { type CheckinService } from '../checkin/checkin.service';
import { type Settings } from '../drizzle/schema.types';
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
import { type ResultOf } from '../types/result-of';
import { type WorkoutService } from '../workout/workout.service';
import { type howItGoes } from './how-it-goes';
import { type ScheduleService } from './schedule.service';
import { type Shifted } from './shift-routines';

// What the services give, for the pictures made of it

export type Urge = ResultOf<QuitService['getOne']>['logs'][number] & {
  /** What they are letting go of */
  about: string;
};

/** The days that were. */
export interface Tracked {
  checkins: ResultOf<CheckinService['getRange']>;
  nights: ResultOf<CheckinService['getSleep']>;
  entries: ResultOf<JournalService['getRange']>;
  meals: ResultOf<MealService['getRange']>;
  workouts: ResultOf<WorkoutService['getRange']>;
  hangouts: ResultOf<FriendService['getHangouts']>;
}

interface Common extends Tracked {
  settings: Settings;
  urges: Urge[];
  habits: ResultOf<HabitService['withCounts']>;
  routines: ResultOf<RoutineService['getAll']>;
  logs: ResultOf<RoutineService['logs']>;
  friends: ResultOf<FriendService['getActive']>;
  goals: ResultOf<GoalService['getAll']>['goals'];
  todos: ResultOf<GoalService['getAll']>['todos'];
  guide: ResultOf<GuideService['getAll']>;
  /** Then nothing about sport may go to an AI */
  hasGarmin: boolean;
}

export interface PlanningData
  extends Common, ResultOf<ScheduleService['taken']> {
  /** The days to plan */
  from: string;
  to: string;
  today: string;
  /** From when on there's a look back */
  start: string;
  lately: ReturnType<typeof howItGoes>;
  facts: ResultOf<InsightService['facts']>['days'];
  dayPlans: ResultOf<CheckinService['getDayPlans']>;
  /** Planned on the days before today */
  before: ResultOf<PlannerService['getOwn']>;
  /** On the days to plan, without what's planned again */
  items: ResultOf<PlannerService['getRange']>['items'];
  events: ResultOf<PlannerService['getRange']>['events'];
  anchorDays: ResultOf<PlannerService['getRange']>['anchorDays'];
  shifted: Shifted[];
}

export interface ReportData extends Common {
  from: string;
  /** The Monday of the week to look back on */
  week: string;
  end: string;
  /** In that week */
  planned: ResultOf<PlannerService['getOwn']>;
}
