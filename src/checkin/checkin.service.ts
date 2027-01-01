import { Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { checkin, dayPlan, sleep } from '../drizzle/schema';
import { addDays, today } from '../common/dates';
import { JournalService } from '../journal/journal.service';
import { assertFound } from '../common/found';
import { SaveCheckinDto, SaveDayPlanDto, SaveSleepDto } from './checkin.dto';

@Injectable()
export class CheckinService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly journal: JournalService,
  ) {}

  getRange(userId: number, from: string, to: string) {
    return this.db
      .select()
      .from(checkin)
      .where(and(eq(checkin.userId, userId), between(checkin.day, from, to)))
      .orderBy(asc(checkin.day), asc(checkin.time), asc(checkin.id));
  }

  /** The latest mood of today or yesterday; older says little about now. */
  async lastMood(userId: number): Promise<number | null> {
    const [last] = await this.db
      .select({ mood: checkin.mood })
      .from(checkin)
      .where(
        and(
          eq(checkin.userId, userId),
          between(checkin.day, addDays(today(), -1), today()),
        ),
      )
      .orderBy(desc(checkin.day), desc(checkin.time), desc(checkin.id))
      .limit(1);
    return last?.mood ?? null;
  }

  async create(userId: number, dto: SaveCheckinDto): Promise<{ id: number }> {
    const [{ id }] = await this.db
      .insert(checkin)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveCheckinDto) {
    assertFound(
      await this.db
        .update(checkin)
        .set(toRow(dto))
        .where(and(eq(checkin.id, id), eq(checkin.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(checkin)
        .where(and(eq(checkin.id, id), eq(checkin.userId, userId))),
    );
  }

  getSleep(userId: number, from: string, to: string) {
    return this.db
      .select()
      .from(sleep)
      .where(and(eq(sleep.userId, userId), between(sleep.day, from, to)))
      .orderBy(asc(sleep.day));
  }

  async saveSleep(userId: number, day: string, dto: SaveSleepDto) {
    const values = {
      bedtime: dto.bedtime ?? null,
      wakeTime: dto.wakeTime ?? null,
      score: dto.score ?? null,
      rested: dto.rested ?? null,
    };
    // Everything cleared: no night at all, rather than an empty one
    if (Object.values(values).every((value) => value === null)) {
      await this.db
        .delete(sleep)
        .where(and(eq(sleep.userId, userId), eq(sleep.day, day)));
      return;
    }
    await this.db
      .insert(sleep)
      .values({ userId, day, ...values })
      .onDuplicateKeyUpdate({ set: values });
  }

  /** Adds what isn't filled in yet: what you changed by hand stays. */
  async fillSleep(
    userId: number,
    {
      day,
      ...night
    }: { day: string } & Pick<
      typeof sleep.$inferSelect,
      'bedtime' | 'wakeTime' | 'score'
    >,
  ) {
    const [own] = await this.getSleep(userId, day, day);
    await this.saveSleep(userId, day, {
      bedtime: own?.bedtime ?? night.bedtime,
      wakeTime: own?.wakeTime ?? night.wakeTime,
      score: own?.score ?? night.score,
      rested: own?.rested ?? null,
    });
  }

  /** `review`: how the day went, the evening's entry in the journal. */
  async getDayPlan(userId: number, day: string) {
    const [[row], review] = await Promise.all([
      this.db
        .select({ priorities: dayPlan.priorities })
        .from(dayPlan)
        .where(and(eq(dayPlan.userId, userId), eq(dayPlan.day, day))),
      this.journal.getEvening(userId, day),
    ]);
    return { priorities: row?.priorities ?? [], review };
  }

  getDayPlans(userId: number, from: string, to: string) {
    return this.db
      .select({ day: dayPlan.day, priorities: dayPlan.priorities })
      .from(dayPlan)
      .where(and(eq(dayPlan.userId, userId), between(dayPlan.day, from, to)));
  }

  async saveDayPlan(userId: number, day: string, dto: SaveDayPlanDto) {
    const { priorities, review } = dto;
    await this.db
      .insert(dayPlan)
      .values({ userId, day, priorities })
      .onDuplicateKeyUpdate({ set: { priorities } });
    if (review !== undefined) {
      await this.journal.setEvening(userId, day, review?.trim() || null);
    }
  }
}

const toRow = (dto: SaveCheckinDto) => ({
  ...dto,
  energy: dto.energy ?? null,
  note: dto.note || null,
});
