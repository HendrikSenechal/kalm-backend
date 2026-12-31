import { Injectable } from '@nestjs/common';
import { addDays, dayRange, localNow, onDay } from '../common/dates';
import { type MovedRoutine } from '../drizzle/schema.types';
import { rhythmFor } from '../insight/insight.service';
import { anchorsOn } from '../planner/anchors';
import { PlannerService } from '../planner/planner.service';
import { minutesOf } from '../routine/routine.rules';
import { RoutineService } from '../routine/routine.service';
import { UserService } from '../user/user.service';
import { endOf, type Taken, untilMidnight } from './plan-days';
import { aroundShift, type Shifted, shiftRoutines } from './shift-routines';

// When they didn't say
const WAKE = '08:00';
const BED = '23:00';

export type RoutineToMove = MovedRoutine & {
  from: string | null;
  now: string;
  usual: string | null;
};

/** What's already on their days, and where the routines go around it. */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly users: UserService,
    private readonly planner: PlannerService,
    private readonly routines: RoutineService,
  ) {}

  /**
   * When the routines, waking and bed would be on these days, around work and
   * late nights. With the day before and after, as those can change with it.
   */
  async shifted(
    userId: number,
    from: string,
    to: string,
    except: number[],
  ): Promise<Shifted[]> {
    const [start, end] = [addDays(from, -1), addDays(to, 1)];
    const [settings, { items, events, routineDays, anchorDays }, routines] =
      await Promise.all([
        this.users.getSettings(userId),
        this.planner.getRange(userId, start, end),
        this.routines.getAll(userId),
      ]);
    const own = items
      .filter(({ id }) => !except.includes(id))
      .map((item) => ({ ...item, away: false }));
    return shiftRoutines(
      dayRange(start, end).map((day) => ({
        day,
        wake: rhythmFor(settings, day).wake ?? WAKE,
        // The night after it, so tomorrow's
        bed: rhythmFor(settings, addDays(day, 1)).bed ?? BED,
        routines: routines.map((routine) => ({
          id: routine.id,
          timeOfDay: routine.timeOfDay,
          usual: routine.startTime,
          minutes: minutesOf(routine),
          chosen: routineDays.find(
            (row) =>
              row.chosen && row.day === day && row.routineId === routine.id,
          )?.startTime,
        })),
        meals: anchorsOn(settings.rhythm.anchors, anchorDays, day).map(
          ({ time }) => ({
            startTime: time,
            endTime: null,
            away: false,
          }),
        ),
        fixed: [
          ...onDay(own, day),
          ...onDay(events, day).map((event) => ({ ...event, away: true })),
        ].flatMap(({ startTime, endTime, away }) =>
          startTime ? [{ startTime, endTime: endTime ?? null, away }] : [],
        ),
      })),
    );
  }

  /** The routines that get another time than they have on that day now. */
  async routinesToMove(
    userId: number,
    shifted: Shifted[],
    from: string,
    to: string,
    now: string,
  ): Promise<Map<string, RoutineToMove[]>> {
    const [start, end] = [addDays(from, -1), addDays(to, 1)];
    const [routines, days, logs] = await Promise.all([
      this.routines.getAll(userId),
      this.routines.getDays(userId, start, end),
      this.routines.logs(userId, start, end),
    ]);
    const isFinished = (id: number, day: string) =>
      logs.some(
        (log) => log.day === day && log.routineId === id && log.completedAt,
      );
    const moved = new Map<string, RoutineToMove[]>();
    for (const { day, times } of shifted) {
      if (day < now.slice(0, 10)) continue;
      const isOver = (time: string | null) =>
        time !== null && `${day} ${time}` < now;
      const rows = routines.flatMap((routine): RoutineToMove[] => {
        const { id, name: title, startTime: usual, timeOfDay } = routine;
        const own = days.find((row) => row.day === day && row.routineId === id);
        const before = own?.startTime ?? usual;
        const at = times.get(id) ?? null;
        if (own?.chosen || at === before) return [];
        // Around the days they asked for, only the night in between
        if (day < from && timeOfDay !== 'evening') return [];
        if (day > to && timeOfDay !== 'morning') return [];
        // Too late to change, or done
        if (isOver(before) || isOver(at) || isFinished(id, day)) return [];
        const isUsual = at === usual;
        return [
          {
            id,
            title,
            startTime: isUsual ? null : at,
            was: own ? { startTime: own.startTime, chosen: own.chosen } : null,
            from: before,
            now: at ?? 'no set time',
            // Back at it: nothing to add
            usual: isUsual ? null : usual,
          },
        ];
      });
      if (rows.length) moved.set(day, rows);
    }
    return moved;
  }

  /**
   * What's spoken for on these days: yours, your calendars' and the routines,
   * at their times in `shifted` or else as they are now.
   */
  async taken(
    userId: number,
    from: string,
    to: string,
    except: number[],
    shifted: Shifted[] = [],
  ) {
    const [{ items, events, routineDays }, routines] = await Promise.all([
      this.planner.getRange(userId, from, to),
      this.routines.getAll(userId),
    ]);
    const timed = dayRange(from, to).flatMap((day) =>
      routines.flatMap((routine) => {
        const plan = shifted.find((one) => one.day === day);
        const time = plan
          ? plan.times.get(routine.id)
          : (routineDays.find(
              (row) => row.day === day && row.routineId === routine.id,
            )?.startTime ?? routine.startTime);
        return time ? [{ day, time, routine }] : [];
      }),
    );
    const own = items.filter(({ id }) => !except.includes(id));
    const taken: Taken[] = [
      ...[
        ...own.map((item) => ({
          ...item,
          endTime: untilMidnight(item),
          away: false,
        })),
        ...events.map((event) => ({
          ...event,
          title: event.calendar,
          away: true,
        })),
      ].flatMap(({ day, startTime, endTime, title, away }) =>
        startTime
          ? [
              {
                day,
                ...(away
                  ? aroundShift(startTime, endTime ?? endOf(startTime, null))
                  : { from: startTime, to: endOf(startTime, endTime) }),
                what: title,
              },
            ]
          : [],
      ),
      // Up earlier or later than usual: nothing in the night
      ...shifted.flatMap(({ day, from: start }) =>
        start && day >= from && day <= to
          ? [{ day, from: '00:00', to: start, what: 'sleep' }]
          : [],
      ),
      ...timed.map(({ day, time, routine }) => ({
        day,
        from: time,
        to: endOf(time, null, minutesOf(routine)),
        what: routine.name,
      })),
    ];
    // A routine with its own time is on every day already
    const there = [
      ...own.map(({ day, title }) => ({ day, title })),
      ...timed.map(({ day, routine }) => ({ day, title: routine.name })),
    ];
    return { taken, there, now: localNow() };
  }
}
