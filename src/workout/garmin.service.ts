import {
  BadGatewayException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { CheckinService } from '../checkin/checkin.service';
import { addDays, today } from '../common/dates';
import { type GarminConfig } from '../config/configuration';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { user, workout } from '../drizzle/schema';
import { sportAround } from '../planner/planned-sport';
import { PlannerService } from '../planner/planner.service';
import {
  type Activity,
  factsOf,
  findByHand,
  isVague,
  type Night,
  nightOf,
  tokenFrom,
} from './garmin.rules';
import { WorkoutService } from './workout.service';

const CHECK_EVERY_MS = 60 * 60 * 1000;
const FIRST_CHECK_MS = 30 * 1000;
const TIMEOUT_MS = 20_000;
// How far back each look goes: late uploads and later changes are picked up
const LOOK_BACK_DAYS = 30;
const PER_PAGE = 99;
const TOKEN_PATH =
  '/personalapitoken-service/personal-api/personal-api-key/token';
const SLEEP_PATH = '/sleep-service/sleep/dailySleepSummariesByDate';
const ACTIVITIES_PATH = '/activitylist-service/activities/search/activities';

/**
 * Brings in the workouts and nights from your own Garmin account, with your
 * personal API key: every hour, and with the button. The workouts stay between
 * you and the app and are never sent to the AI; the nights may be.
 */
@Injectable()
export class GarminService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(GarminService.name);
  private readonly garmin: GarminConfig;
  private timers: NodeJS.Timeout[] = [];
  // Good for a day; after a restart it asks for a new one
  private token: string | null = null;
  private syncedAt: string | null = null;
  private problem: string | null = null;

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly workouts: WorkoutService,
    private readonly planner: PlannerService,
    private readonly checkins: CheckinService,
    config: ConfigService,
  ) {
    this.garmin = config.getOrThrow<GarminConfig>('garmin');
  }

  onApplicationBootstrap() {
    if (!this.ready) return;
    this.timers.push(setTimeout(() => void this.syncOwner(), FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.syncOwner(), CHECK_EVERY_MS));
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  private get ready() {
    return Boolean(this.garmin.apiKey);
  }

  /** `problem`: why the last look didn't work. */
  status() {
    return {
      connected: this.ready,
      syncedAt: this.syncedAt,
      problem: this.problem,
    };
  }

  async sync(userId: number): Promise<number> {
    if (!this.ready) {
      throw new ServiceUnavailableException('Garmin needs GARMIN_API_KEY');
    }
    try {
      const count = await this.bringIn(userId);
      await this.bringInNights(userId);
      this.syncedAt = new Date().toISOString();
      this.problem = null;
      return count;
    } catch (error) {
      this.problem =
        error instanceof BadGatewayException
          ? error.message
          : 'Saving what Garmin gave did not work';
      throw error;
    }
  }

  // The key is of one person, and so is the app
  private async syncOwner() {
    try {
      const [owner] = await this.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.active, 1))
        .orderBy(asc(user.id))
        .limit(1);
      if (owner) await this.sync(owner.id);
    } catch (error) {
      this.logger.warn(`Garmin sync failed: ${String(error)}`);
    }
  }

  private async bringIn(userId: number): Promise<number> {
    const from = addDays(today(), -LOOK_BACK_DAYS);
    let count = 0;
    for (;;) {
      const query = new URLSearchParams({
        startDate: from,
        start: String(count),
        limit: String(PER_PAGE),
      });
      const activities = await this.get<Activity[]>(
        `${ACTIVITIES_PATH}?${query}`,
      );
      for (const activity of activities) await this.store(userId, activity);
      count += activities.length;
      if (activities.length < PER_PAGE) return count;
    }
  }

  private async bringInNights(userId: number) {
    const query = new URLSearchParams({
      startDate: addDays(today(), -LOOK_BACK_DAYS),
      endDate: today(),
    });
    const nights = await this.get<Night[]>(`${SLEEP_PATH}?${query}`);
    for (const night of nights) {
      const known = nightOf(night);
      if (known) await this.checkins.fillSleep(userId, known);
    }
  }

  // The numbers follow Garmin. The sport only the first time: a stopwatch can
  // be anything, so what you choose stays, like how it felt and the notes
  private async store(userId: number, activity: Activity) {
    const { type, ...numbers } = factsOf(activity);
    const garminId = String(activity.activityId);
    const mine = eq(workout.userId, userId);
    const [known] = await this.db
      .select({ id: workout.id })
      .from(workout)
      .where(and(mine, eq(workout.garminId, garminId)));
    const same =
      known ??
      findByHand(
        await this.db
          .select()
          .from(workout)
          .where(
            and(mine, eq(workout.day, numbers.day), isNull(workout.garminId)),
          ),
        { type, ...numbers },
      );
    if (same) {
      await this.db
        .update(workout)
        .set({ ...numbers, garminId })
        .where(eq(workout.id, same.id));
      return;
    }
    const sport = isVague(type)
      ? ((await this.plannedSport(userId, numbers)) ?? type)
      : type;
    await this.db
      .insert(workout)
      .values({ ...numbers, type: sport, userId, garminId })
      // The button and the hourly look at the same moment
      .onDuplicateKeyUpdate({ set: numbers });
    await this.workouts.tickOff(userId, { ...numbers, type: sport });
  }

  private async plannedSport(
    userId: number,
    { day, time }: { day: string; time: string },
  ) {
    return sportAround(
      await this.planner.getOwn(userId, day, day),
      time,
      await this.workouts.types(userId),
    );
  }

  private async get<T>(path: string): Promise<T> {
    const isNew = !this.token;
    this.token ??= await this.requestToken();
    const response = await this.fetch(path, `Bearer ${this.token}`);
    if (response?.status === 401 && !isNew) {
      // It was from yesterday
      this.token = null;
      return this.get(path);
    }
    if (!response?.ok) throw this.failure(response);
    return (await response.json()) as T;
  }

  private async requestToken(): Promise<string> {
    const response = await this.fetch(
      TOKEN_PATH,
      `ApiKey ${this.garmin.apiKey}`,
      'POST',
    );
    if (!response?.ok) throw this.failure(response);
    const token = tokenFrom(await response.text());
    if (!token) {
      this.logger.warn('Garmin gave a token in a shape the app does not know');
      throw new BadGatewayException('Garmin did not answer as expected');
    }
    return token;
  }

  private fetch(path: string, authorization: string, method = 'GET') {
    return fetch(`${this.garmin.url}${path}`, {
      method,
      // No wish for JSON: the token isn't, and then it gives nothing at all
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
  }

  private failure(response: Response | null) {
    const status = response?.status;
    this.logger.warn(`Garmin answered ${status ?? 'nothing'}`);
    if (status === 401 || status === 403) {
      this.token = null;
      return new BadGatewayException(
        'Garmin does not accept the key: it may have run out',
      );
    }
    return new BadGatewayException(
      status === 429
        ? 'Garmin wants a break: the app tries again within the hour'
        : 'Garmin did not answer as expected',
    );
  }
}
