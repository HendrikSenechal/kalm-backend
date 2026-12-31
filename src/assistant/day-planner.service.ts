import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type z } from 'zod';
import { today } from '../common/dates';
import { type ChatAction, type MovedRoutine } from '../drizzle/schema.types';
import { toDto } from '../lib/validation';
import { PlannedDayStore } from '../planner/planned-day.store';
import { SavePlannerItemDto } from '../planner/planner.dto';
import { PlannerService } from '../planner/planner.service';
import { RoutineService } from '../routine/routine.service';
import { type ResultOf } from '../types/result-of';
import { AiService } from './ai.service';
import { STEPS_PROMPT } from './assistant.prompt';
import { type Block } from './draft-days';
import { EVER, type Key, KindsService, type Values } from './kinds.service';
import { PictureService } from './picture.service';
import {
  applyTo,
  describeDay,
  MOST_ITEMS,
  PlanDays,
  Range,
  scopeOf,
  sortOut,
  startLater,
  Steps,
  type Wanted,
} from './plan-days';
import { type RoutineToMove, ScheduleService } from './schedule.service';
import { type Shifted } from './shift-routines';

/** The step of a day planned at once: not a kind, but many items of one. */
export const DAYS = 'days';

type Days = z.infer<typeof PlanDays>;
type Work = z.infer<typeof Steps>['work'];
type OwnItem = ResultOf<PlannerService['getOwn']>[number];

interface PlannedItem {
  id: number;
  title: string;
  startTime?: string | null;
}

/** What changes in the planner, checked before anything is saved. */
interface Plan {
  from: string;
  to: string;
  dtos: SavePlannerItemDto[];
  /** What they take the place of */
  old: OwnItem[];
  moved: Map<string, RoutineToMove[]>;
  /** What they just told: keeps its time */
  hidden: number[];
}

type SavedItem = { id: number; day: string; title: string };

const plannedIds = (actions: ChatAction[]) =>
  actions
    .filter(({ state, step }) => state === 'done' && step?.kind === DAYS)
    .flatMap(({ step }) => step!.key.ids ?? []);

function checkInput({ days, replace = [] }: Days, before: ChatAction[]) {
  if (days.some(({ add = [] }) => add.length > MOST_ITEMS)) {
    throw new BadRequestException(`At most ${MOST_ITEMS} items`);
  }
  // Only its own planning gives way: yours takes a tap to delete
  const own = new Set(plannedIds(before));
  if (replace.some((id) => !own.has(id))) {
    throw new BadRequestException(
      'replace is only for items you planned with plan_days in this conversation',
    );
  }
}

/** Puts whole days in the planner at once, and takes them out again. */
@Injectable()
export class DayPlannerService {
  // By the actions of a message: what was added after the draft was shown, and
  // the days it planned
  private readonly turns = new WeakMap<
    ChatAction[],
    { hidden: number[]; plan?: Values }
  >();

  constructor(
    private readonly planner: PlannerService,
    private readonly plannedDays: PlannedDayStore,
    private readonly routines: RoutineService,
    private readonly picture: PictureService,
    private readonly schedule: ScheduleService,
    private readonly kinds: KindsService,
    private readonly ai: AiService,
  ) {}

  /** What to plan these days with: starts the planning of a message. */
  async know(
    userId: number,
    input: unknown,
    actions: ChatAction[],
    earlier: ChatAction[],
  ) {
    const { from, to } = Range.parse(input);
    this.turns.set(actions, { hidden: [] });
    return this.picture.forPlanning(
      userId,
      from,
      to,
      await this.replannable(userId, from, to, [...earlier, ...actions]),
    );
  }

