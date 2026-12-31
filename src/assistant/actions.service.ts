import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { addDays, today } from '../common/dates';
import { type ChatAction, type ChatStep } from '../drizzle/schema.types';
import { PlannerService } from '../planner/planner.service';
import { isKind, Look, Remove, TOOLS } from './actions.kinds';
import { describeAction } from './actions.rules';
import { DayPlannerService, DAYS } from './day-planner.service';
import { type Key, KindsService } from './kinds.service';

const MOST_ROWS = 200;
const MOST_ACTIONS = 25;

interface ToolResult {
  content: string;
  isError?: boolean;
}

/**
 * Does in the app what you ask the assistant: with the services and checks of
 * the app's own screens, so it can't save what you couldn't. Everything it
 * does can be undone, and deleting waits for your tap.
 */
@Injectable()
export class ActionsService {
  private readonly logger = new Logger(ActionsService.name);
  readonly tools = TOOLS;

  constructor(
    private readonly kinds: KindsService,
    private readonly days: DayPlannerService,
    private readonly planner: PlannerService,
  ) {}

  /**
   * Runs one of the tools; what it changed is added to `actions`. `earlier`
   * is what it did before in this conversation.
   */
  async run(
    userId: number,
    name: string,
    input: unknown,
    actions: ChatAction[],
    earlier: ChatAction[] = [],
    // Their message
    asked = '',
  ): Promise<ToolResult> {
    try {
      if (name === 'look') return ok(await this.look(userId, input));
      if (name === 'know_them') {
        return ok(await this.days.know(userId, input, actions, earlier));
      }
      if (name === 'plan_days') {
        return ok(await this.days.plan(userId, input, actions, earlier, asked));
      }
      if (actions.length >= MOST_ACTIONS) {
        throw new BadRequestException(
          'That is enough for one message: tell them what is left',
        );
      }
      if (name === 'delete') {
        actions.push(await this.askToRemove(userId, input));
        return ok({
          asked: 'They still have to confirm it, it is not deleted yet',
        });
      }
      const kind = name.replace(/^save_/, '');
      if (!isKind(kind)) throw new NotFoundException('No such tool');
      const action = await this.kinds.save(userId, kind, input);
      actions.push(action);
      if (kind === 'plan' && !(input as Key).id) {
        const again = await this.days.planAround(
          userId,
          action,
          actions,
          earlier,
          asked,
        );
        // In place of what plan_days said
        if (again) return ok({ ...again, about: 'Planned again around it' });
      }
      return ok({ saved: action.title, key: action.step?.key });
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

  /** Undoes a change, or deletes what was waiting for your tap. */
  async step(userId: number, { kind, key, values }: ChatStep): Promise<void> {
    if (kind === DAYS) return this.days.undoDay(userId, key, values);
    if (!isKind(kind)) throw new NotFoundException();
    if (values) await this.kinds.restore(userId, kind, key, values);
    else await this.kinds.remove(userId, kind, key);
  }

  private async look(userId: number, input: unknown) {
    const { what, from, to } = Look.parse(input);
    const day = today();
    const start = from ?? addDays(day, -7);
    const end = to ?? addDays(day, 14);
    if (start > end) throw new BadRequestException('from is after to');
    const rows = await this.kinds.list(userId, what, start, end);
    return {
      items: rows.slice(0, MOST_ROWS).map((row) => ({
        ...row,
        userId: undefined,
      })),
      ...(rows.length > MOST_ROWS && { more: rows.length - MOST_ROWS }),
      ...(what === 'plan' && {
        calendarBusy: (await this.planner.getRange(userId, start, end)).events
          // Only when, and of which calendar: what's in it stays private
          .map(({ calendar, day: on, startTime, endTime }) => ({
            calendar,
            day: on,
            from: startTime ?? 'all day',
            to: endTime,
          })),
      }),
    };
  }

  private async askToRemove(
    userId: number,
    input: unknown,
  ): Promise<ChatAction> {
    const { what, id, lettingGoId } = Remove.parse(input);
    const key: Key = { id, ...(lettingGoId && { lettingGoId }) };
    const found = await this.kinds.read(userId, what, key);
    if (!found) throw new NotFoundException('No such item');
    return {
      ...describeAction(what, found, {}, false, key),
      state: 'asked',
      step: { kind: what, key },
    };
  }
}

const ok = (result: object): ToolResult => ({
  content: JSON.stringify(result),
});
