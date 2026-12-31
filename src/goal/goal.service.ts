import { BadRequestException, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { goal, todo } from '../drizzle/schema';
import { addDays, today } from '../common/dates';
import { type GoalTerm, takesLonger } from '../common/enums';
import { assertFound } from '../common/found';
import { UserService } from '../user/user.service';
import { SaveGoalDto, SaveTodoDto } from './goal.dto';
import { arrange, forToday, isNear, termFor } from './goal.rules';

const DONE_SHOWN_DAYS = 14;

/** To-dos and the goals they work towards, most important first. */
@Injectable()
export class GoalService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly users: UserService,
  ) {}

  async getAll(userId: number) {
    const [{ areas }, goals, todos] = await Promise.all([
      this.users.getSettings(userId),
      this.db.select().from(goal).where(eq(goal.userId, userId)),
      this.db.select().from(todo).where(eq(todo.userId, userId)),
    ]);
    return { areas, ...arrange(goals, todos, areas) };
  }

  /** Without the to-dos that were done a while ago. */
  async getCurrent(userId: number) {
    const all = await this.getAll(userId);
    const from = addDays(today(), -DONE_SHOWN_DAYS);
    return {
      ...all,
      todos: all.todos.filter(({ doneDay }) => !doneDay || doneDay >= from),
    };
  }

  /** Every to-do that's done, the latest first. */
  async getArchive(userId: number) {
    return (await this.getAll(userId)).todos
      .filter(({ done }) => done)
      .sort((a, b) => b.doneDay!.localeCompare(a.doneDay!) || b.id - a.id);
  }

  /** The to-dos for today, and the goals whose day is near. */
  async getToday(userId: number, day: string) {
    const { todos, goals } = await this.getAll(userId);
    return {
      todos: forToday(todos, day),
      goals: goals.filter(
        (row) =>
          !row.done && row.day !== null && isNear(row.day, row.term, day),
      ),
    };
  }

  /** What's still open and has to be done on that day. */
  getOpenOn(userId: number, day: string) {
    return this.db
      .select()
      .from(todo)
      .where(
        and(eq(todo.userId, userId), eq(todo.day, day), isNull(todo.doneDay)),
      );
  }

  async createGoal(userId: number, dto: SaveGoalDto) {
    await this.check(userId, dto, dto.term);
    const [{ id }] = await this.db
      .insert(goal)
      .values({
        ...goalRow(dto),
        userId,
        doneDay: dto.done ? today() : null,
      })
      .$returningId();
    return { id };
  }

  async updateGoal(userId: number, id: number, dto: SaveGoalDto) {
    if (dto.goalId === id) {
      throw new BadRequestException("A goal can't be part of itself");
    }
    await this.check(userId, dto, dto.term);
    assertFound(
      await this.db
        .update(goal)
        .set({
          ...goalRow(dto),
          // The day it was done first
          doneDay: dto.done ? sql`coalesce(${goal.doneDay}, ${today()})` : null,
        })
        .where(and(eq(goal.id, id), eq(goal.userId, userId))),
    );
  }

  /** Its to-dos and smaller goals stay. */
  async removeGoal(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(goal)
        .where(and(eq(goal.id, id), eq(goal.userId, userId))),
    );
  }

  async createTodo(userId: number, dto: SaveTodoDto) {
    await this.check(userId, dto);
    const [{ id }] = await this.db
      .insert(todo)
      .values({
        ...todoRow(dto),
        userId,
        doneDay: dto.done ? today() : null,
      })
      .$returningId();
    return { id };
  }

  async updateTodo(userId: number, id: number, dto: SaveTodoDto) {
    await this.check(userId, dto);
    assertFound(
      await this.db
        .update(todo)
        .set({
          ...todoRow(dto),
          doneDay: dto.done ? sql`coalesce(${todo.doneDay}, ${today()})` : null,
        })
        .where(and(eq(todo.id, id), eq(todo.userId, userId))),
    );
  }

  async removeTodo(userId: number, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(todo)
        .where(and(eq(todo.id, id), eq(todo.userId, userId))),
    );
  }

  // The goal has to be your own, and the area one of yours
  private async check(
    userId: number,
    { goalId, areaId }: SaveTodoDto,
    term?: GoalTerm,
  ) {
    if (areaId) {
      const { areas } = await this.users.getSettings(userId);
      if (!areas.some(({ id }) => id === areaId)) {
        throw new BadRequestException(
          `No such area; there are: ${areas.map(({ id, name }) => `${id} (${name})`).join(', ')}`,
        );
      }
    }
    if (!goalId) return;
    const [found] = await this.db
      .select({ term: goal.term })
      .from(goal)
      .where(and(eq(goal.id, goalId), eq(goal.userId, userId)));
    if (!found) throw new BadRequestException('No such goal');
    if (term && !takesLonger(found.term, term)) {
      throw new BadRequestException(
        'A goal can only be part of one that takes longer: short, medium, long',
      );
    }
  }
}

const goalRow = (dto: SaveGoalDto) => ({
  title: dto.title,
  term: dto.term,
  goalId: dto.goalId ?? null,
  areaId: dto.areaId || null,
  why: dto.why || null,
  day: dto.day ?? null,
});

const todoRow = (dto: SaveTodoDto) => ({
  title: dto.title,
  goalId: dto.goalId ?? null,
  term: dto.goalId ? null : (dto.term ?? termFor(dto.day ?? null, today())),
  areaId: dto.areaId || null,
  notes: dto.notes || null,
  day: dto.day ?? null,
  // Without a day there's no moment to remind you
  time: (dto.day && dto.time) || null,
});
