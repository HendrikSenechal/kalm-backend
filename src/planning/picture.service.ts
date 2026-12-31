import { Injectable } from '@nestjs/common';
import { and, eq, gte } from 'drizzle-orm';
import { CheckinService } from '../checkin/checkin.service';
import { addDays, localNow, today, weekday, weekStart } from '../common/dates';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { chatMessage } from '../drizzle/schema';
import { FriendService } from '../friend/friend.service';
import { GoalService } from '../goal/goal.service';
import { GuideService } from '../guide/guide.service';
import { HabitService } from '../habit/habit.service';
import { InsightService } from '../insight/insight.service';
import { JournalService } from '../journal/journal.service';
import { MealService } from '../meal/meal.service';
import { PlannerService } from '../planner/planner.service';
import { QuitService } from '../quit/quit.service';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { WorkoutService } from '../workout/workout.service';
import { howItGoes, WEEKS_BACK } from './how-it-goes';
import { type PlanningData, type Urge } from './picture.data';
import {
  DAYS_BACK,
  largerGoals,
  planningDraft,
  planningNeeds,
  planningPicture,
} from './planning-picture';
import { reportPicture } from './report-picture';
import { ScheduleService } from './schedule.service';

// A week says enough from Thursday on; before that, the last whole one does
const ENOUGH_OF_WEEK = 3;

/**
 * What the assistant needs to know to plan for you: how it goes lately, and
 * the last four weeks from the journal and everything you track. Nothing from
 * Strava: its agreement doesn't allow it to go to an AI.
 */
@Injectable()
export class PictureService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly users: UserService,
    private readonly insight: InsightService,
    private readonly checkins: CheckinService,
    private readonly habits: HabitService,
    private readonly routines: RoutineService,
    private readonly planner: PlannerService,
    private readonly quits: QuitService,
    private readonly friends: FriendService,
    private readonly meals: MealService,
    private readonly workouts: WorkoutService,
    private readonly goals: GoalService,
    private readonly guide: GuideService,
    private readonly journal: JournalService,
    private readonly schedule: ScheduleService,
  ) {}

  /** This week next to the ones before it. */
  async lately(userId: number) {
    const day = today();
    const from = addDays(day, 1 - DAYS_BACK);
    const [{ days }, { weeks }, helpAsked, urges] = await Promise.all([
      this.insight.facts(userId, from, day),
      this.insight.consistency(userId, true),
      this.helpAsked(userId, from),
      this.urges(userId, from),
    ]);
    const done = weekday(day) > ENOUGH_OF_WEEK ? weeks : weeks.slice(0, -1);
    return howItGoes(
      {
        days,
        scores: done
          .slice(-WEEKS_BACK)
          .map(({ score }) => score)
          .filter((score) => score !== null),
        helpAsked,
        urges: urges.map((urge) => urge.day),
      },
      day,
    );
  }

  /** The draft of these days again, to save it. */
  async draft(userId: number, from: string, to: string, except: number[]) {
    const data = await this.toPlan(userId, from, to, except);
    return {
      draft: planningDraft(data),
      larger: largerGoals(data),
      shifted: data.shifted,
    };
  }

  /** `except`: what it planned itself before and does over. */
  async forPlanning(
    userId: number,
    from: string,
    to: string,
    except: number[] = [],
  ) {
    const data = await this.toPlan(userId, from, to, except);
    return planningPicture(data, planningNeeds(data), planningDraft(data));
  }

  /** A week to look back on, with the ones before to compare it with. */
  async forReport(userId: number, from: string, week: string, end: string) {
    const [tracked, habits, logs, planned, { goals, todos }, { hasStrava }] =
      await Promise.all([
        this.tracked(userId, from, end),
        this.habits.withCounts(userId, from, addDays(week, 6)),
        this.routines.logs(userId, from, end),
        this.planner.getOwn(userId, week, end),
        this.goals.getAll(userId),
        this.insight.facts(userId, from, end),
      ]);
    return reportPicture(
      {
        ...tracked,
        from,
        week,
        end,
        habits,
        logs,
        planned,
        goals,
        todos,
        hasStrava,
      },
      today(),
    );
  }

  /** Everything to plan these days with. */
  private async toPlan(
    userId: number,
    from: string,
    to: string,
    except: number[],
  ): Promise<PlanningData> {
    const day = today();
    const start = addDays(day, 1 - DAYS_BACK);
    const shifted = await this.schedule.shifted(userId, from, to, except);
    const [
      tracked,
      lately,
      { days: facts, hasStrava },
      dayPlans,
      habits,
      logs,
      before,
      { items, events, anchorDays },
      { goals, todos },
      taken,
    ] = await Promise.all([
      this.tracked(userId, start, day),
      this.lately(userId),
      this.insight.facts(userId, start, day),
      this.checkins.getDayPlans(userId, start, to),
      this.habits.withCounts(
        userId,
        addDays(weekStart(day), -7 * WEEKS_BACK),
        to,
      ),
      this.routines.logs(userId, start, day),
      this.planner.getOwn(userId, start, addDays(day, -1)),
      this.planner.getRange(userId, from, to),
      this.goals.getCurrent(userId),
      this.schedule.taken(userId, from, to, except, shifted),
    ]);
    return {
      ...tracked,
      ...taken,
      from,
      to,
      today: day,
      start,
      lately,
      facts,
      hasStrava,
      dayPlans,
      habits,
      logs,
      before,
      items: items.filter(({ id }) => !except.includes(id)),
      events,
      anchorDays,
      goals,
      todos,
      shifted,
    };
  }

  /** What every picture needs: what's tracked on these days, and who they are. */
  private async tracked(userId: number, from: string, to: string) {
    const [
      settings,
      checkins,
      nights,
      entries,
      meals,
      workouts,
      hangouts,
      friends,
      urges,
      routines,
      guide,
    ] = await Promise.all([
      this.users.getSettings(userId),
      this.checkins.getRange(userId, from, to),
      this.checkins.getSleep(userId, from, to),
      this.journal.getRange(userId, from, to),
      this.meals.getRange(userId, from, to),
      this.workouts.getRange(userId, from, to),
      this.friends.getHangouts(userId, from, to),
      this.friends.getActive(userId),
      this.urges(userId, from),
      this.routines.getAll(userId),
      this.guide.getAll(userId),
    ]);
    return {
      settings,
      checkins,
      nights,
      entries,
      meals,
      workouts,
      hangouts,
      friends,
      urges,
      routines,
      guide,
    };
  }

  // An answer with something to do in it is one they asked help for
  private async helpAsked(userId: number, from: string): Promise<string[]> {
    const rows = await this.db
      .select({ at: chatMessage.createdAt, data: chatMessage.data })
      .from(chatMessage)
      .where(
        and(
          eq(chatMessage.userId, userId),
          eq(chatMessage.role, 'assistant'),
          gte(chatMessage.createdAt, `${from} 00:00:00`),
        ),
      );
    return rows
      .filter(({ data }) => data.suggestions?.length || data.crisis)
      .map(({ at }) =>
        localNow(new Date(`${at.replace(' ', 'T')}Z`)).slice(0, 10),
      );
  }

  private async urges(userId: number, from: string): Promise<Urge[]> {
    const active = await this.quits.getActive(userId);
    const all = await Promise.all(
      active.map(async ({ id, name }) =>
        (await this.quits.getOne(userId, id)).logs.map((log) => ({
          ...log,
          about: name,
        })),
      ),
    );
    return all.flat().filter(({ day }) => day >= from);
  }
}
