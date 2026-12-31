import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { ParseDayPipe } from '../common/parseDay.pipe';
import { PlannedDayService } from './planned-day.service';

@ApiTags('Planned days')
@ApiBearerAuth()
@Controller('planned-days')
export class PlannedDayController {
  constructor(private readonly days: PlannedDayService) {}

  /** From today on, with what was last rearranged. */
  @Get()
  async getAll(@CurrentUser() me: Session) {
    return { items: await this.days.getAll(me.id) };
  }

  /** From now on it's rearranged when something changes. */
  @Put(':day')
  @HttpCode(204)
  mark(@CurrentUser() me: Session, @Param('day', ParseDayPipe) day: string) {
    return this.days.mark(me.id, day);
  }

  @Delete(':day')
  @HttpCode(204)
  unmark(@CurrentUser() me: Session, @Param('day', ParseDayPipe) day: string) {
    return this.days.unmark(me.id, day);
  }

  @Post(':day/undo')
  @HttpCode(204)
  undo(@CurrentUser() me: Session, @Param('day', ParseDayPipe) day: string) {
    return this.days.undo(me.id, day);
  }
}