  /** What fits is saved, and it hears why the rest isn't. */
  async plan(
    userId: number,
    input: unknown,
    actions: ChatAction[],
    earlier: ChatAction[],
    asked: string,
  ) {
    const wanted = PlanDays.parse({ noticed: [], ...(input as Values) });
    const { days, work, appointments = [], replace = [] } = wanted;
    const { from, to } = Range.parse(input);
    const before = [...earlier, ...actions];
    checkInput(wanted, before);
    const day = today();
    const start = from < day ? day : from;

    // Days done over: what it planned there before goes, not what they
    // changed since. A day nothing is said about stays as it was planned
    const scope = scopeOf(wanted, asked, day);
    const over = await this.replannable(userId, from, to, before);
    const old = (await this.planner.getOwn(userId, day, EVER[1])).filter(
      ({ id, done, day: on }) =>
        !done &&
        (replace.includes(id) || (over.includes(id) && scope.isOver(on))),
    );
    const oldIds = old.map(({ id }) => id);
    // In the planner first, as theirs: the rest goes around it
    const told = appointments.filter(({ day: on }) => on >= day);
    const hidden = [
      ...(this.turns.get(actions)?.hidden ?? []),
      ...(await this.addAppointments(userId, told, actions)),
    ];

    // The same blocks as it saw, so without what was added since
    const {
      draft,
      larger,
      shifted: drafted,
    } = await this.picture.draft(userId, start, to, [...over, ...hidden]);
    const planned = new Set(
      (await this.planner.getOwn(userId, day, to))
        .filter(({ id }) => over.includes(id))
        .map((item) => item.day),
    );
    const isLeft = (on: string) =>
      scope.isOther(on) || (scope.isKept(on) && planned.has(on));
    const blocks = draft.filter((block) => !isLeft(block.day));
    const shifted = await this.schedule.shifted(userId, start, to, oldIds);
    const steps = await this.withSteps(blocks, work, larger);
    this.turns.set(actions, {
      hidden,
      plan: { ...(input as Values), work: steps, appointments: [] },
    });

    const items = applyTo(startLater(blocks, drafted, shifted), {
      days: days.filter(({ day: on }) => !isLeft(on)),
      work: steps,
    });
    // What's done over, and the evening before and morning after it
    const isShifted = (on: string) =>
      on < from ||
      on > to ||
      (!isLeft(on) &&
        (!scope.isOnlyAdded(on) || told.some((item) => item.day === on)));
    const { dtos, skipped, moved } = await this.fit(
      userId,
      items,
      from,
      to,
      oldIds,
      shifted.filter((one) => isShifted(one.day)),
    );
    const plan = { from, to, dtos, old, moved, hidden };
    const { saved, isChanged } = await this.savePlan(userId, plan, actions);

    const free = days.filter(
      ({ day: on, fullness }) => fullness === 'free' && !isLeft(on),
    );
    const stillThere = await this.stillThere(
      userId,
      from,
      to,
      free.map((one) => one.day),
      saved,
    );
    return {
      ...(!isChanged && {
        nothingChanged: 'Nothing was saved or removed: say so',
      }),
      ...(stillThere.length && {
        stillThere,
        about:
          'They planned these themselves: they are still there. Name them and ask whether they should go',
      }),
      saved,
      ...(moved.size && {
        routinesMoved: [...moved].flatMap(([on, routines]) =>
          routines.map(({ title, now: at }) => `${title}: ${at} on ${on}`),
        ),
      }),
      // For the answer: it's the why they want to hear
      tellThem: wanted.noticed,
      ...(skipped.length && {
        notSaved: skipped,
        hint: 'Only these: give them another time, or leave them out',
      }),
    };
  }

  /** What they told it is on, unless something is there already. */
  private async addAppointments(
    userId: number,
    told: NonNullable<Days['appointments']>,
    actions: ChatAction[],
  ): Promise<number[]> {
    const ids: number[] = [];
    for (const item of told) {
      const there = await this.planner.getOwn(userId, item.day, item.day);
      if (there.some(({ startTime }) => startTime === item.startTime)) continue;
      const action = await this.kinds.save(userId, 'plan', item);
      actions.push(action);
      ids.push(action.step!.key.id!);
    }
    return ids;
  }

