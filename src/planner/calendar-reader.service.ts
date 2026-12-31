import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { type Calendar, type CalendarBlock } from '../drizzle/schema.types';
import { addDays, today } from '../common/dates';
import { blocksAround } from './calendar-blocks';
import { parseCalendar } from './calendar.parse';
import { fetchCalendar } from './fetch-calendar';
import { CalendarEventDto } from './planner.dto';

const KEEP_MS = 15 * 60 * 1000;
const AHEAD_DAYS = 28;

/**
 * Reads calendars through their iCal link: Google's, or that of a work
 * schedule (only reading). Asked at most every 15 minutes; when one doesn't
 * answer, its last copy is used.
 */
@Injectable()
export class CalendarReaderService {
  private readonly logger = new Logger(CalendarReaderService.name);
  private readonly copies = new Map<string, { at: number; ics: string }>();

  /** All appointments with the blocks around them, and the names of the calendars that didn't answer. */
  async getRange(
    calendars: Calendar[],
    blocks: CalendarBlock[],
    from: string,
    to: string,
  ): Promise<{ items: CalendarEventDto[]; failed: string[] }> {
    const failed: string[] = [];
    const all = await Promise.all(
      calendars.map(async ({ name, url, color }) => {
        try {
          return parseCalendar(await this.read(url), from, to, (event) =>
            blocksAround(blocks, name, event),
          ).map((event) => ({
            ...event,
            calendar: name,
            color,
          }));
        } catch (error) {
          // Without the link: whoever has it can read the calendar
          this.logger.warn(
            `A calendar could not be read (${error instanceof Error ? error.name : 'unknown'})`,
          );
          failed.push(name);
          return [];
        }
      }),
    );
    return {
      items: all
        .flat()
        .toSorted((a, b) =>
          `${a.day}${a.startTime ?? ''}`.localeCompare(
            `${b.day}${b.startTime ?? ''}`,
          ),
        ),
      failed,
    };
  }

  /** Whether a link works: on how many of the next days there's something. */
  async check(url: string): Promise<number> {
    let ics: string;
    try {
      ics = await this.read(url);
    } catch {
      throw new BadRequestException(
        "This link doesn't open. Check that you copied all of it, and that it's the secret or private iCal link.",
      );
    }
    try {
      const events = parseCalendar(ics, today(), addDays(today(), AHEAD_DAYS));
      return new Set(events.map(({ day }) => day)).size;
    } catch {
      this.copies.delete(url);
      throw new BadRequestException(
        "There's no calendar behind this link. Look for the one in iCal format; it often ends in .ics.",
      );
    }
  }

  private async read(url: string): Promise<string> {
    const copy = this.copies.get(url);
    if (copy && copy.at > Date.now() - KEEP_MS) return copy.ics;
    try {
      const ics = await fetchCalendar(url);
      this.copies.set(url, { at: Date.now(), ics });
      return ics;
    } catch (error) {
      if (!copy) throw error;
      // Not asked again straight away
      copy.at = Date.now() - KEEP_MS + 60_000;
      return copy.ics;
    }
  }
}
