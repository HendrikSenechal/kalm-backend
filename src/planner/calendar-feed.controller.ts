import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CalendarService } from './calendar.service';

/** Fetched by Google Calendar, which can't sign in: the address is secret. */
@ApiTags('Calendar feed')
@Controller('calendar-feed')
export class CalendarFeedController {
  constructor(private readonly calendars: CalendarService) {}

  @Public()
  @Get(':token.ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=300')
  feed(@Param('token') token: string): Promise<string> {
    return this.calendars.feed(token);
  }
}
