import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, count, desc, eq, inArray, notInArray } from 'drizzle-orm';
import * as webpush from 'web-push';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { notification, pushSubscription } from '../drizzle/schema';
import { type PushConfig } from '../config/configuration';
import { type NotificationType, PUSHED } from '../common/enums';
import { today } from '../common/dates';
import { assertFound } from '../common/found';
import {
  NotificationDto,
  NotificationListDto,
  PushSubscriptionInputDto,
} from './notification.dto';

const LISTED = 50;

export interface NotifyInput {
  type: NotificationType;
  // What it's about; the same key is only ever sent once
  key: string;
  title: string;
  body: string;
  path: string;
}

/** Kept for the list in the webapp; a few are also pushed (PUSHED). */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly pushKey: string;

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    config: ConfigService,
  ) {
    const push = config.getOrThrow<PushConfig>('push');
    this.pushKey = push.publicKey && push.privateKey ? push.publicKey : '';
    if (this.pushKey) {
      webpush.setVapidDetails(push.subject, push.publicKey, push.privateKey);
    }
  }

  /** Whether it was new: a key that was used before does nothing. */
  async notify(userId: number, input: NotifyInput): Promise<boolean> {
    const [result] = await this.db
      .insert(notification)
      .ignore()
      .values({ userId, day: today(), ...input });
    if (!result.affectedRows) return false;
    if (PUSHED.includes(input.type)) {
      await this.push(userId, input).catch((error) =>
        this.logger.warn(`Pushing failed: ${String(error)}`),
      );
    }
    return true;
  }

  /** What was sent today, and how many of those weren't pushed. */
  async sentToday(userId: number): Promise<{ quiet: number; keys: string[] }> {
    const rows = await this.db
      .select({ key: notification.key, type: notification.type })
      .from(notification)
      .where(
        and(eq(notification.userId, userId), eq(notification.day, today())),
      );
    return {
      quiet: rows.filter(({ type }) => !PUSHED.includes(type)).length,
      keys: rows.map(({ key }) => key),
    };
  }

  async list(userId: number): Promise<NotificationListDto> {
    const [rows, [{ unread }]] = await Promise.all([
      this.db
        .select()
        .from(notification)
        .where(eq(notification.userId, userId))
        .orderBy(desc(notification.id))
        .limit(LISTED),
      this.db
        .select({ unread: count() })
        .from(notification)
        .where(and(eq(notification.userId, userId), eq(notification.read, 0))),
    ]);
    return { unread: Number(unread), items: rows.map(toDto) };
  }

  /** Today's latest unread one, for the Today screen (which asks the
   * daily ones itself). */
  async latestToday(userId: number): Promise<NotificationDto | null> {
    const [row] = await this.db
      .select()
      .from(notification)
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.day, today()),
          eq(notification.read, 0),
          notInArray(notification.type, PUSHED),
        ),
      )
      .orderBy(desc(notification.id))
      .limit(1);
    return row ? toDto(row) : null;
  }

  async markRead(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .update(notification)
        .set({ read: 1 })
        .where(and(eq(notification.id, id), eq(notification.userId, userId))),
    );
  }

  async markAllRead(userId: number): Promise<void> {
    await this.db
      .update(notification)
      .set({ read: 1 })
      .where(eq(notification.userId, userId));
  }

  /** The key a browser subscribes with; empty when push isn't set up. */
  publicKey(): string {
    return this.pushKey;
  }

  async subscribe(userId: number, dto: PushSubscriptionInputDto) {
    await this.db
      .delete(pushSubscription)
      .where(eq(pushSubscription.endpoint, dto.endpoint));
    await this.db.insert(pushSubscription).values({
      userId,
      endpoint: dto.endpoint,
      p256dh: dto.keys.p256dh,
      auth: dto.keys.auth,
    });
  }

  async unsubscribe(userId: number, endpoint: string): Promise<void> {
    await this.db
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.userId, userId),
          eq(pushSubscription.endpoint, endpoint),
        ),
      );
  }

  private async push(userId: number, { title, body, path, key }: NotifyInput) {
    if (!this.pushKey) return;
    const subscriptions = await this.db
      .select()
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId));
    const gone: number[] = [];
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify({ title, body, url: path, tag: key }),
          // A reminder that arrives hours late only annoys
          { TTL: 2 * 60 * 60, timeout: 10_000 },
        );
      } catch (error) {
        // Unsubscribed or expired: not tried again
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(sub.id);
        else this.logger.warn(`Push failed (${status ?? 'no status'})`);
      }
    }
    if (gone.length) {
      await this.db
        .delete(pushSubscription)
        .where(inArray(pushSubscription.id, gone));
    }
  }
}

const toDto = (row: typeof notification.$inferSelect): NotificationDto => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  path: row.path,
  read: row.read === 1,
  // Stored in UTC: sent as such, so the browser shows it in its own time
  createdAt: `${row.createdAt.replace(' ', 'T')}Z`,
});
