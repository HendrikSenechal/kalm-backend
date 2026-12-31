import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { chatMessage } from '../drizzle/schema';
import { type ChatAction, type ChatData } from '../drizzle/schema.types';

export type ChatRow = typeof chatMessage.$inferSelect;

/** The conversation as it's kept. */
@Injectable()
export class ChatStore {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** The last ones, oldest first. */
  async getLast(userId: number, limit: number): Promise<ChatRow[]> {
    const rows = await this.db
      .select()
      .from(chatMessage)
      .where(eq(chatMessage.userId, userId))
      .orderBy(desc(chatMessage.id))
      .limit(limit);
    return rows.reverse();
  }

  async getOne(userId: number, id: number): Promise<ChatRow | null> {
    const [row] = await this.db
      .select()
      .from(chatMessage)
      .where(and(eq(chatMessage.id, id), eq(chatMessage.userId, userId)));
    return row ?? null;
  }

  async add(
    userId: number,
    role: ChatRow['role'],
    content: string,
    data: ChatData,
  ): Promise<void> {
    await this.db.insert(chatMessage).values({ userId, role, content, data });
  }

  /** Its card as it is now. */
  async setAction(
    row: ChatRow,
    index: number,
    action: ChatAction,
  ): Promise<ChatRow> {
    const data = {
      ...row.data,
      actions: row.data.actions!.with(index, action),
    };
    await this.db
      .update(chatMessage)
      .set({ data })
      .where(eq(chatMessage.id, row.id));
    return { ...row, data };
  }

  async clear(userId: number): Promise<void> {
    await this.db.delete(chatMessage).where(eq(chatMessage.userId, userId));
  }
}
