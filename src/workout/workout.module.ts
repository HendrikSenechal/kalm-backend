import { Module } from '@nestjs/common';
import { WorkoutController } from './workout.controller';
import { GarminController } from './garmin.controller';
import { WorkoutService } from './workout.service';
import { GarminService } from './garmin.service';
import { CheckinModule } from '../checkin/checkin.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { PlannerModule } from '../planner/planner.module';

@Module({
  imports: [DrizzleModule, CheckinModule, PlannerModule],
  controllers: [WorkoutController, GarminController],
  providers: [WorkoutService, GarminService],
  exports: [WorkoutService],
})
export class WorkoutModule {}
