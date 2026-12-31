import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { guideEntry, guideUse } from '../drizzle/schema';
import { today } from '../common/dates';
import { assertFound } from '../common/found';
import { SaveGuideEntryDto, UseGuideEntryDto } from './guide.dto';

@Injectable()
export class GuideService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** The guide book, newest first, with how much each entry helped. */
  async getAll(userId: number) {
    const [entries, uses] = await Promise.all([
      this.db
        .select()
        .from(guideEntry)
        .where(eq(guideEntry.userId, userId))
        .orderBy(desc(guideEntry.id)),
      this.db
        .select()
        .from(guideUse)
        .where(eq(guideUse.userId, userId))
        .orderBy(desc(guideUse.id)),
    ]);
    return entries.map(({ userId: _, createdAt: __, ...entry }) => {
      const own = uses.filter(({ entryId }) => entryId === entry.id);
      return {
        ...entry,
        uses: own.length,
        helped: own.length
          ? own.reduce((sum, { helped }) => sum + helped, 0) / own.length
          : null,
        log: own
          .slice(0, 20)
          .map(({ day, feeling, helped }) => ({ day, feeling, helped })),
      };
    });
  }

  async create(userId: number, dto: SaveGuideEntryDto) {
    const [{ id }] = await this.db
      .insert(guideEntry)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveGuideEntryDto) {
    assertFound(
      await this.db
        .update(guideEntry)
        .set(toRow(dto))
        .where(and(eq(guideEntry.id, id), eq(guideEntry.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(guideEntry)
        .where(and(eq(guideEntry.id, id), eq(guideEntry.userId, userId))),
    );
  }

  getUses(userId: number) {
    return this.db
      .select({
        id: guideUse.id,
        guideId: guideUse.entryId,
        day: guideUse.day,
        feeling: guideUse.feeling,
        helped: guideUse.helped,
      })
      .from(guideUse)
      .where(eq(guideUse.userId, userId))
      .orderBy(desc(guideUse.id));
  }

  async use(userId: number, id: number, dto: UseGuideEntryDto) {
    const [found] = await this.db
      .select({ title: guideEntry.title })
      .from(guideEntry)
      .where(and(eq(guideEntry.id, id), eq(guideEntry.userId, userId)));
    if (!found) throw new NotFoundException('No such entry');
    const [made] = await this.db
      .insert(guideUse)
      .values({
        userId,
        entryId: id,
        day: today(),
        helped: dto.helped,
        feeling: dto.feeling || null,
      })
      .$returningId();
    return { id: made.id, title: found.title };
  }

  async removeUse(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(guideUse)
        .where(and(eq(guideUse.id, id), eq(guideUse.userId, userId))),
    );
  }
}

const toRow = (dto: SaveGuideEntryDto) => ({
  type: dto.type,
  title: dto.title,
  body: dto.body || null,
  steps: dto.steps,
  tags: [
    ...new Set(dto.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
  ],
  source: dto.source,
  sourceUrl: dto.sourceUrl || null,
});
