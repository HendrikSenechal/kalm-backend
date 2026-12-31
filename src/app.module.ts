import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import configuration from './config/configuration';
import { LoggerMiddleware } from './lib/logger.middleware';
import { AuthGuard } from './auth/guards/auth.guard';
import { HealthController } from './health/health.controller';
import { DrizzleModule } from './drizzle/drizzle.module';
import { AuthModule } from './auth/auth.module';
import { SessionModule } from './session/session.module';
import { UserModule } from './user/user.module';
import { HabitModule } from './habit/habit.module';
import { RoutineModule } from './routine/routine.module';
import { CheckinModule } from './checkin/checkin.module';
import { MealModule } from './meal/meal.module';
import { WorkoutModule } from './workout/workout.module';
import { PlannerModule } from './planner/planner.module';
import { FriendModule } from './friend/friend.module';
import { GuideModule } from './guide/guide.module';
import { QuitModule } from './quit/quit.module';
import { NotificationModule } from './notification/notification.module';
import { InsightModule } from './insight/insight.module';
import { AssistantModule } from './assistant/assistant.module';
import { TodayModule } from './today/today.module';
import { GoalModule } from './goal/goal.module';
import { SuggestionModule } from './suggestion/suggestion.module';
import { IdeaModule } from './idea/idea.module';
import { JournalModule } from './journal/journal.module';
import { StatusModule } from './status/status.module';
import { ReportModule } from './report/report.module';
import { PlannedDayModule } from './planned-day/planned-day.module';
import { PhotoModule } from './photo/photo.module';
import { ReminderModule } from './reminder/reminder.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
      // The env file is picked by the start script (--env-file .env or .env.dev)
      ignoreEnvFile: true,
    }),
    DrizzleModule,
    AuthModule,
    SessionModule,
    UserModule,
    HabitModule,
    RoutineModule,
    CheckinModule,
    MealModule,
    WorkoutModule,
    PlannerModule,
    FriendModule,
    GuideModule,
    QuitModule,
    NotificationModule,
    InsightModule,
    AssistantModule,
    TodayModule,
    ReminderModule,
    ReportModule,
    GoalModule,
    SuggestionModule,
    IdeaModule,
    JournalModule,
    StatusModule,
    PhotoModule,
    PlannedDayModule,
  ],
  controllers: [HealthController],
  // Every route needs you to be signed in, unless it's marked @Public()
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*path');
  }
}
