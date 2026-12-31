import { Module } from '@nestjs/common';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { AiModule } from './ai.module';
import { UserModule } from '../user/user.module';
import { GuideModule } from '../guide/guide.module';
import { InsightModule } from '../insight/insight.module';
import { CheckinModule } from '../checkin/checkin.module';
import { PlannerModule } from '../planner/planner.module';
import { HabitModule } from '../habit/habit.module';
import { RoutineModule } from '../routine/routine.module';
import { MealModule } from '../meal/meal.module';
import { WorkoutModule } from '../workout/workout.module';
import { FriendModule } from '../friend/friend.module';
import { ActionsService } from './actions.service';
import { DayPlannerService } from './day-planner.service';
import { KindsService } from './kinds.service';
import { PictureService } from './picture.service';
import { ScheduleService } from './schedule.service';
import { GoalModule } from '../goal/goal.module';
import { JournalModule } from '../journal/journal.module';
import { IdeaModule } from '../idea/idea.module';
import { QuitModule } from '../quit/quit.module';

@Module({
  imports: [
    DrizzleModule,
    AiModule,
    UserModule,
    GuideModule,
    InsightModule,
    CheckinModule,
    GoalModule,
    IdeaModule,
    JournalModule,
    QuitModule,
    PlannerModule,
    HabitModule,
    RoutineModule,
    MealModule,
    WorkoutModule,
    FriendModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    ActionsService,
    KindsService,
    DayPlannerService,
    PictureService,
    ScheduleService,
  ],
  exports: [AssistantService, PictureService, ScheduleService],
})
export class AssistantModule {}
