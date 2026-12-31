import { Module } from '@nestjs/common';
import { FriendModule } from '../friend/friend.module';
import { GoalModule } from '../goal/goal.module';
import { HabitModule } from '../habit/habit.module';
import { PlannerModule } from '../planner/planner.module';
import { UserModule } from '../user/user.module';
import { WorkoutModule } from '../workout/workout.module';
import { SuggestionController } from './suggestion.controller';
import { SuggestionService } from './suggestion.service';

@Module({
  imports: [
    UserModule,
    HabitModule,
    GoalModule,
    FriendModule,
    PlannerModule,
    WorkoutModule,
  ],
  controllers: [SuggestionController],
  providers: [SuggestionService],
  exports: [SuggestionService],
})
export class SuggestionModule {}
