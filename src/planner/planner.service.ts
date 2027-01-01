import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, between, eq } from 'drizzle-orm';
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
} from '../drizzle/schema';
import { type Area, type Slot } from '../drizzle/schema.types';
import { today } from '../common/dates';
import { assertFound } from '../common/found';
import { FriendService } from '../friend/friend.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { CalendarReaderService } from './calendar-reader.service';
import { type AnchorDay } from './anchors';
import { AnchorTimeDto, SavePlannerItemDto } from './planner.dto';
import { plannedAs } from './planned-sport';
import { aboutOf, friendsIn, isCall, isWork, type Known } from './topic';

@Injectable()
export class PlannerService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly calendars: CalendarReaderService,
    private readonly users: UserService,
    private readonly friends: FriendService,
    private readonly routines: RoutineService,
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

  /** Ticks off what a workout was planned as. */
  async tickOffSport(
    userId: number,
    workout: { type: string; day: string; time: string },
    times: number,
  ): Promise<void> {
    const items = await this.getOwn(userId, workout.day, workout.day);
    const planned = plannedAs(items, workout, times);
    if (!planned) return;
    const before = await this.getItem(userId, planned.id);
    await this.db
      .update(plannerItem)
      .set({ done: 1 })
      .where(
        and(eq(plannerItem.id, planned.id), eq(plannerItem.userId, userId)),
      );
    await this.logSeen(userId, planned.id, before);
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
}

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
