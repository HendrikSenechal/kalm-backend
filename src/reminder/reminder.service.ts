import { Injectable, Logger } from '@nestjs/common';
import { type Settings } from '../drizzle/schema.types';
import { type NotificationType, PUSHED } from '../common/enums';
import {
  addDays,
  localNow,
  toMinutes,
  weekday,
  weekStart,
} from '../common/dates';
import { Repeating } from '../common/repeating';
import { AiService } from '../ai/ai.service';
import { isLow, toneFor } from '../assistant/tone';
import { CheckinService } from '../checkin/checkin.service';
import { lateNights } from '../checkin/night.rules';
import { pathOf, toSee } from '../friend/friend.rules';
import { FriendService } from '../friend/friend.service';
import { GoalService } from '../goal/goal.service';
import { HabitService } from '../habit/habit.service';
import { isDone, isDue, isPaused, missedInARow } from '../habit/habit.rules';
import { InsightService, rhythmFor } from '../insight/insight.service';
import {
  NotificationService,
  type NotifyInput,
} from '../notification/notification.service';
import { MealService } from '../meal/meal.service';
import { RoutineService } from '../routine/routine.service';
import { isMilestone } from '../quit/quit.rules';
import { QuitService } from '../quit/quit.service';
import { UserService } from '../user/user.service';
import { keyNotice } from '../workout/garmin-key';
import { bedtimeNudge, habitNudge } from './nudge';
import { checkupTime, isTime, movedAlong, windDownNow } from './reminder.rules';

const EVERY_MS = 60 * 1000;
const LOOK_BACK_DAYS = 30;
// Days of the same before it's called a pattern
const PATTERN_DAYS = 3;
// Longer ago says little about tonight
const RECENT_NIGHTS = 7;
// Not asked for: these leave room for the ones that are
const EXTRA: NotificationType[] = ['pattern', 'friend', 'weekly', 'milestone'];
const KEPT_FREE = 2;
// The list in the app stays short too
const QUIET_PER_DAY = 6;
// Asked how you are this recently: not again
const JUST_ASKED_MINUTES = 120;

const TIMES = {
  birthday: '09:00',
  milestone: '09:30',
  habitPattern: '12:30',
  pattern: '17:00',
  friend: '17:30',
  weekly: '18:00',
};
// From then until then: also when the app was off in the morning
const KEY_HOURS = ['10:00', '21:00'];

/**
 * Looks every minute whether there's something to remind you of. Nothing
 * while paused, and nothing twice (each notification has a key). Only the
 * daily ones of your settings are pushed; the others wait in the app.
 */
@Injectable()
export class ReminderService extends Repeating {
  private readonly logger = new Logger(ReminderService.name);
  private busy = false;

  constructor(
    private readonly users: UserService,
    private readonly habits: HabitService,
    private readonly checkins: CheckinService,
    private readonly friends: FriendService,
    private readonly goals: GoalService,
    private readonly quits: QuitService,
    private readonly routines: RoutineService,
    private readonly meals: MealService,
    private readonly notifications: NotificationService,
    private readonly insight: InsightService,
    private readonly ai: AiService,
  ) {
    super(EVERY_MS);
  }

