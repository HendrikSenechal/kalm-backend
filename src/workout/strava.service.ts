import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { stravaAccount, workout } from '../drizzle/schema';
import { type StravaConfig } from '../config/configuration';

const CHECK_EVERY_MS = 60 * 60 * 1000;
const FIRST_CHECK_MS = 30 * 1000;
const TIMEOUT_MS = 20_000;
// How far back each look goes: late uploads and later changes are picked up
const LOOK_BACK_DAYS = 30;
const PER_PAGE = 100;

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

interface Activity {
  id: number;
  sport_type?: string;
  type?: string;
  // Local time, though it ends in Z
  start_date_local: string;
  moving_time: number;
  distance?: number;
  average_heartrate?: number;
  total_elevation_gain?: number;
}

const TYPES: [RegExp, string][] = [
  [/run/i, 'running'],
  [/ride|handcycle|velomobile/i, 'cycling'],
  [/walk|hike/i, 'walking'],
  [/soccer/i, 'football'],
];

/** Strava's "WeightTraining" as a type here: "Weight training". */
function sportFrom(name: string): string {
  const known = TYPES.find(([pattern]) => pattern.test(name));
  if (known) return known[1];
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Brings in the workouts from your own Strava account (where Garmin uploads
 * them): every hour, and with the button. What comes from here is only shown
 * to you and never sent to the AI, as Strava's API agreement asks.
 */
@Injectable()
export class StravaService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(StravaService.name);
  private readonly strava: StravaConfig;
  private readonly apiUrl: string;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.strava = config.getOrThrow<StravaConfig>('strava');
    this.apiUrl = config.getOrThrow<string>('apiUrl');
  }

  onApplicationBootstrap() {
    if (!this.ready) return;
    this.timers.push(setTimeout(() => void this.syncAll(), FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.syncAll(), CHECK_EVERY_MS));
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  private get ready() {
    return Boolean(this.strava.clientId && this.strava.clientSecret);
  }

  async status(userId: number) {
    const [account] = await this.db
      .select({ syncedAt: stravaAccount.syncedAt })
      .from(stravaAccount)
      .where(eq(stravaAccount.userId, userId));
    return {
      available: this.ready,
      connected: Boolean(account),
      syncedAt: account?.syncedAt
        ? `${account.syncedAt.replace(' ', 'T')}Z`
        : null,
    };
  }

  /** Strava's page that asks your permission. */
  connectUrl(userId: number): string {
    if (!this.ready) {
      throw new ServiceUnavailableException(
        'Strava needs STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET',
      );
    }
    const query = new URLSearchParams({
      client_id: this.strava.clientId,
      redirect_uri: `${this.apiUrl}/api/strava/callback`,
      response_type: 'code',
      scope: 'activity:read',
      // Who asked, signed: the callback comes back without being signed in
      state: this.jwt.sign({ strava: userId }, { expiresIn: '10m' }),
    });
    return `${this.strava.url}/oauth/authorize?${query}`;
  }

  async connect(code: string, state: string): Promise<void> {
    let userId: number;
    try {
      userId = this.jwt.verify<{ strava: number }>(state).strava;
    } catch {
      throw new BadRequestException('This link has expired');
    }
    if (!userId) throw new BadRequestException('This link is not valid');
    await this.storeTokens(
      userId,
      await this.requestTokens({ grant_type: 'authorization_code', code }),
    );
    await this.sync(userId);
  }

  /** Forgets the account; the workouts it brought in stay. */
  async disconnect(userId: number): Promise<void> {
    await this.db.delete(stravaAccount).where(eq(stravaAccount.userId, userId));
  }

  async sync(userId: number): Promise<number> {
    const [account] = await this.db
      .select()
      .from(stravaAccount)
      .where(eq(stravaAccount.userId, userId));
    if (!account) throw new BadRequestException('Strava is not connected');

    let token = account.accessToken;
    if (account.expiresAt < Date.now() / 1000 + 300) {
      const tokens = await this.requestTokens({
        grant_type: 'refresh_token',
        refresh_token: account.refreshToken,
      });
      await this.storeTokens(userId, tokens);
      token = tokens.access_token;
    }

    const after = Math.floor(Date.now() / 1000) - LOOK_BACK_DAYS * 24 * 3600;
    let count = 0;
    for (let page = 1; ; page++) {
      const activities = await this.fetch<Activity[]>(
        `/api/v3/athlete/activities?after=${after}&per_page=${PER_PAGE}&page=${page}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      for (const activity of activities) await this.store(userId, activity);
      count += activities.length;
      if (activities.length < PER_PAGE) break;
    }
    await this.db
      .update(stravaAccount)
      .set({
        syncedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      })
      .where(eq(stravaAccount.userId, userId));
    return count;
  }

  // Strava's fields follow Strava; how it felt and the notes stay yours
  private async store(userId: number, activity: Activity) {
    const facts = {
      type: sportFrom(activity.sport_type ?? activity.type ?? 'Workout').slice(
        0,
        50,
      ),
      day: activity.start_date_local.slice(0, 10),
      time: activity.start_date_local.slice(11, 16),
      minutes: Math.max(1, Math.round(activity.moving_time / 60)),
      distanceKm: activity.distance
        ? Math.round(activity.distance / 10) / 100
        : null,
      heartRate: activity.average_heartrate
        ? Math.round(activity.average_heartrate)
        : null,
      elevation: activity.total_elevation_gain
        ? Math.round(activity.total_elevation_gain)
        : null,
    };
    await this.db
      .insert(workout)
      .values({ ...facts, userId, stravaId: String(activity.id) })
      .onDuplicateKeyUpdate({ set: facts });
  }

  private async syncAll() {
    const accounts = await this.db
      .select({ userId: stravaAccount.userId })
      .from(stravaAccount)
      .catch(() => []);
    for (const { userId } of accounts) {
      await this.sync(userId).catch((error) =>
        this.logger.warn(`Strava sync failed: ${String(error)}`),
      );
    }
  }

  private requestTokens(body: Record<string, string>): Promise<Tokens> {
    return this.fetch<Tokens>('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: this.strava.clientId,
        client_secret: this.strava.clientSecret,
        ...body,
      }),
    });
  }

  private async storeTokens(userId: number, tokens: Tokens) {
    const values = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: tokens.expires_at,
    };
    await this.db
      .insert(stravaAccount)
      .values({ userId, ...values })
      .onDuplicateKeyUpdate({ set: values });
  }

  private async fetch<T>(path: string, init: RequestInit): Promise<T> {
    const response = await fetch(`${this.strava.url}${path}`, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (!response?.ok) {
      this.logger.warn(`Strava answered ${response?.status ?? 'nothing'}`);
      throw new BadGatewayException(
        response?.status === 401
          ? 'Strava wants you to connect again'
          : 'Strava did not answer as expected',
      );
    }
    return (await response.json()) as T;
  }
}
