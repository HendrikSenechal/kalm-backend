import { randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, between, eq, gte } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  anchorDay,
  friend,
  goal,
  habit,
  plannerItem,
  todo,
  user,
} from '../drizzle/schema';
import { type Area, type Slot } from '../drizzle/schema.types';
import { addDays, fromMinutes, today, toMinutes } from '../common/dates';
import { type CalendarColor, DEFAULT_CALENDAR_COLOR } from '../common/enums';
import { assertFound } from '../common/found';
import { FriendService } from '../friend/friend.service';
import { type RoutineDto } from '../routine/routine.dto';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { buildFeed, type FeedEvent } from './calendar-feed';
import { CalendarReaderService } from './calendar-reader.service';
import { type AnchorDay } from './anchors';
import {
  AddCalendarDto,
  AnchorTimeDto,
  SavePlannerItemDto,
} from './planner.dto';
import { aboutOf, friendsIn, isCall, isWork, type Known } from './topic';

const FEED_DAYS_BACK = 60;
const EVER = '9999-12-31';
const MOST_CALENDARS = 10;

@Injectable()
export class PlannerService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly calendars: CalendarReaderService,
    private readonly users: UserService,
    private readonly friends: FriendService,
    private readonly routines: RoutineService,
    private readonly config: ConfigService,
  ) {}

  async getOwn(userId: number, from: string, to: string) {
    const rows = await this.db
      .select()
      .from(plannerItem)
      .where(
        and(eq(plannerItem.userId, userId), between(plannerItem.day, from, to)),
      )
      .orderBy(
        asc(plannerItem.day),
        asc(plannerItem.startTime),
        asc(plannerItem.id),
      );
    return rows.map(({ userId: _, done, ...row }) => ({
      ...row,
      done: done === 1,
    }));
  }

  /** Your own items, with what each is about. */
  async getAbout(userId: number, from: string, to: string) {
    const items = await this.getOwn(userId, from, to);
    const about = await this.describe(userId, items);
    return items.map((item, index) => ({ ...item, about: about[index] }));
  }

  /** What these are about, for their colour, and who they're with. */
  async describe(
    userId: number,
    items: Pick<
      typeof plannerItem.$inferSelect,
      'title' | 'topic' | 'friendIds'
    >[],
  ) {
    const { areas } = await this.users.getSettings(userId);
    const [known, friends] = await Promise.all([
      this.known(userId, areas),
      this.friends.getNames(userId),
    ]);
    return items.map((item) => {
      const friendIds = friendsIn(item, friends);
      return { ...aboutOf(item, known, friendIds.length > 0), friendIds };
    });
  }

  /** Your own items and the appointments in your calendars. */
  async getRange(userId: number, from: string, to: string) {
    const { calendars, calendarBlocks } = await this.users.getSettings(userId);
    const [items, routineDays, anchorDays, events] = await Promise.all([
      this.getAbout(userId, from, to),
      this.routines.getDays(userId, from, to),
      this.getAnchorDays(userId, from, to),
      this.calendars.getRange(calendars, calendarBlocks, from, to),
    ]);
    return {
      items,
      events: events.items,
      failedCalendars: events.failed,
      // Where a routine is at another time than usual
      routineDays,
      // And a meal
      anchorDays,
    };
  }

  getAnchorDays(
    userId: number,
    from: string,
    to: string,
  ): Promise<AnchorDay[]> {
    return this.db
      .select({
        name: anchorDay.name,
        day: anchorDay.day,
        startTime: anchorDay.startTime,
      })
      .from(anchorDay)
      .where(
        and(eq(anchorDay.userId, userId), between(anchorDay.day, from, to)),
      );
  }

  async moveAnchor(
    userId: number,
    { name, day, startTime }: AnchorTimeDto,
  ): Promise<void> {
    const { rhythm } = await this.users.getSettings(userId);
    if (!rhythm.anchors.some((anchor) => anchor.name === name)) {
      throw new NotFoundException('No such moment in your settings');
    }
    if (!startTime) {
      await this.db
        .delete(anchorDay)
        .where(
          and(
            eq(anchorDay.userId, userId),
            eq(anchorDay.name, name),
            eq(anchorDay.day, day),
          ),
        );
      return;
    }
    await this.db
      .insert(anchorDay)
      .values({ userId, name, day, startTime })
      .onDuplicateKeyUpdate({ set: { startTime } });
  }

  /** Reads it first, so a wrong link is noticed straight away. */
  async addCalendar(
    userId: number,
    { name, url, color = DEFAULT_CALENDAR_COLOR }: AddCalendarDto,
  ) {
    const settings = await this.users.getSettings(userId);
    if (settings.calendars.some((calendar) => calendar.url === url)) {
      throw new BadRequestException('You have this calendar already');
    }
    if (settings.calendars.length >= MOST_CALENDARS) {
      throw new BadRequestException(`At most ${MOST_CALENDARS} calendars`);
    }
    const daysAhead = await this.calendars.check(url);
    const id = randomUUID();
    await this.users.saveSettings(userId, {
      ...settings,
      calendars: [...settings.calendars, { id, name, url, color }],
    });
    return { id, daysAhead };
  }

  async colorCalendar(
    userId: number,
    id: string,
    color: CalendarColor,
  ): Promise<void> {
    const settings = await this.users.getSettings(userId);
    if (!settings.calendars.some((one) => one.id === id)) {
      throw new NotFoundException('No such calendar');
    }
    await this.users.saveSettings(userId, {
      ...settings,
      calendars: settings.calendars.map((one) =>
        one.id === id ? { ...one, color } : one,
      ),
    });
  }

  async removeCalendar(userId: number, id: string): Promise<void> {
    const settings = await this.users.getSettings(userId);
    const calendars = settings.calendars.filter((one) => one.id !== id);
    if (calendars.length === settings.calendars.length) {
      throw new NotFoundException('No such calendar');
    }
    await this.users.saveSettings(userId, { ...settings, calendars });
  }

  // Only the names, to see what an item is about
  private async known(userId: number, areas: Area[]): Promise<Known> {
    const [habits, goals, todos, friends] = await Promise.all([
      this.db
        .select({ name: habit.name, icon: habit.icon, sport: habit.sport })
        .from(habit)
        .where(eq(habit.userId, userId)),
      this.db
        .select({
          id: goal.id,
          title: goal.title,
          term: goal.term,
          goalId: goal.goalId,
          areaId: goal.areaId,
        })
        .from(goal)
        .where(eq(goal.userId, userId)),
      this.db
        .select({
          title: todo.title,
          term: todo.term,
          goalId: todo.goalId,
          areaId: todo.areaId,
        })
        .from(todo)
        .where(eq(todo.userId, userId)),
      this.db
        .select({ name: friend.name })
        .from(friend)
        .where(eq(friend.userId, userId)),
    ]);
    return {
      habits,
      goals: goals.map((row) => ({
        name: row.title,
        isShort: row.term === 'short',
        isWork: isWork(row, goals, areas),
      })),
      todos: todos.map((row) => ({
        name: row.title,
        // Else that of its goal
        isShort:
          (row.term ?? goals.find(({ id }) => id === row.goalId)?.term) ===
          'short',
        isWork: isWork(row, goals, areas),
      })),
      friends: friends.map(({ name }) => name),
    };
  }

  async create(userId: number, dto: SavePlannerItemDto) {
    const [{ id }] = await this.db
      .insert(plannerItem)
      .values({ ...toRow(dto), userId })
      .$returningId();
    await this.logSeen(userId, id);
    return { id };
  }

  async update(userId: number, id: number, dto: SavePlannerItemDto) {
    const before = await this.getItem(userId, id);
    assertFound(
      await this.db
        .update(plannerItem)
        .set(toRow(dto))
        .where(and(eq(plannerItem.id, id), eq(plannerItem.userId, userId))),
    );
    await this.logSeen(userId, id, before);
  }

  /** Only another time, on the same day. */
  async setTime(
    userId: number,
    id: number,
    { startTime, endTime }: Slot,
  ): Promise<void> {
    await this.db
      .update(plannerItem)
      .set({ startTime, endTime })
      .where(and(eq(plannerItem.id, id), eq(plannerItem.userId, userId)));
  }

  private async getItem(userId: number, id: number) {
    const [row] = await this.db
      .select()
      .from(plannerItem)
      .where(and(eq(plannerItem.id, id), eq(plannerItem.userId, userId)));
    return row as typeof row | undefined;
  }

  // Ticking off something with friends is having seen them
  private async logSeen(
    userId: number,
    id: number,
    before?: typeof plannerItem.$inferSelect,
  ): Promise<void> {
    const item = await this.getItem(userId, id);
    if (!item || (!item.done && !before?.done)) return;
    const friends = await this.friends.getNames(userId);
    const friendIds = item.done ? friendsIn(item, friends) : [];
    const same =
      before?.done === item.done &&
      before.day === item.day &&
      before.title === item.title &&
      String(friendsIn(before, friends)) === String(friendIds);
    if (same) return;
    await this.friends.saveFromPlan(userId, id, {
      friendIds,
      day: item.day > today() ? today() : item.day,
      kind: isCall(item.title) ? 'call' : 'in_person',
      activity: item.title,
    });
  }

  async remove(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(plannerItem)
        .where(and(eq(plannerItem.id, id), eq(plannerItem.userId, userId))),
    );
  }

  /** The address of your feed; `renew` ends the old one. */
  async feedUrl(userId: number, renew = false): Promise<{ url: string }> {
    const [row] = await this.db
      .select({ token: user.calendarToken })
      .from(user)
      .where(eq(user.id, userId));
    let token = row?.token;
    if (!token || renew) {
      token = randomBytes(32).toString('base64url');
      await this.db
        .update(user)
        .set({ calendarToken: token })
        .where(eq(user.id, userId));
    }
    return {
      url: `${this.config.get<string>('apiUrl')}/api/calendar-feed/${token}.ics`,
    };
  }

  /** Your items, routines with a fixed time and birthdays. */
  async feed(token: string): Promise<string> {
    const [account] = await this.db
      .select({ id: user.id, active: user.active })
      .from(user)
      .where(eq(user.calendarToken, token));
    if (!account?.active) throw new NotFoundException('No such calendar');
    const [items, routines, moved, friends] = await Promise.all([
      this.db
        .select()
        .from(plannerItem)
        .where(
          and(
            eq(plannerItem.userId, account.id),
            gte(plannerItem.day, addDays(today(), -FEED_DAYS_BACK)),
          ),
        ),
      this.routines.getAll(account.id),
      this.routines.getDays(account.id, today(), EVER),
      this.friends.getActive(account.id),
    ]);
    const events: FeedEvent[] = [
      ...items.map((item) => ({
        uid: `item-${item.id}`,
        title: item.title,
        day: item.day,
        startTime: item.startTime,
        endTime: item.endTime,
        notes: item.notes,
      })),
      ...routines
        .filter(({ startTime }) => startTime)
        .map((routine) => ({
          ...toEvent(routine, routine.startTime!),
          uid: `routine-${routine.id}`,
          day: today(),
          repeat: 'DAILY' as const,
          except: moved
            .filter(({ routineId }) => routineId === routine.id)
            .map(({ day }) => day),
        })),
      // At another time on that one day
      ...moved.flatMap(({ routineId, day, startTime }) =>
        routines
          .filter(({ id }) => id === routineId)
          .map((routine) => ({
            ...toEvent(routine, startTime),
            uid: `routine-${routineId}-${day}`,
            day,
          })),
      ),
      ...friends
        .filter(({ birthday }) => birthday)
        .map(({ id, name, birthday }) => ({
          uid: `birthday-${id}`,
          title: `${name}'s birthday`,
          day: birthday!,
          startTime: null,
          endTime: null,
          notes: null,
          repeat: 'YEARLY' as const,
        })),
    ];
    return buildFeed(events);
  }
}

const toEvent = ({ name, steps }: RoutineDto, startTime: string) => {
  const minutes = steps.reduce((sum, step) => sum + (step.minutes ?? 0), 0);
  return {
    title: name,
    startTime,
    endTime: fromMinutes(toMinutes(startTime) + (minutes || 30)),
    notes: steps.map((step) => step.name).join('\n'),
  };
};

const toRow = (dto: SavePlannerItemDto) => ({
  title: dto.title,
  day: dto.day,
  startTime: dto.startTime ?? null,
  endTime: dto.startTime ? (dto.endTime ?? null) : null,
  notes: dto.notes || null,
  done: dto.done ? 1 : 0,
  topic: dto.topic ?? null,
  // Undefined isn't saved, so stays as it was
  friendIds: dto.friendIds,
});
