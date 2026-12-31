import { Module } from '@nestjs/common';
import { InsightController } from './insight.controller';
import { InsightService } from './insight.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { UserModule } from '../user/user.module';
import { HabitModule } from '../habit/habit.module';
import { RoutineModule } from '../routine/routine.module';
import { CheckinModule } from '../checkin/checkin.module';
import { MealModule } from '../meal/meal.module';
import { WorkoutModule } from '../workout/workout.module';
import { QuitModule } from '../quit/quit.module';
import { FriendModule } from '../friend/friend.module';

@Module({
  imports: [
    DrizzleModule,
    UserModule,
    HabitModule,
    RoutineModule,
    CheckinModule,
    MealModule,
    WorkoutModule,
    FriendModule,
    QuitModule,
  ],
  controllers: [InsightController],
  providers: [InsightService],
  exports: [InsightService],
})
export class InsightModule {}
