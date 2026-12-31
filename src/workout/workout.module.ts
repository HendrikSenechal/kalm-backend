import { Module } from '@nestjs/common';
import { WorkoutController } from './workout.controller';
import { StravaController } from './strava.controller';
import { WorkoutService } from './workout.service';
import { StravaService } from './strava.service';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [WorkoutController, StravaController],
  providers: [WorkoutService, StravaService],
  exports: [WorkoutService],
})
export class WorkoutModule {}
