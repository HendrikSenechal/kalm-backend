import { Module } from '@nestjs/common';
import { ReminderService } from './reminder.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { UserModule } from '../user/user.module';
import { HabitModule } from '../habit/habit.module';
import { CheckinModule } from '../checkin/checkin.module';
import { FriendModule } from '../friend/friend.module';
import { GoalModule } from '../goal/goal.module';
import { NotificationModule } from '../notification/notification.module';
import { InsightModule } from '../insight/insight.module';
import { QuitModule } from '../quit/quit.module';
import { MealModule } from '../meal/meal.module';
import { AiModule } from '../assistant/ai.module';
import { RoutineModule } from '../routine/routine.module';

@Module({
  imports: [
    DrizzleModule,
    UserModule,
    HabitModule,
    CheckinModule,
    FriendModule,
    GoalModule,
    MealModule,
    RoutineModule,
    QuitModule,
    NotificationModule,
    InsightModule,
    AiModule,
  ],
  providers: [ReminderService],
  exports: [],
})
export class ReminderModule {}
