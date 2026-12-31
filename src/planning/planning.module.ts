import { Module } from '@nestjs/common';
import { CheckinModule } from '../checkin/checkin.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { FriendModule } from '../friend/friend.module';
import { GoalModule } from '../goal/goal.module';
import { GuideModule } from '../guide/guide.module';
import { HabitModule } from '../habit/habit.module';
import { InsightModule } from '../insight/insight.module';
import { JournalModule } from '../journal/journal.module';
import { MealModule } from '../meal/meal.module';
import { PlannerModule } from '../planner/planner.module';
import { QuitModule } from '../quit/quit.module';
import { RoutineModule } from '../routine/routine.module';
import { UserModule } from '../user/user.module';
import { WorkoutModule } from '../workout/workout.module';
import { PictureService } from './picture.service';
import { ScheduleService } from './schedule.service';

/** How your days look and what they could hold: for the assistant, the report and planned days. */
@Module({
  imports: [
    DrizzleModule,
    UserModule,
    GuideModule,
    InsightModule,
    CheckinModule,
    GoalModule,
    JournalModule,
    QuitModule,
    PlannerModule,
    HabitModule,
    RoutineModule,
    MealModule,
    WorkoutModule,
    FriendModule,
  ],
  providers: [PictureService, ScheduleService],
  exports: [PictureService, ScheduleService],
})
export class PlanningModule {}
