import { Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { workout } from '../drizzle/schema';
import { assertFound } from '../common/found';
import { SaveWorkoutDto } from './workout.dto';

const FIXED_TYPES = ['running', 'cycling', 'walking', 'football'];

@Injectable()
export class WorkoutService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async getRange(userId: number, from: string, to: string) {
    const rows = await this.db
      .select()
      .from(workout)
      .where(and(eq(workout.userId, userId), between(workout.day, from, to)))
      .orderBy(desc(workout.day), desc(workout.time), desc(workout.id));
    return rows.map(({ userId: _, stravaId, ...row }) => ({
      ...row,
      fromStrava: stravaId !== null,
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
    const [{ id }] = await this.db
      .insert(workout)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveWorkoutDto) {
    assertFound(
      await this.db
        .update(workout)
        .set(toRow(dto))
        .where(and(eq(workout.id, id), eq(workout.userId, userId))),
    );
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
