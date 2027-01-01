import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { concatMap, type Observable } from 'rxjs';
import { AssistantController } from '../assistant/assistant.controller';
import { PlannerController } from '../planner/planner.controller';
import { RoutineController } from '../routine/routine.controller';
import { type Session } from '../types/auth';
import { UserController } from '../user/user.controller';
import { GarminController } from '../workout/garmin.controller';
import { WorkoutController } from '../workout/workout.controller';
import { PlannedDayController } from './planned-day.controller';
import { PlannedDayService } from './planned-day.service';

// Where something can change that a day was planned around
const WATCHED = new Set<unknown>([
  PlannerController,
  RoutineController,
  AssistantController,
  PlannedDayController,
  // A workout ticks off what was planned
  WorkoutController,
  GarminController,
  // The fixed moments, and blocks around appointments
  UserController,
]);

/** Rearranges planned days before the answer, so the screen has it at once. */
@Injectable()
export class PlannedDayInterceptor implements NestInterceptor {
  constructor(private readonly days: PlannedDayService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<{ method: string; user?: Session }>();
    if (request.method === 'GET' || !WATCHED.has(context.getClass())) {
      return next.handle();
    }
    return next.handle().pipe(
      concatMap(async (answer: unknown) => {
        if (request.user) await this.days.check(request.user.id);
        return answer;
      }),
    );
  }
}
