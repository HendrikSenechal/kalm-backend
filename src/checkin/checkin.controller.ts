import {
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
import { ParseDayPipe } from '../common/parseDay.pipe';
import { SaveCheckinDto, SaveDayPlanDto, SaveSleepDto } from './checkin.dto';
import { CheckinService } from './checkin.service';

@ApiTags('Mood, sleep and the day')
@ApiBearerAuth()
@Controller()
export class CheckinController {
  constructor(private readonly checkins: CheckinService) {}

  @Get('checkins')
  async getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.checkins.getRange(me.id, from, to) };
  }

  @Post('checkins')
  create(@CurrentUser() me: Session, @Body() dto: SaveCheckinDto) {
    return this.checkins.create(me.id, dto);
  }

  @Put('checkins/:id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveCheckinDto,
  ) {
    return this.checkins.update(me.id, id, dto);
  }

  @Delete('checkins/:id')
  @HttpCode(204)
  remove(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.checkins.remove(me.id, id);
  }

  @Get('sleep')
  async getSleep(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.checkins.getSleep(me.id, from, to) };
  }

  /** The night that ended on this day. */
  @Put('sleep/:day')
  @HttpCode(204)
  saveSleep(
    @CurrentUser() me: Session,
    @Param('day', ParseDayPipe) day: string,
    @Body() dto: SaveSleepDto,
  ) {
    return this.checkins.saveSleep(me.id, day, dto);
  }

  @Put('day-plans/:day')
  @HttpCode(204)
  saveDayPlan(
    @CurrentUser() me: Session,
    @Param('day', ParseDayPipe) day: string,
    @Body() dto: SaveDayPlanDto,
  ) {
    return this.checkins.saveDayPlan(me.id, day, dto);
  }
}
