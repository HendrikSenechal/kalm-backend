import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { weeklyReport } from '../drizzle/schema';
import { type Advice, type ReportData } from '../drizzle/schema.types';
import {
  addDays,
  dayRange,
  daysBetween,
  formatDay,
  localNow,
  today,
  weekStart,
} from '../common/dates';
import { Repeating } from '../common/repeating';
import { AiService } from '../ai/ai.service';
import { looksLikeCrisis } from '../assistant/crisis';
import { PictureService } from '../planning/picture.service';
import { isPaused } from '../habit/habit.rules';
import { InsightService } from '../insight/insight.service';
import { NotificationService } from '../notification/notification.service';
import { UserService } from '../user/user.service';
import { type z } from 'zod';
import { Report, reportPrompt } from './report.prompt';
import {
  compare,
  isEnough,
  knowsNumbers,
  planOf,
  weekToWrite,
} from './report.rules';

const EVERY_MS = 5 * 60_000;
// The AI was too busy: not every five minutes again
const AGAIN_MS = 60 * 60_000;
const WEEKS_BEFORE = 3;
const LISTED = 60;

/** What the AI makes of each week, from everything you tracked in it. */
@Injectable()
export class ReportService extends Repeating {
  private readonly logger = new Logger(ReportService.name);
  private readonly writing = new Set<number>();
  // When it last didn't work out by itself, per account
  private readonly triedAt = new Map<number, number>();

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly ai: AiService,
    private readonly users: UserService,
    private readonly picture: PictureService,
    private readonly insight: InsightService,
    private readonly notifications: NotificationService,
  ) {
    super(EVERY_MS);
  }

  async getAll(userId: number) {
    const rows = await this.db
      .select()
      .from(weeklyReport)
      .where(eq(weeklyReport.userId, userId))
      .orderBy(desc(weeklyReport.day))
      .limit(LISTED);
    return rows.map(toItem);
  }

  writeNow(userId: number, week: 'this' | 'last') {
    const start = weekStart(today());
    return this.write(userId, week === 'this' ? start : addDays(start, -7));
  }

  /** In the background, as it takes a while: a notification says it's there. */
  async writeSoon(userId: number, week: 'this' | 'last'): Promise<void> {
    const start = weekStart(today());
    const day = week === 'this' ? start : addDays(start, -7);
    this.checkFree(userId);
    const { days } = await this.collect(userId, day);
    checkEnough(days);
    void this.writeAndTell(userId, day);
  }

  /** Last week's, by itself, from Monday morning. */
  async run(now = localNow()): Promise<void> {
    if (!this.ai.ready) return;
    try {
      for (const { id, settings } of await this.users.getAllActive()) {
        const last = addDays(weekStart(now.slice(0, 10)), -7);
        const made = await this.find(id, last);
        const week = weekToWrite(now, made && toItem(made).madeOn);
        if (!week || this.writing.has(id)) continue;
        if (
          dayRange(week, addDays(week, 6)).every((day) =>
            isPaused(settings.pauses, day),
          )
        )
          continue;
        if (Date.now() - (this.triedAt.get(id) ?? 0) < AGAIN_MS) continue;
        this.triedAt.set(id, Date.now());
        await this.writeAndTell(id, week);
      }
    } catch (error) {
      this.logger.warn(
        `No reports: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }

  private async writeAndTell(userId: number, week: string) {
    try {
      await this.write(userId, week);
      await this.notifications.notify(userId, {
        type: 'report',
        key: `report-${week}`,
        title: 'Your weekly report is ready',
        // On a lock screen: nothing of what's in it
        body: `A look back on ${formatDay(week)} to ${formatDay(addDays(week, 6))}.`,
        path: '/track/report',
      });
    } catch (error) {
      // Too little tracked, or the AI is busy: the next round tries again
      this.logger.warn(
        `No report: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }

  private async write(userId: number, week: string) {
    this.checkFree(userId);
    this.writing.add(userId);
    try {
      const { name } = await this.users.getProfile(userId);
      const { data, days, written } = await this.collect(userId, week);
      checkEnough(days);
      const source = JSON.stringify(data);
      const found = await this.ai.ask(
        Report,
        reportPrompt(name),
        [{ role: 'user', content: `<data>\n${source}\n</data>` }],
        'medium',
      );
      if (!found) {
        throw new ServiceUnavailableException('The AI could not write it');
      }
      const report = toReport(found, source);
      // Not left to the AI alone
      report.crisis ||= written.some(looksLikeCrisis);
      const values = { data: report, createdAt: utcNow() };
      await this.db
        .insert(weeklyReport)
        .values({ userId, day: week, ...values })
        .onDuplicateKeyUpdate({ set: values });
      return toItem((await this.find(userId, week))!);
    } finally {
      this.writing.delete(userId);
    }
  }

  private checkFree(userId: number) {
    if (!this.ai.ready) {
      throw new ServiceUnavailableException('The report needs an AI key');
    }
    if (this.writing.has(userId)) {
      throw new ConflictException('It is being written already');
    }
  }

  private async find(userId: number, week: string) {
    const [row] = await this.db
      .select()
      .from(weeklyReport)
      .where(and(eq(weeklyReport.userId, userId), eq(weeklyReport.day, week)));
    return row ?? null;
  }

  private async collect(userId: number, week: string) {
    const day = today();
    const sunday = addDays(week, 6);
    const end = sunday < day ? sunday : day;
    const from = addDays(week, -7 * WEEKS_BEFORE);
    const [picture, now, measures] = await Promise.all([
      this.picture.forReport(userId, from, week, end),
      // It looks at the last seven days: only when those are this week's
      daysBetween(sunday, day) <= 2
        ? this.picture.forPlanning(userId, day, day)
        : null,
      this.insight.goalLines(userId, from, end, true),
    ]);
    const inWeek = picture.days.filter((row) => row.date >= week);
    return {
      days: inWeek.map((row) => row.date),
      written: inWeek.flatMap((row) => row.written),
      data: {
        week: `${formatDay(week)} to ${formatDay(sunday)}`,
        ...(end === day && {
          soFar: `Today is ${formatDay(day)}: the week isn't over, and today isn't either`,
        }),
        worthAttention: now?.needs,
        numbers: compare(measures, week),
        ...picture.about,
        thisWeek: inWeek.map((row) => row.known),
        weeksBefore: picture.days
          .filter((row) => row.date < week)
          .map((row) => row.known),
      },
    };
  }
}

function checkEnough(days: string[]) {
  if (!isEnough(days)) {
    throw new UnprocessableEntityException(
      'There is too little of this week yet: track something on three days',
    );
  }
}

type Row = typeof weeklyReport.$inferSelect;

const utcNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

const toItem = ({ id, day, data, createdAt }: Row) => ({
  id,
  week: day,
  ...data,
  // The day up to which it knew
  madeOn: localNow(new Date(`${createdAt.replace(' ', 'T')}Z`)).slice(0, 10),
});

const cut = (text: string, most = 500) => text.trim().slice(0, most);

// Sentences with a number that wasn't in the data don't make it
function toReport(found: z.infer<typeof Report>, source: string): ReportData {
  const lines = (all: string[], most: number) =>
    all
      .map((line) => cut(line))
      .filter((line) => line && knowsNumbers(line, source))
      .slice(0, most);
  const checked = (text: string, most = 1000) =>
    cut(
      (text.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*\s*/g) ?? [])
        .filter((sentence) => knowsNumbers(sentence, source))
        .join(''),
      most,
    );
  const { focus, steps, keep, question } = found.advice;
  const advice: Advice = {
    focus: checked(focus),
    // How to do it may have new times and minutes in it
    steps: steps
      .filter(({ title }) => title.trim())
      .slice(0, 3)
      .map((step) => ({
        title: cut(step.title, 150),
        why: checked(step.why),
        how: step.how
          .map((line) => cut(line))
          .filter(Boolean)
          .slice(0, 5),
        onABadDay: cut(step.onABadDay),
        plan: planOf(step),
      })),
    keep: checked(keep),
    question: cut(question),
  };
  return {
    crisis: found.crisis,
    headline: cut(found.headline, 120),
    summary: checked(found.summary, 2000),
    good: lines(found.good, 3),
    hard: lines(found.hard, 3),
    links: lines(found.links, 3),
    advice,
  };
}
