import { Module } from '@nestjs/common';
import { PlannerController } from './planner.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { CalendarService } from './calendar.service';
import { PlannerService } from './planner.service';
import { PlannedDayStore } from './planned-day.store';
import { CalendarReaderService } from './calendar-reader.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { UserModule } from '../user/user.module';
import { FriendModule } from '../friend/friend.module';
import { RoutineModule } from '../routine/routine.module';

@Module({
  imports: [DrizzleModule, UserModule, FriendModule, RoutineModule],
  controllers: [PlannerController, CalendarFeedController],
  providers: [
    PlannerService,
    CalendarService,
    PlannedDayStore,
    CalendarReaderService,
  ],
  exports: [PlannerService, PlannedDayStore, CalendarService],
})
export class PlannerModule {}
