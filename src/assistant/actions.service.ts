import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { type RunTool } from '../ai/free-models';
import { formatDay } from '../common/dates';
import { type ChatAction, type ChatStep } from '../drizzle/schema.types';
import { PlannedDayService } from '../planned-day/planned-day.service';
import { PlannerService } from '../planner/planner.service';
import { ReportService } from '../report/report.service';
import { isKind, type KindName } from './actions.kinds';
import { describeAction } from './actions.rules';
import { PLANNING_GUIDE } from './assistant.prompt';
import { type ChatRow, ChatStore } from './chat.store';
import { DayPlannerService, DAYS } from './day-planner.service';
import { type Key, KindsService } from './kinds.service';
import { LookService } from './look.service';
import { overlapsWith } from './overlaps';
import { Look, MoreTools, Remove, Undo, WriteReport } from './tools';
import { type Turn } from './turn';

const MOST_ACTIONS = 25;
const MOST_LINES = 30;

/**
 * Does in the app what you ask the assistant: with the services and checks of
 * the app's own screens, so it can't save what you couldn't. Everything it
 * does can be undone, and deleting waits for your tap.
 */
@Injectable()
export class ActionsService {
  private readonly logger = new Logger(ActionsService.name);

  constructor(
    private readonly kinds: KindsService,
    private readonly lookup: LookService,
    private readonly days: DayPlannerService,
    private readonly planner: PlannerService,
    private readonly plannedDays: PlannedDayService,
    private readonly reports: ReportService,
    private readonly chat: ChatStore,
  ) {}

