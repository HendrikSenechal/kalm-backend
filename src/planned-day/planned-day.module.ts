import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AssistantModule } from '../assistant/assistant.module';
import { GoalModule } from '../goal/goal.module';
import { NotificationModule } from '../notification/notification.module';
import { PlannerModule } from '../planner/planner.module';
import { RoutineModule } from '../routine/routine.module';
import { UserModule } from '../user/user.module';
import { PlannedDayController } from './planned-day.controller';
import { PlannedDayInterceptor } from './planned-day.interceptor';
import { PlannedDayService } from './planned-day.service';

@Module({
  imports: [
    AssistantModule,
    GoalModule,
    NotificationModule,
    PlannerModule,
    RoutineModule,
    UserModule,
  ],
  controllers: [PlannedDayController],
  providers: [
    PlannedDayService,
    { provide: APP_INTERCEPTOR, useClass: PlannedDayInterceptor },
  ],
})
export class PlannedDayModule {}
