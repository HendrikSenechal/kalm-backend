import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { DEFAULT_SETTINGS } from '../drizzle/default-settings';
import { user } from '../drizzle/schema';
import { type Settings } from '../drizzle/schema.types';
import { type AiConfig } from '../config/configuration';
import { DEFAULT_CALENDAR_COLOR } from '../common/enums';
import { AuthService } from '../auth/auth.service';
import { addDays, today } from '../common/dates';
import { ChangePasswordDto, ProfileDto, UpdateProfileDto } from './user.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  async getProfile(id: number): Promise<ProfileDto> {
    const row = await this.getRow(id);
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      colorMode: row.colorMode,
      settings: withDefaults(row.settings),
      aiReady: hasAi(this.config.getOrThrow<AiConfig>('ai')),
    };
  }

  async getSettings(id: number): Promise<Settings> {
    return withDefaults((await this.getRow(id)).settings);
  }

  /** Every active account, for the reminders. */
  async getAllActive(): Promise<
    { id: number; name: string; settings: Settings }[]
  > {
    const rows = await this.db.select().from(user).where(eq(user.active, 1));
    return rows.map(({ id, name, settings }) => ({
      id,
      name,
      settings: withDefaults(settings),
    }));
  }

  async update(id: number, dto: UpdateProfileDto): Promise<ProfileDto> {
    if (Object.values(dto).some((value) => value !== undefined)) {
      await this.db.update(user).set(dto).where(eq(user.id, id));
    }
    return this.getProfile(id);
  }

  async saveSettings(id: number, settings: Settings): Promise<ProfileDto> {
    await this.db.update(user).set({ settings }).where(eq(user.id, id));
    return this.getProfile(id);
  }

  /** Pause mode from today, or ending it: today counts again. */
  async setPaused(id: number, paused: boolean): Promise<ProfileDto> {
    const settings = await this.getSettings(id);
    const day = today();
    const pauses = settings.pauses.flatMap((pause) => {
      if (pause.to && pause.to < day) return [pause];
      // Running: it ends yesterday, or is gone if it only began today
      return pause.from < day ? [{ ...pause, to: addDays(day, -1) }] : [];
    });
    if (paused) pauses.push({ from: day, to: null });
    return this.saveSettings(id, { ...settings, pauses });
  }

  /** A new password signs out every device; this one gets a new token. */
  async changePassword(
    id: number,
    { current, next }: ChangePasswordDto,
  ): Promise<string> {
    const row = await this.getRow(id);
    if (!(await this.auth.verifyPassword(current, row.password))) {
      throw new BadRequestException('Your current password is not right');
    }
    await this.db
      .update(user)
      .set({
        password: await this.auth.hashPassword(next),
        tokenVersion: row.tokenVersion + 1,
      })
      .where(eq(user.id, id));
    return this.auth.signJwt(await this.getRow(id), true);
  }

  private async getRow(id: number) {
    const [row] = await this.db.select().from(user).where(eq(user.id, id));
    if (!row) throw new NotFoundException('No such account');
    return row;
  }
}

const hasAi = ({ apiKey, geminiApiKey, groqApiKey }: AiConfig) =>
  Boolean(apiKey || geminiApiKey || groqApiKey);

// A setting added later has its default until it's saved; one that's no longer
// there is left out
const withDefaults = (settings: Settings): Settings => {
  const { ...known } = DEFAULT_SETTINGS;
  for (const name of Object.keys(known) as (keyof Settings)[]) {
    if (settings[name] !== undefined) {
      Object.assign(known, { [name]: settings[name] });
    }
  }
  // From when there was only Google's
  const { googleIcalUrl: url } = settings as { googleIcalUrl?: string | null };
  if (!settings.calendars && url) {
    known.calendars = [
      {
        id: 'google',
        name: 'Google Calendar',
        url,
        color: DEFAULT_CALENDAR_COLOR,
      },
    ];
  }
  // From before you could choose one
  known.calendars = known.calendars.map((calendar) => ({
    ...calendar,
    color: calendar.color ?? DEFAULT_CALENDAR_COLOR,
  }));
  // Parts that were added later
  known.aboutMe = { ...DEFAULT_SETTINGS.aboutMe, ...settings.aboutMe };
  known.targets = { ...DEFAULT_SETTINGS.targets, ...settings.targets };
  known.week = { ...DEFAULT_SETTINGS.week, ...settings.week };
  return known;
};
