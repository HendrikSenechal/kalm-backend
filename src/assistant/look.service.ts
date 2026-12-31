import { BadRequestException, Injectable } from '@nestjs/common';
import { type z } from 'zod';
import { addDays, today, weekStart } from '../common/dates';
import { InsightService } from '../insight/insight.service';
import { PlannerService } from '../planner/planner.service';
import { compare } from '../report/report.rules';
import { ReportService } from '../report/report.service';
import { SuggestionService } from '../suggestion/suggestion.service';
import { isKind } from './actions.kinds';
import { KindsService } from './kinds.service';
import { type Look } from './tools';

const MOST_ROWS = 200;
const REPORTS = 2;
const WEEKS_BACK = 4;
// The suggestions look this far back for what sports they do
const WORKOUT_DAYS = 90;

/** What the assistant can read: everything it can save, and what the app makes of it. */
@Injectable()
export class LookService {
  constructor(
    private readonly kinds: KindsService,
    private readonly planner: PlannerService,
    private readonly reports: ReportService,
    private readonly suggestions: SuggestionService,
    private readonly insight: InsightService,
  ) {}

  async look(userId: number, { what, from, to }: z.infer<typeof Look>) {
    const day = today();
    if (what === 'report') return this.report(userId, from);
    if (what === 'missing') return this.missing(userId, from ?? day);
    if (what === 'progress') return this.progress(userId);
    if (!isKind(what)) throw new BadRequestException('Nothing like that');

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
        calendarBusy: await this.busy(userId, start, end),
      }),
    };
  }

  /** Only when, and of which calendar: what's in it stays private. */
  async busy(userId: number, from: string, to: string) {
    const { events } = await this.planner.getRange(userId, from, to);
    return events.map(({ calendar, day, startTime, endTime }) => ({
      calendar,
      day,
      from: startTime ?? 'all day',
      to: endTime,
    }));
  }

  /** The newest ones, or the one of a week. */
  private async report(userId: number, day?: string) {
    const all = await this.reports.getAll(userId);
    const found = day
      ? all.filter(({ week }) => week === weekStart(day))
      : all.slice(0, REPORTS);
    return {
      reports: found.map(({ id: _, ...report }) => report),
      ...(!found.length && {
        none: 'There is no report of that week; write_report makes one',
      }),
    };
  }

  /** What the planner lists as still missing that week. */
  private async missing(userId: number, day: string) {
    const [items, { hasStrava }] = await Promise.all([
      this.suggestions.forWeek(userId, day),
      this.insight.facts(userId, addDays(today(), -WORKOUT_DAYS), today()),
    ]);
    return {
      items: items
        // Nothing from Strava goes to the AI (its API agreement)
        .filter(
          ({ kind, topic }) =>
            !hasStrava || (kind !== 'sport' && topic !== 'sport'),
        )
        .map(({ title, why, times, minutes }) => ({
          title,
          why,
          times,
          minutes,
        })),
    };
  }

  /** Everything tracked next to its goal, this week and the ones before. */
  private async progress(userId: number) {
    const day = today();
    const week = weekStart(day);
    const from = addDays(week, -7 * WEEKS_BACK);
    return {
      about: 'All are averages of one day, like habits done a day',
      progress: compare(
        await this.insight.goalLines(userId, from, day, true),
        week,
      ),
    };
  }
}
