import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, eq, like, sql } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { idea, noteList } from '../drizzle/schema';
import { type ListKey, LISTS, type NoteTone } from '../common/enums';
import { assertFound } from '../common/found';
import { SaveIdeaDto, SaveListDto, SaveNoteDto } from './idea.dto';

const MOST_LISTS = 30;
const FIRST_TONE: NoteTone = 'purple';

export const isListKey = (value: string): value is ListKey =>
  Object.hasOwn(LISTS, value) || /^n[1-9]\d{0,8}$/.test(value);
const keyOf = (id: number): ListKey => `n${id}`;
// Only of a list of your own
const idOf = (list: ListKey): number | null =>
  list.startsWith('n') ? Number(list.slice(1)) : null;
const isSame = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Notes: lists to tick off. Two are always there, the others you make. */
@Injectable()
export class IdeaService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** Those that are always there first, then your own. */
  async getLists(userId: number) {
    const own = await this.getOwnLists(userId);
    return [
      { key: 'reading', name: LISTS.reading, tone: null, own: false },
      { key: 'ideas', name: LISTS.ideas, tone: null, own: false },
      ...own.map(({ id, name, tone }) => ({
        key: keyOf(id),
        name,
        tone,
        own: true,
      })),
    ];
  }

  getOwnLists(userId: number) {
    return this.db
      .select({ id: noteList.id, name: noteList.name, tone: noteList.tone })
      .from(noteList)
      .where(eq(noteList.userId, userId))
      .orderBy(asc(noteList.id));
  }

  async createList(userId: number, { name, tone }: SaveListDto) {
    await this.checkName(userId, name);
    const [{ lists }] = await this.db
      .select({ lists: count() })
      .from(noteList)
      .where(eq(noteList.userId, userId));
    if (lists >= MOST_LISTS) {
      throw new BadRequestException(`At most ${MOST_LISTS} lists`);
    }
    const [{ id }] = await this.db
      .insert(noteList)
      .values({ userId, name, tone: tone ?? FIRST_TONE })
      .$returningId();
    return { id, key: keyOf(id) };
  }

  async updateList(
    userId: number,
    list: ListKey,
    { name, tone }: SaveListDto,
  ): Promise<void> {
    const id = ownId(list);
    await this.checkName(userId, name, id);
    assertFound(
      await this.db
        .update(noteList)
        .set({ name, tone })
        .where(and(eq(noteList.id, id), eq(noteList.userId, userId))),
    );
  }

  async removeList(userId: number, list: ListKey): Promise<void> {
    const id = ownId(list);
    await this.db.transaction(async (tx) => {
      assertFound(
        await tx
          .delete(noteList)
          .where(and(eq(noteList.id, id), eq(noteList.userId, userId))),
      );
      await tx
        .delete(idea)
        .where(and(eq(idea.userId, userId), eq(idea.list, list)));
    });
  }

  // Two of the same name can't be told apart
  private async checkName(
    userId: number,
    name: string,
    id?: number,
  ): Promise<void> {
    const own = await this.getOwnLists(userId);
    const taken = [
      ...Object.values(LISTS),
      ...own.filter((list) => list.id !== id).map((list) => list.name),
    ];
    if (taken.some((other) => isSame(other, name))) {
      throw new BadRequestException('You have a list with that name already');
    }
  }

  private async assertList(userId: number, list: ListKey): Promise<void> {
    const id = idOf(list);
    if (id === null) return;
    const own = await this.getOwnLists(userId);
    if (!own.some((one) => one.id === id)) {
      throw new NotFoundException('No such list');
    }
  }

  /** What's on all lists of your own, with the name of its list. */
  async getNotes(userId: number) {
    const [lists, rows] = await Promise.all([
      this.getOwnLists(userId),
      this.db
        .select()
        .from(idea)
        .where(and(eq(idea.userId, userId), like(idea.list, 'n%')))
        .orderBy(asc(idea.id)),
    ]);
    return rows.map(({ id, title, category, done, list }) => ({
      id,
      list: lists.find((one) => keyOf(one.id) === list)?.name ?? '',
      title,
      category,
      done: done === 1,
    }));
  }

  /** By the name of its list; a new name makes a new list. */
  async saveNote(
    userId: number,
    id: number | null,
    { list: name, ...dto }: SaveNoteDto,
  ): Promise<{ id: number }> {
    // The assistant sometimes gives the list as the category too
    if (dto.category && isSame(dto.category, name)) dto.category = null;
    const own = await this.getOwnLists(userId);
    const known = own.find((one) => isSame(one.name, name));
    const list = known
      ? keyOf(known.id)
      : (await this.createList(userId, { name })).key;
    if (!id) return this.create(userId, list, dto);
    assertFound(
      await this.db
        .update(idea)
        .set({ ...(await this.toRow(userId, list, dto)), list })
        .where(ownNote(userId, id)),
    );
    return { id };
  }

  async removeNote(userId: number, id: number): Promise<void> {
    assertFound(await this.db.delete(idea).where(ownNote(userId, id)));
  }

  /** Oldest first. */
  async getAll(userId: number, list: ListKey) {
    await this.assertList(userId, list);
    const rows = await this.db
      .select({
        id: idea.id,
        title: idea.title,
        done: idea.done,
        category: idea.category,
      })
      .from(idea)
      .where(and(eq(idea.userId, userId), eq(idea.list, list)))
      .orderBy(asc(idea.id));
    return rows.map((row) => ({ ...row, done: row.done === 1 }));
  }

  async create(userId: number, list: ListKey, dto: SaveIdeaDto) {
    await this.assertList(userId, list);
    const [{ id }] = await this.db
      .insert(idea)
      .values({ ...(await this.toRow(userId, list, dto)), userId, list })
      .$returningId();
    return { id };
  }

  async update(
    userId: number,
    list: ListKey,
    id: number,
    dto: SaveIdeaDto,
  ): Promise<void> {
    assertFound(
      await this.db
        .update(idea)
        .set(await this.toRow(userId, list, dto))
        .where(
          and(eq(idea.id, id), eq(idea.userId, userId), eq(idea.list, list)),
        ),
    );
  }

  async remove(userId: number, list: ListKey, id: number): Promise<void> {
    assertFound(
      await this.db
        .delete(idea)
        .where(
          and(eq(idea.id, id), eq(idea.userId, userId), eq(idea.list, list)),
        ),
    );
  }

  async removeDone(userId: number, list: ListKey): Promise<void> {
    await this.db
      .delete(idea)
      .where(
        and(eq(idea.userId, userId), eq(idea.list, list), eq(idea.done, 1)),
      );
  }

  /** A category you had already keeps how you wrote it first. */
  private async toRow(
    userId: number,
    list: ListKey,
    { title, done, category }: SaveIdeaDto,
  ) {
    const name = category?.trim();
    const [known] = name
      ? await this.db
          .select({ category: idea.category })
          .from(idea)
          .where(
            and(
              eq(idea.userId, userId),
              eq(idea.list, list),
              sql`LOWER(${idea.category}) = ${name.toLowerCase()}`,
            ),
          )
          .orderBy(asc(idea.id))
          .limit(1)
      : [];
    return {
      title,
      done: done ? 1 : 0,
      category:
        category === undefined
          ? undefined
          : (known?.category ?? (name || null)),
    };
  }
}

// The two that are always there stay as they are
function ownId(list: ListKey): number {
  const id = idOf(list);
  if (id === null) throw new BadRequestException('This list always stays');
  return id;
}

const ownNote = (userId: number, id: number) =>
  and(eq(idea.id, id), eq(idea.userId, userId), like(idea.list, 'n%'));