  /** What has a place, and the routines that go elsewhere for it. */
  private async fit(
    userId: number,
    items: Wanted[],
    from: string,
    to: string,
    except: number[],
    shifted: Shifted[],
  ) {
    const day = today();
    const last = items
      .map((one) => one.day)
      .reduce((a, b) => (b > a ? b : a), day);
    const { taken, there, now } = await this.schedule.taken(
      userId,
      day,
      last,
      except,
      shifted,
    );
    const { fits, skipped } = sortOut(items, taken, there, now);
    const moved = await this.schedule.routinesToMove(
      userId,
      shifted,
      from,
      to,
      now,
    );
    const dtos = await Promise.all(
      fits.map((item) =>
        toDto(SavePlannerItemDto, {
          ...item,
          endTime: item.startTime ? item.endTime : null,
          done: false,
        }),
      ),
    );
    return { dtos, skipped, moved };
  }

  /** Day by day, each with a card in `actions` to undo it. */
  private async savePlan(userId: number, plan: Plan, actions: ChatAction[]) {
    const { dtos, old, moved } = plan;
    const changed = [
      ...new Set([
        ...[...dtos, ...old].map((item) => item.day),
        ...moved.keys(),
      ]),
    ].sort();
    const saved: SavedItem[] = [];
    for (const day of changed) {
      const { items, action } = await this.saveDay(userId, day, plan);
      saved.push(...items);
      actions.push(action);
    }
    return { saved, isChanged: changed.length > 0 };
  }

  private async saveDay(
    userId: number,
    day: string,
    { from, to, dtos, old, moved, hidden }: Plan,
  ): Promise<{ items: SavedItem[]; action: ChatAction }> {
    const added = dtos.filter((item) => item.day === day);
    const removed = old.filter((item) => item.day === day);
    const routines = moved.get(day) ?? [];
    const items: SavedItem[] = [];
    for (const dto of added) {
      const { id } = await this.planner.create(userId, dto);
      items.push({ id, day, title: dto.title });
    }
    for (const { id } of removed) await this.planner.remove(userId, id);
    for (const { id, startTime } of routines) {
      await this.routines.setDay(
        userId,
        id,
        day,
        startTime ? { startTime, chosen: false } : null,
      );
    }
    // From now on it's rearranged when something changes; what they just
    // told keeps its time
    const isMarked =
      day >= from &&
      day <= to &&
      day >= today() &&
      (await this.plannedDays.mark(userId, day, hidden));
    const ids = items.map(({ id }) => id);
    const action: ChatAction = {
      ...describeDay(
        day,
        added,
        removed.length,
        routines.map(({ title, now: startTime, usual }) => ({
          title: usual ? `${title} (usually ${usual})` : title,
          startTime,
        })),
      ),
      state: 'done',
      step: {
        kind: DAYS,
        key: { day, ids },
        values: {
          // To see later what they changed themselves
          planned: added.map(({ title, startTime }, index) => ({
            id: ids[index],
            title,
            startTime,
          })),
          removed: removed.map(({ id: _, ...item }) => item),
          ...(isMarked && { marked: true }),
          ...(routines.length && {
            routines: routines.map(({ id, title, startTime, was }) => ({
              id,
              title,
              startTime,
              was,
            })),
          }),
        },
      },
    };
    return { items, action };
  }

  /** So it never says a day is free when it isn't. */
  private async stillThere(
    userId: number,
    from: string,
    to: string,
    free: string[],
    saved: SavedItem[],
  ) {
    return (await this.planner.getOwn(userId, from, to))
      .filter(
        ({ id, day }) =>
          free.includes(day) && !saved.some((item) => item.id === id),
      )
      .map(({ id, day, title }) => ({ id, day, title }));
  }

