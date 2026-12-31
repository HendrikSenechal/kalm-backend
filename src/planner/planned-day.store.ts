import { Injectable } from '@nestjs/common';
import { and, asc, between, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { plannedDay } from '../drizzle/schema';
import { type PlannedChange, type PlannedState } from '../drizzle/schema.types';

const EVER = '9999-12-31';

/** Which days are planned; planned-day/ rearranges them. */
@Injectable()
export class PlannedDayStore {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  getFrom(userId: number, from: string, to = EVER) {
    return this.db
      .select({
        day: plannedDay.day,
        state: plannedDay.state,
        change: plannedDay.change,
      })
      .from(plannedDay)
      .where(
        and(eq(plannedDay.userId, userId), between(plannedDay.day, from, to)),
      )
      .orderBy(asc(plannedDay.day));
  }

  /**
   * Planned as it is now; what's `pinned` keeps its time. Whether it wasn't
   * planned yet.
   */
  async mark(
    userId: number,
    day: string,
    pinned: number[] = [],
  ): Promise<boolean> {
    const isNew = !(await this.getFrom(userId, day, day)).length;
    const set = { state: { pinned, offered: [], seen: null }, change: null };
    await this.db
      .insert(plannedDay)
      .values({ userId, day, ...set })
      .onDuplicateKeyUpdate({ set });
    return isNew;
  }

  async unmark(userId: number, day: string): Promise<void> {
    await this.db
      .delete(plannedDay)
      .where(and(eq(plannedDay.userId, userId), eq(plannedDay.day, day)));
  }

  /** Only while it's still planned; `change` undefined: the last one stays. */
  async save(
    userId: number,
    day: string,
    state: PlannedState,
    change?: PlannedChange | null,
  ): Promise<void> {
    await this.db
      .update(plannedDay)
      .set({ state, change })
      .where(and(eq(plannedDay.userId, userId), eq(plannedDay.day, day)));
  }

  /** When items are that you didn't move yourself, by id. */
  async untouched(
    userId: number,
    from: string,
    to: string,
  ): Promise<Map<number, string | null>> {
    const days = await this.getFrom(userId, from, to);
    return new Map(
      days.flatMap(({ state }) =>
        (state.seen?.items ?? [])
          .filter(({ id }) => !state.pinned.includes(id))
          .map(({ id, startTime }) => [id, startTime] as const),
      ),
    );
  }
}
