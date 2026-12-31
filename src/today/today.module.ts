import { Module } from '@nestjs/common';
import { TodayController } from './today.controller';
import { TodayService } from './today.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { UserModule } from '../user/user.module';
import { HabitModule } from '../habit/habit.module';
import { RoutineModule } from '../routine/routine.module';
import { CheckinModule } from '../checkin/checkin.module';
import { MealModule } from '../meal/meal.module';
import { WorkoutModule } from '../workout/workout.module';
import { PlannerModule } from '../planner/planner.module';
import { FriendModule } from '../friend/friend.module';
import { NotificationModule } from '../notification/notification.module';
import { InsightModule } from '../insight/insight.module';
import { GoalModule } from '../goal/goal.module';
import { QuitModule } from '../quit/quit.module';

@Module({
  imports: [
    DrizzleModule,
    UserModule,
    HabitModule,
    RoutineModule,
    CheckinModule,
    MealModule,
    WorkoutModule,
    PlannerModule,
    FriendModule,
    GoalModule,
    QuitModule,
    NotificationModule,
    InsightModule,
  ],
  controllers: [TodayController],
  providers: [TodayService],
  exports: [],
})
export class TodayModule {}
