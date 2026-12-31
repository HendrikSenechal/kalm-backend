import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { CheckinModule } from '../checkin/checkin.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { FriendModule } from '../friend/friend.module';
import { GoalModule } from '../goal/goal.module';
import { GuideModule } from '../guide/guide.module';
import { HabitModule } from '../habit/habit.module';
import { IdeaModule } from '../idea/idea.module';
import { InsightModule } from '../insight/insight.module';
import { JournalModule } from '../journal/journal.module';
import { MealModule } from '../meal/meal.module';
import { PlannedDayModule } from '../planned-day/planned-day.module';
import { PlannerModule } from '../planner/planner.module';
import { PlanningModule } from '../planning/planning.module';
import { QuitModule } from '../quit/quit.module';
import { ReportModule } from '../report/report.module';
import { RoutineModule } from '../routine/routine.module';
import { SuggestionModule } from '../suggestion/suggestion.module';
import { UserModule } from '../user/user.module';
import { WorkoutModule } from '../workout/workout.module';
import { ActionsService } from './actions.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ChatStore } from './chat.store';
import { ContextService } from './context.service';
import { DayPlannerService } from './day-planner.service';
import { KindsService } from './kinds.service';
import { LookService } from './look.service';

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
    PlanningModule,
    PlannedDayModule,
    HabitModule,
    RoutineModule,
    MealModule,
    WorkoutModule,
    FriendModule,
    ReportModule,
    SuggestionModule,
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    ActionsService,
    ChatStore,
    ContextService,
    DayPlannerService,
    KindsService,
    LookService,
  ],
})
export class AssistantModule {}
