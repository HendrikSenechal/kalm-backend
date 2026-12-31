import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, between, desc, eq, inArray } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { friend, hangout, hangoutFriend } from '../drizzle/schema';
import { daysBetween, today } from '../common/dates';
import { assertFound } from '../common/found';
import { PhotoService } from '../photo/photo.service';
import { SaveFriendDto, SaveHangoutDto } from './friend.dto';
import { type ToSee, toSee } from './friend.rules';

/** Days until the next birthday; 29 February is on 1 March in other years. */
export function daysToBirthday(birthday: string, from: string): number {
  const year = Number(from.slice(0, 4));
  const inYear = (y: number) =>
    new Date(
      Date.UTC(
        y,
        Number(birthday.slice(5, 7)) - 1,
        Number(birthday.slice(8, 10)),
      ),
    )
      .toISOString()
      .slice(0, 10);
  const next = inYear(year) >= from ? inYear(year) : inYear(year + 1);
  return daysBetween(from, next);
}

@Injectable()
export class FriendService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly photos: PhotoService,
  ) {}

  /**
   * The friends, longest past their "I'd like to see them" first. Calls
   * count as having been in touch, but not as having seen them.
   */
  async getAll(userId: number) {
    const [friends, hangouts] = await Promise.all([
      this.db
        .select()
        .from(friend)
        .where(eq(friend.userId, userId))
        .orderBy(asc(friend.name)),
      this.db
        .select({
          friendId: hangoutFriend.friendId,
          day: hangout.day,
          kind: hangout.kind,
          feeling: hangout.feeling,
        })
        .from(hangoutFriend)
        .innerJoin(hangout, eq(hangout.id, hangoutFriend.hangoutId))
        .where(eq(hangout.userId, userId)),
    ]);
    const now = today();
    return friends
      .map(({ userId: _, photo: _PHOTO, createdAt, ...row }) => {
        const own = hangouts.filter(({ friendId }) => friendId === row.id);
        const past = own.filter(({ day }) => day <= now);
        const latest = (days: (string | null)[]) =>
          days
            .filter((day) => day !== null)
            .sort()
            .at(-1) ?? null;
        const lastHangout = latest(
          past.filter(({ kind }) => kind === 'in_person').map(({ day }) => day),
        );
        const lastSeen = latest([lastHangout, row.seenOn]);
        const lastDay = latest([lastSeen, ...past.map(({ day }) => day)]);
        const feelings = own
          .map(({ feeling }) => feeling)
          .filter((feeling) => feeling !== null);
        // Never seen yet: counted from when they were added
        const since = daysBetween(lastDay ?? createdAt.slice(0, 10), now);
        return {
          ...row,
          inactive: row.inactive === 1,
          withGroup: row.withGroup === 1,
          lastHangout,
          lastSeen,
          seenDaysAgo: lastSeen ? daysBetween(lastSeen, now) : null,
          lastDay,
          daysAgo: lastDay ? daysBetween(lastDay, now) : null,
          // How far past the target: 0 and up means it's time
          overdue:
            row.everyDays === null || row.inactive
              ? null
              : since - row.everyDays,
          feeling: feelings.length
            ? feelings.reduce((sum, value) => sum + value, 0) / feelings.length
            : null,
          hangouts: own.length,
          birthdayIn: row.birthday ? daysToBirthday(row.birthday, now) : null,
        };
      })
      .sort(
        (a, b) =>
          (b.overdue ?? -Infinity) - (a.overdue ?? -Infinity) ||
          a.name.localeCompare(b.name),
      );
  }

  /** With where to find their photo: for the app only, never for an AI. */
  async withPhotos<T extends { id: number }>(userId: number, rows: T[]) {
    const photos = await this.db
      .select({ id: friend.id, photo: friend.photo })
      .from(friend)
      .where(eq(friend.userId, userId));
    return rows.map((row) => ({
      ...row,
      photo: this.photos.getPath(
        photos.find(({ id }) => id === row.id)?.photo ?? null,
      ),
    }));
  }

  /** Another photo, or none (null); the old one goes. */
  async setPhoto(
    userId: number,
    id: number,
    file: Express.Multer.File | undefined | null,
  ): Promise<void> {
    const old = await this.getPhoto(userId, id);
    const photo = file === null ? null : await this.photos.save('friend', file);
    await this.db
      .update(friend)
      .set({ photo })
      .where(and(eq(friend.id, id), eq(friend.userId, userId)));
    await this.photos.remove(old);
  }

  private async getPhoto(userId: number, id: number): Promise<string | null> {
    const [found] = await this.db
      .select({ photo: friend.photo })
      .from(friend)
      .where(and(eq(friend.id, id), eq(friend.userId, userId)));
    if (!found) throw new NotFoundException('No such friend');
    return found.photo;
  }

  /** Without the inactive ones: for everything that asks about them. */
  async getActive(userId: number) {
    return (await this.getAll(userId)).filter(({ inactive }) => !inactive);
  }

  /** Who to suggest: friends, and groups for those only met there. */
  async getToSee(userId: number): Promise<ToSee[]> {
    return toSee(await this.getActive(userId));
  }

  getNames(userId: number): Promise<{ id: number; name: string }[]> {
    return this.db
      .select({ id: friend.id, name: friend.name })
      .from(friend)
      .where(eq(friend.userId, userId))
      .orderBy(asc(friend.name));
  }

  async getOne(userId: number, id: number) {
    const found = (await this.getAll(userId)).find((row) => row.id === id);
    if (!found) throw new NotFoundException('No such friend');
    const ids = await this.db
      .select({ id: hangoutFriend.hangoutId })
      .from(hangoutFriend)
      .where(eq(hangoutFriend.friendId, id));
    return {
      ...found,
      timeline: await this.hangouts(
        userId,
        ids.map((row) => row.id),
      ),
    };
  }

  async getHangouts(userId: number, from: string, to: string) {
    const rows = await this.db
      .select({ id: hangout.id })
      .from(hangout)
      .where(and(eq(hangout.userId, userId), between(hangout.day, from, to)));
    return this.hangouts(
      userId,
      rows.map((row) => row.id),
    );
  }

  // These hangouts, newest first, each with who was there
  private async hangouts(userId: number, ids: number[]) {
    if (!ids.length) return [];
    const [rows, people] = await Promise.all([
      this.db
        .select()
        .from(hangout)
        .where(and(eq(hangout.userId, userId), inArray(hangout.id, ids)))
        .orderBy(desc(hangout.day), desc(hangout.id)),
      this.db
        .select({
          hangoutId: hangoutFriend.hangoutId,
          id: friend.id,
          name: friend.name,
        })
        .from(hangoutFriend)
        .innerJoin(friend, eq(friend.id, hangoutFriend.friendId))
        .where(inArray(hangoutFriend.hangoutId, ids))
        .orderBy(asc(friend.name)),
    ]);
    return rows.map(({ userId: _, ...row }) => ({
      ...row,
      friends: people
        .filter(({ hangoutId }) => hangoutId === row.id)
        .map(({ id, name }) => ({ id, name })),
    }));
  }

  async create(userId: number, dto: SaveFriendDto): Promise<{ id: number }> {
    assertPast(dto.seenOn);
    const [{ id }] = await this.db
      .insert(friend)
      .values({ ...toRow(dto), userId })
      .$returningId();
    return { id };
  }

  async update(userId: number, id: number, dto: SaveFriendDto): Promise<void> {
    assertPast(dto.seenOn);
    assertFound(
      await this.db
        .update(friend)
        .set(toRow(dto))
        .where(and(eq(friend.id, id), eq(friend.userId, userId))),
    );
  }

  /** Last seen on this day, by hand. */
  async setSeen(userId: number, id: number, day: string): Promise<void> {
    assertPast(day);
    assertFound(
      await this.db
        .update(friend)
        .set({ seenOn: day })
        .where(and(eq(friend.id, id), eq(friend.userId, userId))),
    );
  }

  /**
   * The hangout of something in the planner, once that's ticked off. Without
   * friends it goes again, unless you wrote something with it.
   */
  async saveFromPlan(
    userId: number,
    plannerItemId: number,
    dto: SaveHangoutDto,
  ): Promise<void> {
    const [linked] = await this.db
      .select()
      .from(hangout)
      .where(
        and(
          eq(hangout.userId, userId),
          eq(hangout.plannerItemId, plannerItemId),
        ),
      );
    if (!dto.friendIds.length) {
      if (linked && linked.feeling === null && !linked.note) {
        await this.removeHangout(userId, linked.id);
      }
      return;
    }
    if (linked) {
      const { feeling, note } = linked;
      await this.saveHangout(userId, { ...dto, feeling, note }, linked.id);
      return;
    }
    // Added by hand already
    const there = await this.getHangouts(userId, dto.day, dto.day);
    const isThere = there.some(
      ({ kind, friends }) =>
        kind === dto.kind &&
        dto.friendIds.every((id) => friends.some((one) => one.id === id)),
    );
    if (isThere) return;
    const { id } = await this.saveHangout(userId, dto);
    await this.db
      .update(hangout)
      .set({ plannerItemId })
      .where(eq(hangout.id, id));
  }

  async remove(userId: number, id: number): Promise<void> {
    const photo = await this.getPhoto(userId, id);
    assertFound(
      await this.db
        .delete(friend)
        .where(and(eq(friend.id, id), eq(friend.userId, userId))),
    );
    await this.photos.remove(photo);
  }

  /** Logs a hangout, or changes one (`id`). */
  async saveHangout(
    userId: number,
    { friendIds, ...dto }: SaveHangoutDto,
    id?: number,
  ): Promise<{ id: number }> {
    const own = await this.db
      .select({ id: friend.id })
      .from(friend)
      .where(and(eq(friend.userId, userId), inArray(friend.id, friendIds)));
    if (own.length !== friendIds.length) {
      throw new BadRequestException('Not all of these friends exist');
    }
    const values = {
      day: dto.day,
      kind: dto.kind,
      activity: dto.activity || null,
      feeling: dto.feeling ?? null,
      note: dto.note || null,
    };
    return this.db.transaction(async (tx) => {
      let hangoutId = id;
      if (hangoutId) {
        assertFound(
          await tx
            .update(hangout)
            .set(values)
            .where(and(eq(hangout.id, hangoutId), eq(hangout.userId, userId))),
        );
        await tx
          .delete(hangoutFriend)
          .where(eq(hangoutFriend.hangoutId, hangoutId));
      } else {
        const [created] = await tx
          .insert(hangout)
          .values({ ...values, userId })
          .$returningId();
        hangoutId = created.id;
      }
      await tx
        .insert(hangoutFriend)
        .values(friendIds.map((friendId) => ({ hangoutId, friendId })));
      return { id: hangoutId };
    });
  }

  async removeHangout(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(hangout)
        .where(and(eq(hangout.id, id), eq(hangout.userId, userId))),
    );
  }
}

const assertPast = (day?: string | null): void => {
  if (day && day > today()) {
    throw new BadRequestException('That day is still to come');
  }
};

// Undefined isn't saved, so stays as it was
const toFlag = (value?: boolean) =>
  value === undefined ? undefined : value ? 1 : 0;

const toRow = (dto: SaveFriendDto) => ({
  name: dto.name,
  group: dto.group || null,
  everyDays: dto.everyDays ?? null,
  birthday: dto.birthday ?? null,
  // Undefined isn't saved, so stays as it was
  seenOn: dto.seenOn,
  notes: dto.notes || null,
  inactive: toFlag(dto.inactive),
  withGroup: toFlag(dto.withGroup),
});