  /**
   * Something with a time added after the days of this message were planned,
   * as small AIs do with "I also have a party": plans them again around it.
   */
  async planAround(
    userId: number,
    action: ChatAction,
    actions: ChatAction[],
    earlier: ChatAction[],
    asked: string,
  ) {
    const turn = this.turns.get(actions);
    if (!turn) return;
    const id = action.step!.key.id!;
    turn.hidden.push(id);
    if (!turn.plan) return;
    const { from, to } = Range.parse(turn.plan);
    const added = (await this.planner.getOwn(userId, from, to)).find(
      (item) => item.id === id,
    );
    if (!added?.startTime) return;
    for (const planned of actions.filter(({ step }) => step?.kind === DAYS)) {
      await this.undoDay(userId, planned.step!.key, planned.step!.values);
      actions.splice(actions.indexOf(planned), 1);
    }
    return this.plan(userId, turn.plan, actions, earlier, asked);
  }

  // Small AIs leave these out: without them the same title is on every day
  private async withSteps(blocks: Block[], work: Work = [], goals: object[]) {
    const missing = blocks.filter(
      ({ id, kind }) =>
        kind === 'work' && !work.some(({ block }) => block === id),
    );
    if (!missing.length) return work;
    const found = await this.ai
      .ask(Steps, STEPS_PROMPT, [
        {
          role: 'user',
          content: JSON.stringify({
            goals,
            blocks: missing.map(({ id, day, title, startTime, endTime }) => ({
              block: id,
              day,
              time: `${startTime} to ${endTime}`,
              task: title,
            })),
          }),
        },
      ])
      // The plan is good without them too
      .catch(() => null);
    return [...work, ...(found?.work ?? [])];
  }

  /** What it planned itself on these days, still as it was. */
  private async replannable(
    userId: number,
    from: string,
    to: string,
    before: ChatAction[],
  ): Promise<number[]> {
    const ids = plannedIds(before);
    const was = new Map(
      before.flatMap(({ step }) =>
        ((step?.values?.planned ?? []) as PlannedItem[]).map(
          (item) => [item.id, { ...item, day: step!.key.day }] as const,
        ),
      ),
    );
    // The app itself can have moved them since, on a planned day
    const places = await this.plannedDays.untouched(userId, from, to);
    return (await this.planner.getOwn(userId, from, to)).flatMap((item) => {
      const old = was.get(item.id);
      const isMoved = places.get(item.id) === item.startTime;
      const isSame =
        !old ||
        (old.title === item.title &&
          (isMoved || (old.startTime ?? null) === item.startTime) &&
          item.day === old.day);
      return ids.includes(item.id) && !item.done && isSame ? [item.id] : [];
    });
  }

  /** What was planned goes, and what it took the place of comes back. */
  async undoDay(userId: number, { ids = [], day }: Key, values?: Values) {
    if (day && values?.marked) await this.plannedDays.unmark(userId, day);
    const moved = (values?.routines ?? []) as MovedRoutine[];
    if (day && moved.length) {
      const [routines, days] = await Promise.all([
        this.routines.getAll(userId),
        this.routines.getDays(userId, day, day),
      ]);
      for (const { id, startTime, was } of moved) {
        const at = days.find(({ routineId }) => routineId === id)?.startTime;
        // Removed, or put at another time since
        if (!routines.some((one) => one.id === id)) continue;
        if ((at ?? null) !== startTime) continue;
        await this.routines.setDay(userId, id, day, was);
      }
    }
    for (const id of ids) {
      try {
        await this.planner.remove(userId, id);
      } catch (error) {
        // Deleted by hand in the meantime
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    for (const item of (values?.removed ?? []) as Values[]) {
      await this.planner.create(userId, await toDto(SavePlannerItemDto, item));
    }
    // Was it planned already, then it is as it's back now
    if (day && !values?.marked) {
      const [planned] = await this.plannedDays.getFrom(userId, day, day);
      if (planned) await this.plannedDays.mark(userId, day);
    }
  }
}
