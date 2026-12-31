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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { CreatedDto } from '../common/common.dto';
import { LogRoutineDto, RoutineTimeDto, SaveRoutineDto } from './routine.dto';
import { RoutineService } from './routine.service';

@ApiTags('Routines')
@ApiBearerAuth()
@Controller('routines')
export class RoutineController {
  constructor(private readonly routines: RoutineService) {}

  @Get()
  async getAll(@CurrentUser() me: Session) {
    return { items: await this.routines.getAll(me.id) };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveRoutineDto,
  ): Promise<CreatedDto> {
    return this.routines.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveRoutineDto,
  ): Promise<void> {
    return this.routines.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.routines.remove(me.id, id);
  }

  /** Another time on one day, chosen by hand */
  @Put(':id/day')
  @HttpCode(204)
  setDay(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() { day, startTime }: RoutineTimeDto,
  ): Promise<void> {
    return this.routines.setDay(
      me.id,
      id,
      day,
      startTime ? { startTime, chosen: true } : null,
    );
  }

  @Put(':id/log')
  @HttpCode(204)
  log(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LogRoutineDto,
  ): Promise<void> {
    return this.routines.log(me.id, id, dto);
  }
}
