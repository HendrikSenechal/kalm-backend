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
import { SaveGoalDto, SaveTodoDto } from './goal.dto';
import { GoalService } from './goal.service';

@ApiTags('Goals and to-dos')
@ApiBearerAuth()
@Controller()
export class GoalController {
  constructor(private readonly goals: GoalService) {}

  /** Both, most important first; to-dos done long ago are left out. */
  @Get('goals')
  getAll(@CurrentUser() me: Session) {
    return this.goals.getCurrent(me.id);
  }

  @Post('goals')
  createGoal(
    @CurrentUser() me: Session,
    @Body() dto: SaveGoalDto,
  ): Promise<CreatedDto> {
    return this.goals.createGoal(me.id, dto);
  }

  @Put('goals/:id')
  @HttpCode(204)
  updateGoal(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveGoalDto,
  ): Promise<void> {
    return this.goals.updateGoal(me.id, id, dto);
  }

  @Delete('goals/:id')
  @HttpCode(204)
  removeGoal(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.goals.removeGoal(me.id, id);
  }

  @Get('todos/archive')
  async getArchive(@CurrentUser() me: Session) {
    return { items: await this.goals.getArchive(me.id) };
  }

  @Post('todos')
  createTodo(
    @CurrentUser() me: Session,
    @Body() dto: SaveTodoDto,
  ): Promise<CreatedDto> {
    return this.goals.createTodo(me.id, dto);
  }

  @Put('todos/:id')
  @HttpCode(204)
  updateTodo(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveTodoDto,
  ): Promise<void> {
    return this.goals.updateTodo(me.id, id, dto);
  }

  @Delete('todos/:id')
  @HttpCode(204)
  removeTodo(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.goals.removeTodo(me.id, id);
  }
}