  /** Runs one of the tools; what it changed is added to the turn's actions. */
  async run(turn: Turn, name: string, input: unknown): ReturnType<RunTool> {
    try {
      return {
        content: JSON.stringify(await this.carryOut(turn, name, input)),
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return { content: z.prettifyError(error), isError: true };
      }
      if (error instanceof HttpException) {
        return { content: JSON.stringify(error.getResponse()), isError: true };
      }
      // Without the values: they're personal
      this.logger.warn(
        `${name}: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      return { content: 'That did not work', isError: true };
    }
  }

  /** Something in the planner without the AI, and what it's at the same time as. */
  async plan(turn: Turn, item: object): Promise<string[]> {
    return (await this.savePlan(turn, item)).overlaps;
  }

  /** The button on a card: undoes it, or deletes what it asked about. */
  async tap(userId: number, id: number, index: number): Promise<ChatRow> {
    const row = await this.chat.getOne(userId, id);
    const action = row?.data.actions?.[index];
    if (!action?.step) throw new NotFoundException('Nothing to do there');
    await this.step(userId, action.step);
    return this.chat.setAction(row!, index, ended(action));
  }

  private async carryOut(turn: Turn, name: string, input: unknown) {
    switch (name) {
      case 'look':
        return this.lookup.look(turn.userId, Look.parse(input));
      case 'more_tools':
        return this.open(turn, input);
      case 'know_them':
        return this.days.know(turn, input);
      case 'plan_days':
        return this.days.plan(turn, input);
      case 'write_report':
        await this.reports.writeSoon(
          turn.userId,
          WriteReport.parse(input).week,
        );
        return { started: 'They get a notification when it is there' };
    }
    if (turn.actions.length >= MOST_ACTIONS) {
      throw new BadRequestException(
        'That is enough for one message: tell them what is left',
      );
    }
    if (name === 'delete') return this.askToRemove(turn, input);
    if (name === 'undo') return this.undo(turn, input);
    const kind = name.replace(/^save_/, '');
    if (!isKind(kind)) throw new NotFoundException('No such tool');
    return kind === 'plan'
      ? (await this.savePlan(turn, input)).result
      : this.save(turn, kind, input);
  }

  private open(turn: Turn, input: unknown) {
    const { group } = MoreTools.parse(input);
    turn.open.add(group);
    return {
      now: `You have the tools for ${group}`,
      ...(group === 'planning' && { howToPlan: PLANNING_GUIDE }),
    };
  }

  private async save(
    { userId, actions }: Turn,
    kind: KindName,
    input: unknown,
  ) {
    const action = await this.kinds.save(userId, kind, input);
    actions.push(action);
    return { saved: action.title, key: action.step?.key };
  }

  private async savePlan(turn: Turn, input: unknown) {
    const saved = await this.save(turn, 'plan', input);
    const action = turn.actions.at(-1)!;
    const overlaps = await this.overlaps(turn.userId, action);
    if (!(input as Key).id) {
      const again = await this.days.planAround(turn, action);
      // In place of what plan_days said
      if (again) {
        return {
          overlaps,
          result: { ...again, about: 'Planned again around it' },
        };
      }
    }
    return {
      overlaps,
      result: {
        ...saved,
        ...(overlaps.length && { atTheSameTime: overlaps }),
      },
    };
  }

  /** Of a calendar only its name: what's in it stays private. */
  private async overlaps(userId: number, { step }: ChatAction) {
    const { id } = step!.key;
    const item = (await this.kinds.read(userId, 'plan', { id })) as {
      day: string;
      title: string;
      startTime: string | null;
      endTime: string | null;
    } | null;
    if (!item?.startTime) return [];
    const { items, events } = await this.planner.getRange(
      userId,
      item.day,
      item.day,
    );
    return overlapsWith(item, [
      ...items.filter((other) => other.id !== id && !other.done),
      ...events.map((event) => ({
        ...event,
        title: `Something in the calendar ${event.calendar}`,
      })),
    ]);
  }

  private async askToRemove({ userId, actions }: Turn, input: unknown) {
    const { what, ids, lettingGoId } = Remove.parse(input);
    const found = await Promise.all(
      [...new Set(ids)].map(async (id) => {
        const key: Key = { id, ...(lettingGoId && { lettingGoId }) };
        const values = await this.kinds.read(userId, what, key);
        if (!values) throw new NotFoundException(`No such item: ${id}`);
        return { key, card: describeAction(what, values, {}, false, key) };
      }),
    );
    if (!found.length) throw new BadRequestException('Say which ones');
    const [{ key, card }] = found;
    actions.push({
      ...card,
      ...(found.length > 1 && {
        title: `${found.length} at once`,
        detail: '',
        lines: found.slice(0, MOST_LINES).map((one) => one.card.title),
      }),
      state: 'asked',
      step: {
        kind: what,
        key:
          found.length > 1
            ? {
                ids: found.map((one) => one.key.id!),
                ...(lettingGoId && { lettingGoId }),
              }
            : key,
      },
    });
    return { asked: 'They still have to confirm it, it is not deleted yet' };
  }

  private async undo({ userId, actions }: Turn, input: unknown) {
    const { ref, rearrangedDay: day } = Undo.parse(input);
    if (day) {
      await this.plannedDays.undo(userId, day);
      actions.push({
        label: 'Undone: planned day',
        title: formatDay(day),
        detail: 'Back to how it was',
        path: `/plan?day=${day}`,
        state: 'undone',
        step: null,
      });
      return { undone: formatDay(day) };
    }
    const [id, index] = (ref ?? '').split('-').map(Number);
    const row = id ? await this.chat.getOne(userId, id) : null;
    const action = row?.data.actions?.[index];
    // Deleting is only up to them
    if (!action?.step || action.state !== 'done') {
      throw new NotFoundException('Nothing to undo there');
    }
    await this.step(userId, action.step);
    await this.chat.setAction(row!, index, ended(action));
    actions.push(ended(action));
    return { undone: action.title };
  }

  /** Undoes a change, or deletes what was waiting for your tap. */
  private step(userId: number, step: ChatStep): Promise<void> {
    return step.kind === DAYS
      ? this.days.undoDay(userId, step.key, step.values)
      : this.kinds.step(userId, step);
  }
}

/** The card once it's undone, or deleted. */
const ended = (action: ChatAction): ChatAction => ({
  ...action,
  state: action.state === 'asked' ? 'deleted' : 'undone',
  step: null,
});
