import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, between, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { routine, routineDay, routineLog } from '../drizzle/schema';
import { localNow } from '../common/dates';
import { assertFound } from '../common/found';
import { UserService } from '../user/user.service';
import { withFixedSteps } from './routine.rules';
import {
  LogRoutineDto,
  RoutineDayDto,
  RoutineDto,
  SaveRoutineDto,
} from './routine.dto';

@Injectable()
export class RoutineService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly users: UserService,
  ) {}

  async getAll(userId: number): Promise<RoutineDto[]> {
    const rows = await this.db
      .select({
        id: routine.id,
        name: routine.name,
        timeOfDay: routine.timeOfDay,
        startTime: routine.startTime,
        steps: routine.steps,
      })
      .from(routine)
      .where(eq(routine.userId, userId))
      .orderBy(asc(routine.id));
    const { goalText } = await this.users.getSettings(userId);
    return withFixedSteps(rows, Boolean(goalText));
  }

  /** The days on which a routine has another time than usual. */
  async getDays(
    userId: number,
    from: string,
    to: string,
  ): Promise<RoutineDayDto[]> {
    const rows = await this.db
      .select()
      .from(routineDay)
      .where(
        and(eq(routineDay.userId, userId), between(routineDay.day, from, to)),
      )
      .orderBy(asc(routineDay.day));
    return rows.map(({ routineId, day, startTime, chosen }) => ({
      routineId,
      day,
      startTime,
      chosen: chosen === 1,
    }));
  }

  /** With the times of this day; `usualTime` only when it's another one. */
  async getFor(userId: number, day: string) {
    const [routines, days] = await Promise.all([
      this.getAll(userId),
      this.getDays(userId, day, day),
    ]);
    return routines.map((one) => {
      const own = days.find(({ routineId }) => routineId === one.id);
      return own && own.startTime !== one.startTime
        ? {
            ...one,
            startTime: own.startTime,
            isMoved: true,
            usualTime: one.startTime,
          }
        : { ...one, isMoved: false, usualTime: one.startTime };
    });
  }

  /** Another time on one day; null: the usual one again. */
  async setDay(
    userId: number,
    routineId: number,
    day: string,
    time: { startTime: string; chosen: boolean } | null,
  ): Promise<void> {
    const [own] = await this.db
      .select({ id: routine.id })
      .from(routine)
      .where(and(eq(routine.id, routineId), eq(routine.userId, userId)));
    if (!own) throw new NotFoundException('No such routine');
    if (!time) {
      await this.db
        .delete(routineDay)
        .where(
          and(eq(routineDay.routineId, routineId), eq(routineDay.day, day)),
        );
      return;
    }
    const values = {
      startTime: time.startTime,
      chosen: time.chosen ? 1 : 0,
    };
    await this.db
      .insert(routineDay)
      .values({ userId, routineId, day, ...values })
      .onDuplicateKeyUpdate({ set: values });
  }

  logs(userId: number, from: string, to: string) {
    return this.db
      .select()
      .from(routineLog)
      .where(
        and(eq(routineLog.userId, userId), between(routineLog.day, from, to)),
      );
  }

  async create(userId: number, dto: SaveRoutineDto): Promise<{ id: number }> {
    const [{ id }] = await this.db
      .insert(routine)
      .values({ ...dto, userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveRoutineDto) {
    assertFound(
      await this.db
        .update(routine)
        .set({ ...dto, startTime: dto.startTime ?? null })
        .where(and(eq(routine.id, id), eq(routine.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(routine)
        .where(and(eq(routine.id, id), eq(routine.userId, userId))),
    );
  }

  /** The steps done on a day; with all of them the routine is finished. */
  async log(userId: number, id: number, dto: LogRoutineDto): Promise<void> {
    const found = (await this.getAll(userId)).find((row) => row.id === id);
    if (!found) throw new NotFoundException('No such routine');
    const done = found.steps
      .map((step) => step.id)
      .filter((step) => dto.done.includes(step));
    const [before] = await this.db
      .select({ completedAt: routineLog.completedAt })
      .from(routineLog)
      .where(and(eq(routineLog.routineId, id), eq(routineLog.day, dto.day)));
    const completedAt =
      done.length === found.steps.length
        ? (before?.completedAt ?? localNow().slice(11))
        : null;
    await this.db
      .insert(routineLog)
      .values({ userId, routineId: id, day: dto.day, done, completedAt })
      .onDuplicateKeyUpdate({ set: { done, completedAt } });
  }
}
