import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { RangeDto } from '../common/common.dto';
import { daysBetween } from '../common/dates';
import {
  AddCalendarDto,
  AnchorTimeDto,
  CalendarColorDto,
  SavePlannerItemDto,
} from './planner.dto';
import { CalendarService } from './calendar.service';
import { PlannerService } from './planner.service';

@ApiTags('Planner')
@ApiBearerAuth()
@Controller('planner')
export class PlannerController {
  constructor(
    private readonly planner: PlannerService,
    private readonly calendars: CalendarService,
  ) {}

  @Get()
  getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    if (daysBetween(from, to) > 62) {
      throw new BadRequestException('At most two months at a time');
    }
    return this.planner.getRange(me.id, from, to);
  }

  /** The secret address for Google Calendar's "From URL". */
  @Get('feed')
  feedUrl(@CurrentUser() me: Session) {
    return this.calendars.feedUrl(me.id);
  }

  @Post('feed')
  @HttpCode(200)
  renewFeed(@CurrentUser() me: Session) {
    return this.calendars.feedUrl(me.id, true);
  }

  @Post('calendars')
  addCalendar(@CurrentUser() me: Session, @Body() dto: AddCalendarDto) {
    return this.calendars.add(me.id, dto);
  }

  @Put('calendars/:id')
  @HttpCode(204)
  colorCalendar(
    @CurrentUser() me: Session,
    @Param('id') id: string,
    @Body() { color }: CalendarColorDto,
  ): Promise<void> {
    return this.calendars.setColor(me.id, id, color);
  }

  @Delete('calendars/:id')
  @HttpCode(204)
  removeCalendar(
    @CurrentUser() me: Session,
    @Param('id') id: string,
  ): Promise<void> {
    return this.calendars.remove(me.id, id);
  }

  /** Dinner at another time, on one day */
  @Put('anchors')
  @HttpCode(204)
  moveAnchor(
    @CurrentUser() me: Session,
    @Body() dto: AnchorTimeDto,
  ): Promise<void> {
    return this.planner.moveAnchor(me.id, dto);
  }

  @Post()
  create(@CurrentUser() me: Session, @Body() dto: SavePlannerItemDto) {
    return this.planner.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SavePlannerItemDto,
  ) {
    return this.planner.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.planner.remove(me.id, id);
  }
}
