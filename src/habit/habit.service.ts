import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, between, eq, isNotNull } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  habit,
  habitLog,
  routine,
  routineLog,
  workout,
} from '../drizzle/schema';
import { UserService } from '../user/user.service';
import { addDays, dayRange, today, weekStart } from '../common/dates';
import { isSameSport } from '../common/sport';
import { assertFound } from '../common/found';
import {
  type Counts,
  isDone,
  isDue,
  isPaused,
  weekProgress,
} from './habit.rules';
import { HabitDayDto, HabitDto, LogHabitDto, SaveHabitDto } from './habit.dto';

type HabitRow = typeof habit.$inferSelect;
export type HabitWithCounts = HabitRow & { counts: Counts };

@Injectable()
export class HabitService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly users: UserService,
  ) {}

  async getAll(userId: number): Promise<HabitDto[]> {
    const { pauses } = await this.users.getSettings(userId);
    const day = today();
    const start = weekStart(day);
    const habits = await this.withCounts(
      userId,
      start,
      addDays(start, 6),
      true,
    );
    return habits.map(({ counts, userId: _, createdAt: __, ...row }) => ({
      ...row,
      archived: row.archived === 1,
      week: weekProgress(row, counts, pauses, start, day),
    }));
  }

  /**
   * The habits with how often each was done per day: ticked by hand, by the
   * workouts of its sport, or by finishing its routine.
   */
  async withCounts(
    userId: number,
    from: string,
    to: string,
    archivedToo = false,
  ): Promise<HabitWithCounts[]> {
    const [habits, logs, workouts, routines] = await Promise.all([
      this.db
        .select()
        .from(habit)
        .where(
          and(
            eq(habit.userId, userId),
            archivedToo ? undefined : eq(habit.archived, 0),
          ),
        )
        .orderBy(asc(habit.id)),
      this.db
        .select()
        .from(habitLog)
        .where(
          and(eq(habitLog.userId, userId), between(habitLog.day, from, to)),
        ),
      this.db
        .select({ type: workout.type, day: workout.day })
        .from(workout)
        .where(and(eq(workout.userId, userId), between(workout.day, from, to))),
      this.db
        .select({ routineId: routineLog.routineId, day: routineLog.day })
        .from(routineLog)
        .where(
          and(
            eq(routineLog.userId, userId),
            between(routineLog.day, from, to),
            isNotNull(routineLog.completedAt),
          ),
        ),
    ]);
    return habits.map((row) => {
      const counts: Counts = {};
      const add = (day: string, count: number) => {
        counts[day] = (counts[day] ?? 0) + count;
      };
      logs
        .filter((log) => log.habitId === row.id)
        .forEach((log) => add(log.day, log.count));
      if (row.sport) {
        workouts
          .filter(({ type }) => isSameSport(type, row.sport!))
          .forEach(({ day }) => add(day, 1));
      }
      if (row.routineId) {
        routines
          .filter(({ routineId }) => routineId === row.routineId)
          .forEach(({ day }) => add(day, row.target));
      }
      return { ...row, counts };
    });
  }

  async history(
    userId: number,
    id: number,
    from: string,
    to: string,
  ): Promise<HabitDayDto[]> {
    const { pauses } = await this.users.getSettings(userId);
    const found = (
      await this.withCounts(
        userId,
        weekStart(from),
        addDays(weekStart(to), 6),
        true,
      )
    ).find((row) => row.id === id);
    if (!found) throw new NotFoundException('No such habit');
    return dayRange(from, to).map((day) => ({
      day,
      count: found.counts[day] ?? 0,
      done: isDone(found, found.counts, day),
      due: isDue(found, day, found.counts),
      paused: isPaused(pauses, day),
    }));
  }

  async create(userId: number, dto: SaveHabitDto): Promise<{ id: number }> {
    const [{ id }] = await this.db
      .insert(habit)
      .values({
        ...(await this.values(userId, dto)),
        userId,
        startDay: today(),
      })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveHabitDto): Promise<void> {
    assertFound(
      await this.db
        .update(habit)
        .set(await this.values(userId, dto))
        .where(and(eq(habit.id, id), eq(habit.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(habit)
        .where(and(eq(habit.id, id), eq(habit.userId, userId))),
    );
  }

  /** Only what was ticked by hand. */
  getLogs(userId: number, from: string, to: string) {
    return this.db
      .select({
        habitId: habitLog.habitId,
        day: habitLog.day,
        count: habitLog.count,
      })
      .from(habitLog)
      .where(and(eq(habitLog.userId, userId), between(habitLog.day, from, to)));
  }

  /** How many times it was ticked by hand that day (0: not). */
  async log(
    userId: number,
    id: number,
    { day, count }: LogHabitDto,
  ): Promise<void> {
    const [found] = await this.db
      .select({ id: habit.id })
      .from(habit)
      .where(and(eq(habit.id, id), eq(habit.userId, userId)));
    if (!found) throw new NotFoundException('No such habit');
    await this.db
      .insert(habitLog)
      .values({ userId, habitId: id, day, count })
      .onDuplicateKeyUpdate({ set: { count } });
  }

  private async values(userId: number, dto: SaveHabitDto) {
    if (dto.frequency === 'weekdays' && !dto.weekdays.length) {
      throw new BadRequestException('Choose at least one day of the week');
    }
    if (dto.frequency === 'weekly' && dto.every > 7) {
      throw new BadRequestException('A week has seven days');
    }
    if (dto.routineId) {
      const [own] = await this.db
        .select({ id: routine.id })
        .from(routine)
        .where(and(eq(routine.id, dto.routineId), eq(routine.userId, userId)));
      if (!own) throw new BadRequestException('No such routine');
    }
    return {
      ...dto,
      unit: dto.unit || null,
      sport: dto.sport || null,
      reminderTime: dto.reminderTime ?? null,
      routineId: dto.routineId ?? null,
      archived: dto.archived ? 1 : 0,
    };
  }
}
