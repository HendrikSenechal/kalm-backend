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
import { SaveWorkoutDto } from './workout.dto';
import { WorkoutService } from './workout.service';

@ApiTags('Sports')
@ApiBearerAuth()
@Controller('workouts')
export class WorkoutController {
  constructor(private readonly workouts: WorkoutService) {}

  @Get()
  async getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.workouts.getRange(me.id, from, to) };
  }

  @Get('types')
  async types(@CurrentUser() me: Session) {
    return { items: await this.workouts.types(me.id) };
  }

  @Post()
  create(@CurrentUser() me: Session, @Body() dto: SaveWorkoutDto) {
    return this.workouts.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveWorkoutDto,
  ) {
    return this.workouts.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.workouts.remove(me.id, id);
  }
}
