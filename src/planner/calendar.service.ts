import { randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gte } from 'drizzle-orm';
import { addDays, fromMinutes, today, toMinutes } from '../common/dates';
import { type CalendarColor, DEFAULT_CALENDAR_COLOR } from '../common/enums';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { plannerItem, user } from '../drizzle/schema';
import { FriendService } from '../friend/friend.service';
import { type RoutineDto } from '../routine/routine.dto';
import { minutesOf } from '../routine/routine.rules';
import { RoutineService } from '../routine/routine.service';
import { type ResultOf } from '../types/result-of';
import { UserService } from '../user/user.service';
import { buildFeed, type FeedEvent } from './calendar-feed';
import { CalendarReaderService } from './calendar-reader.service';
import { AddCalendarDto } from './planner.dto';

const FEED_DAYS_BACK = 60;
const EVER = '9999-12-31';
const MOST_CALENDARS = 10;

/** The calendars you added, and your own one for Google Calendar. */
@Injectable()
export class CalendarService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly reader: CalendarReaderService,
    private readonly users: UserService,
    private readonly friends: FriendService,
    private readonly routines: RoutineService,
    private readonly config: ConfigService,
  ) {}

  /** Reads it first, so a wrong link is noticed straight away. */
  async add(
    userId: number,
    { name, url, color = DEFAULT_CALENDAR_COLOR }: AddCalendarDto,
  ) {
    const settings = await this.users.getSettings(userId);
    if (settings.calendars.some((calendar) => calendar.url === url)) {
      throw new BadRequestException('You have this calendar already');
    }
    if (settings.calendars.length >= MOST_CALENDARS) {
      throw new BadRequestException(`At most ${MOST_CALENDARS} calendars`);
    }
    const daysAhead = await this.reader.check(url);
    const id = randomUUID();
    await this.users.saveSettings(userId, {
      ...settings,
      calendars: [...settings.calendars, { id, name, url, color }],
    });
    return { id, daysAhead };
  }

  async setColor(
    userId: number,
    id: string,
    color: CalendarColor,
  ): Promise<void> {
    const settings = await this.users.getSettings(userId);
    if (!settings.calendars.some((one) => one.id === id)) {
      throw new NotFoundException('No such calendar');
    }
    await this.users.saveSettings(userId, {
      ...settings,
      calendars: settings.calendars.map((one) =>
        one.id === id ? { ...one, color } : one,
      ),
    });
  }

  async remove(userId: number, id: string): Promise<void> {
    const settings = await this.users.getSettings(userId);
    const calendars = settings.calendars.filter((one) => one.id !== id);
    if (calendars.length === settings.calendars.length) {
      throw new NotFoundException('No such calendar');
    }
    await this.users.saveSettings(userId, { ...settings, calendars });
  }

  /** The address of your feed; `renew` ends the old one. */
  async feedUrl(userId: number, renew = false): Promise<{ url: string }> {
    const [row] = await this.db
      .select({ token: user.calendarToken })
      .from(user)
      .where(eq(user.id, userId));
    let token = row?.token;
    if (!token || renew) {
      token = randomBytes(32).toString('base64url');
      await this.db
        .update(user)
        .set({ calendarToken: token })
        .where(eq(user.id, userId));
    }
    return {
      url: `${this.config.get<string>('apiUrl')}/api/calendar-feed/${token}.ics`,
    };
  }

  /** Your items, routines with a fixed time and birthdays. */
  async feed(token: string): Promise<string> {
    const [account] = await this.db
      .select({ id: user.id, active: user.active })
      .from(user)
      .where(eq(user.calendarToken, token));
    if (!account?.active) throw new NotFoundException('No such calendar');
    const [items, routines, moved, friends] = await Promise.all([
      this.db
        .select()
        .from(plannerItem)
        .where(
          and(
            eq(plannerItem.userId, account.id),
            gte(plannerItem.day, addDays(today(), -FEED_DAYS_BACK)),
          ),
        ),
      this.routines.getAll(account.id),
      this.routines.getDays(account.id, today(), EVER),
      this.friends.getActive(account.id),
    ]);
    return buildFeed([
      ...items.map(itemEvent),
      ...routineEvents(routines, moved),
      ...birthdayEvents(friends),
    ]);
  }
}

const itemEvent = (item: typeof plannerItem.$inferSelect): FeedEvent => ({
  uid: `item-${item.id}`,
  title: item.title,
  day: item.day,
  startTime: item.startTime,
  endTime: item.endTime,
  notes: item.notes,
});

const routineEvent = ({ name, steps }: RoutineDto, startTime: string) => ({
  title: name,
  startTime,
  endTime: fromMinutes(toMinutes(startTime) + minutesOf({ steps })),
  notes: steps.map((step) => step.name).join('\n'),
});

/** Every day, except where it's at another time on that one day. */
const routineEvents = (
  routines: RoutineDto[],
  moved: ResultOf<RoutineService['getDays']>,
): FeedEvent[] => [
  ...routines.flatMap((routine) =>
    routine.startTime
      ? [
          {
            ...routineEvent(routine, routine.startTime),
            uid: `routine-${routine.id}`,
            day: today(),
            repeat: 'DAILY' as const,
            except: moved
              .filter(({ routineId }) => routineId === routine.id)
              .map(({ day }) => day),
          },
        ]
      : [],
  ),
  ...moved.flatMap(({ routineId, day, startTime }) =>
    routines
      .filter(({ id }) => id === routineId)
      .map((routine) => ({
        ...routineEvent(routine, startTime),
        uid: `routine-${routineId}-${day}`,
        day,
      })),
  ),
];

const birthdayEvents = (
  friends: ResultOf<FriendService['getActive']>,
): FeedEvent[] =>
  friends.flatMap(({ id, name, birthday }) =>
    birthday
      ? [
          {
            uid: `birthday-${id}`,
            title: `${name}'s birthday`,
            day: birthday,
            startTime: null,
            endTime: null,
            notes: null,
            repeat: 'YEARLY' as const,
          },
        ]
      : [],
  );
