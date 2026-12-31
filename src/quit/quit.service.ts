import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { quit, quitLog } from '../drizzle/schema';
import { today } from '../common/dates';
import { assertFound } from '../common/found';
import { SaveQuitDto, SaveQuitLogDto } from './quit.dto';
import { quitStats } from './quit.rules';

/** What you're letting go of: the days without, the urges and the slips. */
@Injectable()
export class QuitService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async getAll(userId: number, day = today()) {
    const [quits, logs] = await Promise.all([
      this.db
        .select()
        .from(quit)
        .where(eq(quit.userId, userId))
        .orderBy(asc(quit.id)),
      this.db.select().from(quitLog).where(eq(quitLog.userId, userId)),
    ]);
    return quits.map((row) => ({
      ...toItem(row),
      ...quitStats(
        row.startDay,
        logs.filter(({ quitId }) => quitId === row.id),
        day,
      ),
    }));
  }

  async getActive(userId: number, day = today()) {
    return (await this.getAll(userId, day)).filter(({ archived }) => !archived);
  }

  async getOne(userId: number, id: number) {
    const row = await this.find(userId, id);
    const logs = await this.db
      .select()
      .from(quitLog)
      .where(eq(quitLog.quitId, id))
      .orderBy(desc(quitLog.day), desc(quitLog.time), desc(quitLog.id));
    return {
      ...toItem(row),
      ...quitStats(row.startDay, logs, today()),
      logs: logs
        .filter(({ kind }) => kind !== 'free')
        .map(({ userId: _USER, quitId: _QUIT, ...log }) => log),
    };
  }

  async create(userId: number, dto: SaveQuitDto) {
    const [{ id }] = await this.db
      .insert(quit)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveQuitDto): Promise<void> {
    assertFound(
      await this.db
        .update(quit)
        .set(toRow(dto))
        .where(and(eq(quit.id, id), eq(quit.userId, userId))),
    );
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(quit)
        .where(and(eq(quit.id, id), eq(quit.userId, userId))),
    );
  }

  async addLog(userId: number, quitId: number, dto: SaveQuitLogDto) {
    await this.find(userId, quitId);
    const [{ id }] = await this.db
      .insert(quitLog)
      .values({ ...toLogRow(dto), userId, quitId })
      .$returningId();
    return { id };
  }

  async updateLog(
    userId: number,
    quitId: number,
    id: number,
    dto: SaveQuitLogDto,
  ): Promise<void> {
    assertFound(
      await this.db
        .update(quitLog)
        .set(toLogRow(dto))
        .where(this.ownLog(userId, quitId, id)),
    );
  }

  async removeLog(userId: number, quitId: number, id: number): Promise<void> {
    assertFound(
      await this.db.delete(quitLog).where(this.ownLog(userId, quitId, id)),
    );
  }

  private ownLog(userId: number, quitId: number, id: number) {
    return and(
      eq(quitLog.id, id),
      eq(quitLog.quitId, quitId),
      eq(quitLog.userId, userId),
    );
  }

  private async find(userId: number, id: number) {
    const [row] = await this.db
      .select()
      .from(quit)
      .where(and(eq(quit.id, id), eq(quit.userId, userId)));
    if (!row) throw new NotFoundException();
    return row;
  }
}

const toItem = ({
  userId: _USER,
  createdAt: _CREATED,
  ...row
}: typeof quit.$inferSelect) => ({
  ...row,
  onToday: row.onToday === 1,
  archived: row.archived === 1,
});

const toRow = (dto: SaveQuitDto) => ({
  name: dto.name,
  startDay: dto.startDay,
  reason: dto.reason || null,
  plan: dto.plan || null,
  onToday: dto.onToday === false ? 0 : 1,
  archived: dto.archived ? 1 : 0,
});

const toLogRow = (dto: SaveQuitLogDto) => ({
  kind: dto.kind,
  day: dto.day,
  time: dto.time,
  strength: dto.strength ?? null,
  triggers: dto.triggers,
  note: dto.note || null,
});
