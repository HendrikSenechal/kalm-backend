import { ConflictException, Injectable } from '@nestjs/common';
import { and, asc, between, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { journal } from '../drizzle/schema';
import { localNow, today } from '../common/dates';
import { type CheckinMoment } from '../common/enums';
import { assertFound } from '../common/found';
import { SaveJournalDto } from './journal.dto';
import { inOrder } from './journal.order';

/** What you wrote: once in the morning and evening routine, and any time in between. */
@Injectable()
export class JournalService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** In the order of the day. */
  async getRange(userId: number, from: string, to: string) {
    const rows = await this.db
      .select({
        id: journal.id,
        day: journal.day,
        time: journal.time,
        moment: journal.moment,
        text: journal.text,
      })
      .from(journal)
      .where(and(eq(journal.userId, userId), between(journal.day, from, to)))
      .orderBy(asc(journal.id));
    return inOrder(rows);
  }

  /** What was written in the evening routine, or in the evening check-in. */
  async getEvening(userId: number, day: string): Promise<string | null> {
    return (await this.find(userId, day, 'evening'))?.text ?? null;
  }

  async setEvening(userId: number, day: string, text: string | null) {
    const old = await this.find(userId, day, 'evening');
    if (!text) {
      if (old) await this.remove(userId, old.id);
    } else if (old) {
      await this.db.update(journal).set({ text }).where(eq(journal.id, old.id));
    } else {
      // Added later, it isn't known when it was
      const time = day === today() ? localNow().slice(11) : null;
      await this.create(userId, { day, time, moment: 'evening', text });
    }
  }

  async create(userId: number, dto: SaveJournalDto): Promise<{ id: number }> {
    await this.checkOnly(userId, dto);
    const [{ id }] = await this.db
      .insert(journal)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveJournalDto) {
    await this.checkOnly(userId, dto, id);
    assertFound(
      await this.db
        .update(journal)
        .set(toRow(dto))
        .where(and(eq(journal.id, id), eq(journal.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(journal)
        .where(and(eq(journal.id, id), eq(journal.userId, userId))),
    );
  }

  /** One for the morning and one for the evening. */
  private async checkOnly(userId: number, dto: SaveJournalDto, id?: number) {
    if (dto.moment === 'other') return;
    const there = await this.find(userId, dto.day, dto.moment);
    if (there && there.id !== id) {
      throw new ConflictException(
        `There's an entry for the ${dto.moment} already: change that one (id ${there.id})`,
      );
    }
  }

  private async find(userId: number, day: string, moment: CheckinMoment) {
    const [row] = await this.db
      .select({ id: journal.id, text: journal.text })
      .from(journal)
      .where(
        and(
          eq(journal.userId, userId),
          eq(journal.day, day),
          eq(journal.moment, moment),
        ),
      )
      .limit(1);
    return row;
  }
}

const toRow = ({ day, time, moment, text }: SaveJournalDto) => ({
  day,
  time: time ?? null,
  moment,
  text,
});