  async run(now = localNow()): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const { id, settings } of await this.users.getAllActive()) {
        await this.remind(id, settings, now.slice(0, 10), now.slice(11));
      }
    } catch (error) {
      this.logger.warn(`Reminders failed: ${String(error)}`);
    } finally {
      this.busy = false;
    }
  }

  private async remind(
    userId: number,
    settings: Settings,
    day: string,
    now: string,
  ) {
    if (isPaused(settings.pauses, day)) return;
    const { quiet, keys } = await this.notifications.sentToday(userId);
    let left = QUIET_PER_DAY - quiet;
    for (const input of await this.due(userId, settings, day, now)) {
      if (keys.includes(input.key)) continue;
      if (PUSHED.includes(input.type)) {
        await this.notifications.notify(userId, input);
        continue;
      }
      const free = EXTRA.includes(input.type) ? left - KEPT_FREE : left;
      if (free > 0 && (await this.notifications.notify(userId, input))) left--;
    }
  }

  // Everything to say at this moment, the pushed ones first
  private async due(
    userId: number,
    settings: Settings,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    const lastMood = await this.checkins.lastMood(userId);
    return [
      ...(await this.routineReminder(userId, settings, 'morning', day, now)),
      ...(await this.foodReminder(userId, settings, day, now)),
      ...(await this.checkup(userId, settings, day, now)),
      ...(await this.lettingGoCheckin(userId, settings, day, now)),
      ...(await this.routineReminder(userId, settings, 'evening', day, now)),
      ...(await this.todoReminders(userId, day, now)),
      ...(await this.habitReminders(userId, settings, lastMood, day, now)),
      ...(await this.windDown(userId, settings, lastMood, day, now)),
      ...this.garminKey(settings, day, now),
      ...(await this.milestones(userId, day, now)),
      ...(await this.friendReminders(userId, day, now)),
      ...(await this.patterns(userId, day, now)),
      ...(await this.weekly(userId, day, now)),
    ];
  }

  // Without a time it's on Today already
  private async todoReminders(
    userId: number,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    return (await this.goals.getOpenOn(userId, day))
      .filter(({ time }) => isTime(time, now))
      .map(({ id, title, time }) => ({
        type: 'todo' as const,
        // Again when you put it at another time
        key: `todo-${id}-${day}-${time}`,
        title,
        body: 'You wanted to be reminded of this now.',
        path: '/',
      }));
  }

  // The routine of that part of the day, or the check-in without one
  private async routineReminder(
    userId: number,
    { pushes }: Settings,
    moment: 'morning' | 'evening',
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    // Off is off, also on a day the routine moves
    if (!pushes[moment]) return [];
    const [routines, logs, checkins] = await Promise.all([
      this.routines.getFor(userId, day),
      this.routines.logs(userId, day, day),
      this.checkins.getRange(userId, day, day),
    ]);
    const own = routines.filter(({ timeOfDay }) => timeOfDay === moment);
    if (!isTime(movedAlong(pushes[moment], own), now)) return [];
    const open = own.filter(
      ({ id }) =>
        !logs.some((log) => log.routineId === id && log.completedAt !== null),
    );
    const done = own.length
      ? !open.length
      : checkins.some((row) => row.moment === moment);
    if (done) return [];
    const morning = moment === 'morning';
    return [
      {
        type: 'checkin',
        key: `${moment}-${day}`,
        title: morning ? 'Good morning' : 'Time to slow down',
        body: open.length
          ? `${open[0].name}: one step at a time.`
          : morning
            ? 'How do you feel, and what are your three priorities?'
            : 'Take a minute to look back on your day.',
        path: open.length ? '/' : `/check-in/${moment}`,
      },
    ];
  }

  private async foodReminder(
    userId: number,
    { pushes }: Settings,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    if (!isTime(pushes.food, now)) return [];
    const meals = await this.meals.getRange(userId, day, day);
    if (meals.some(({ kind }) => kind === 'lunch')) return [];
    return [
      {
        type: 'food',
        key: `food-${day}`,
        title: 'Time to eat something',
        body: 'Take a moment for lunch, and a glass of water.',
        path: '/track/meals',
      },
    ];
  }

  private async checkup(
    userId: number,
    { pushes }: Settings,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    if (!pushes.checkup) return [];
    const at = checkupTime(`${userId}-${day}`, [
      pushes.morning,
      pushes.food,
      pushes.lettingGo,
      pushes.evening,
    ]);
    if (!isTime(at, now)) return [];
    const [last] = (await this.checkins.getRange(userId, day, day))
      .map(({ time }) => time)
      .sort()
      .reverse();
    if (last && toMinutes(now) - toMinutes(last) < JUST_ASKED_MINUTES) {
      return [];
    }
    return [
      {
        type: 'checkin',
        key: `checkup-${day}`,
        title: 'How are you right now?',
        body: 'One tap is enough.',
        path: '/check-in/other',
      },
    ];
  }

  // Doesn't say what it's about: others may see your phone
  private async lettingGoCheckin(
    userId: number,
    { pushes }: Settings,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    if (!isTime(pushes.lettingGo, now)) return [];
    const quits = await this.quits.getActive(userId, day);
    if (quits.every(({ answered }) => answered)) return [];
    return [
      {
        type: 'lettinggo',
        key: `lettinggo-${day}`,
        title: 'How did today go?',
        body: 'A quick check-in with yourself.',
        path: '/track/letting-go?checkin=1',
      },
    ];
  }

  private async habitReminders(
    userId: number,
    { pauses, maxTone }: Settings,
    lastMood: number | null,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    const askPattern = isTime(TIMES.habitPattern, now) && !isLow(lastMood);
    const habits = await this.habits.withCounts(
      userId,
      addDays(weekStart(day), -LOOK_BACK_DAYS - 7),
      addDays(weekStart(day), 6),
    );
    return habits.flatMap((habit): NotifyInput[] => {
      const { counts, name, reminderTime } = habit;
      const asked = isTime(reminderTime, now);
      if (!asked && !(askPattern && !reminderTime)) return [];
      if (!isDue(habit, day, counts) || isDone(habit, counts, day)) return [];
      const missed = missedInARow(habit, counts, pauses, addDays(day, -1));
      const body = habitNudge(name, missed, toneFor(missed, lastMood, maxTone));
      if (asked) {
        return [
          {
            type: 'habit',
            key: `habit-${habit.id}-${day}`,
            title: name,
            body,
            path: '/',
          },
        ];
      }
      if (missed < PATTERN_DAYS) return [];
      return [
        {
          type: 'pattern',
          key: `pattern-habit-${habit.id}-${weekStart(day)}`,
          title: name,
          body,
          path: '/track/habits',
        },
      ];
    });
  }

  // Doesn't say what it's about: others may see your phone
  private async milestones(
    userId: number,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    if (!isTime(TIMES.milestone, now)) return [];
    return (await this.quits.getActive(userId, day))
      .filter(({ daysFree }) => isMilestone(daysFree))
      .map(({ id, daysFree }) => ({
        type: 'milestone' as const,
        key: `milestone-${id}-${day}`,
        title: daysFree === 1 ? 'One day' : `${daysFree} days`,
        body: 'You chose this for yourself, and you are doing it.',
        path: `/track/letting-go/${id}`,
      }));
  }

  // Only on your phone when bedtime keeps slipping
  private async windDown(
    userId: number,
    settings: Settings,
    lastMood: number | null,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    const night = windDownNow(settings, day, now);
    if (!night) return [];
    const nights = await this.checkins.getSleep(
      userId,
      addDays(night.wakeDay, -RECENT_NIGHTS),
      addDays(night.wakeDay, -1),
    );
    const late = lateNights(
      nights.map((row) => ({
        bedtime: row.bedtime,
        goal: rhythmFor(settings, row.day).bed,
      })),
    );
    return [
      {
        type: late.inARow >= PATTERN_DAYS ? 'sleep' : 'winddown',
        key: `winddown-${night.wakeDay}`,
        title: 'Time to wind down',
        body: bedtimeNudge(
          night.bed,
          late,
          toneFor(late.inARow, lastMood, settings.maxTone),
        ),
        path: late.inARow ? '/track/sleep' : '/',
      },
    ];
  }

  private garminKey(
    { garminKeyExpires }: Settings,
    day: string,
    now: string,
  ): NotifyInput[] {
    const notice = keyNotice(garminKeyExpires, day);
    if (!notice || now < KEY_HOURS[0] || now >= KEY_HOURS[1]) return [];
    const { stage, title, body } = notice;
    return [
      {
        type: 'key',
        key: `key-${garminKeyExpires}-${stage}`,
        title,
        body,
        path: '/settings#garmin',
      },
    ];
  }

  private async friendReminders(
    userId: number,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    const birthdays = isTime(TIMES.birthday, now);
    const due = isTime(TIMES.friend, now);
    if (!birthdays && !due) return [];
    const friends = await this.friends.getActive(userId);
    if (birthdays) {
      return friends
        .filter(({ birthdayIn }) => birthdayIn === 0 || birthdayIn === 3)
        .map(({ id, name, birthdayIn }) => ({
          type: 'birthday' as const,
          key: `birthday-${id}-${day}`,
          title: `${name}'s birthday`,
          body:
            birthdayIn === 0
              ? `It's ${name}'s birthday today.`
              : `${name}'s birthday is in 3 days.`,
          path: `/track/friends/${id}`,
        }));
    }
    // One a day at most, the longest ago first
    const [friend] = toSee(friends).filter(
      ({ overdue }) => (overdue ?? -1) >= 0,
    );
    if (!friend) return [];
    return [
      {
        type: 'friend',
        key: `friend-${friend.id}-${weekStart(day)}`,
        title: `Catch up with ${friend.name}?`,
        body:
          friend.daysAgo === null
            ? `You wanted to see ${friend.name} more often. A message is a start.`
            : `It's been ${friend.daysAgo} days since you saw ${friend.name}.`,
        path: pathOf(friend),
      },
    ];
  }

  private async patterns(
    userId: number,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    if (!isTime(TIMES.pattern, now)) return [];
    const { days } = await this.insight.facts(
      userId,
      addDays(day, -PATTERN_DAYS),
      addDays(day, -1),
    );
    if (days.length < PATTERN_DAYS) return [];
    const week = weekStart(day);
    if (days.every(({ mood }) => mood !== null && mood <= 2.5)) {
      return [
        {
          type: 'pattern',
          key: `pattern-mood-${week}`,
          title: 'A few heavy days',
          body: 'Your mood has been low for a few days. Be kind to yourself. Want to look at what helped before, or talk to someone?',
          path: '/assistant',
        },
      ];
    }
    if (days.every(({ breakfast }) => breakfast === false)) {
      return [
        {
          type: 'pattern',
          key: `pattern-breakfast-${week}`,
          title: 'Breakfast',
          body: `No breakfast for ${PATTERN_DAYS} days. What would be the easiest one for tomorrow?`,
          path: '/track/meals',
        },
      ];
    }
    return [];
  }

  private async weekly(
    userId: number,
    day: string,
    now: string,
  ): Promise<NotifyInput[]> {
    // With an AI there's the report on Monday (report.service.ts)
    if (this.ai.ready) return [];
    if (weekday(day) !== 7 || !isTime(TIMES.weekly, now)) return [];
    const { current } = await this.insight.consistency(userId);
    if (current.score === null) return [];
    return [
      {
        type: 'weekly',
        key: `weekly-${weekStart(day)}`,
        title: 'Your week',
        body: `You were ${current.score}% consistent this week. Have a look at what went well.`,
        path: '/track',
      },
    ];
  }
}
