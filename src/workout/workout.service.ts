import { Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { workout } from '../drizzle/schema';
import { assertFound } from '../common/found';
import { isSameSport } from '../common/sport';
import { PlannerService } from '../planner/planner.service';
import { SaveWorkoutDto } from './workout.dto';

const FIXED_TYPES = ['running', 'cycling', 'walking', 'football'];

@Injectable()
export class WorkoutService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly planner: PlannerService,
  ) {}

  async getRange(userId: number, from: string, to: string) {
    const rows = await this.db
      .select()
      .from(workout)
      .where(and(eq(workout.userId, userId), between(workout.day, from, to)))
      .orderBy(desc(workout.day), desc(workout.time), desc(workout.id));
    return rows.map(({ userId: _, garminId, ...row }) => ({
      ...row,
      fromGarmin: garminId !== null,
    }));
  }

  /** The fixed types, then the ones you named yourself. */
  async types(userId: number): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ type: workout.type })
      .from(workout)
      .where(eq(workout.userId, userId))
      .orderBy(asc(workout.type));
    return [...new Set([...FIXED_TYPES, ...rows.map(({ type }) => type)])];
  }

  async create(userId: number, dto: SaveWorkoutDto): Promise<{ id: number }> {
    const row = toRow(dto);
    const [{ id }] = await this.db
      .insert(workout)
      .values({ ...row, userId })
      .$returningId();
    await this.tickOff(userId, row);
    return { id };
  }

  async update(userId: number, id: number, dto: SaveWorkoutDto) {
    const row = toRow(dto);
    const [before] = await this.db
      .select({ type: workout.type, day: workout.day })
      .from(workout)
      .where(and(eq(workout.id, id), eq(workout.userId, userId)));
    assertFound(
      await this.db
        .update(workout)
        .set(row)
        .where(and(eq(workout.id, id), eq(workout.userId, userId))),
    );
    // Not with every change: what you unticked stays so
    if (before.type !== row.type || before.day !== row.day) {
      await this.tickOff(userId, row);
    }
  }

  /** What you planned as this workout that day is done, whatever the time. */
  async tickOff(
    userId: number,
    done: { type: string; day: string; time: string },
  ): Promise<void> {
    const that = await this.getRange(userId, done.day, done.day);
    const times = that.filter(({ type }) => isSameSport(type, done.type));
    await this.planner.tickOffSport(userId, done, times.length);
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(workout)
        .where(and(eq(workout.id, id), eq(workout.userId, userId))),
    );
  }
}

const toRow = (dto: SaveWorkoutDto) => {
  // "Running" and "running" are the same sport
  const lower = dto.type.toLowerCase();
  const type = FIXED_TYPES.includes(lower) ? lower : dto.type;
  return {
    type,
    day: dto.day,
    time: dto.time,
    minutes: dto.minutes,
    distanceKm: dto.distanceKm ?? null,
    intensity: dto.intensity ?? null,
    feelingBefore: dto.feelingBefore ?? null,
    feelingAfter: dto.feelingAfter ?? null,
    footballKind: type === 'football' ? (dto.footballKind ?? null) : null,
    notes: dto.notes || null,
  };
};
