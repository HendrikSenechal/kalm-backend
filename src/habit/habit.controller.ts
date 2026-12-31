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
import { HabitDayDto, HabitDto, LogHabitDto, SaveHabitDto } from './habit.dto';
import { HabitService } from './habit.service';

@ApiTags('Habits')
@ApiBearerAuth()
@Controller('habits')
export class HabitController {
  constructor(private readonly habits: HabitService) {}

  @Get()
  async getAll(@CurrentUser() me: Session): Promise<{ items: HabitDto[] }> {
    return { items: await this.habits.getAll(me.id) };
  }

  @Get(':id/history')
  async history(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Query() { from, to }: RangeDto,
  ): Promise<{ items: HabitDayDto[] }> {
    if (daysBetween(from, to) > 400) {
      throw new BadRequestException('At most 400 days at a time');
    }
    return { items: await this.habits.history(me.id, id, from, to) };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveHabitDto,
  ): Promise<{ id: number }> {
    return this.habits.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveHabitDto,
  ): Promise<void> {
    return this.habits.update(me.id, id, dto);
  }

  @Put(':id/log')
  @HttpCode(204)
  log(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LogHabitDto,
  ): Promise<void> {
    return this.habits.log(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.habits.remove(me.id, id);
  }
}
