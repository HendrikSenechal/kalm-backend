import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { RangeDto } from '../common/common.dto';
import { InsightService } from './insight.service';

@ApiTags('Insights')
@ApiBearerAuth()
@Controller('insights')
export class InsightController {
  constructor(private readonly insight: InsightService) {}

  /** Patterns of the last two months, and how consistent the weeks were. */
  @Get()
  async get(@CurrentUser() me: Session) {
    const [items, consistency] = await Promise.all([
      this.insight.insights(me.id),
      this.insight.consistency(me.id),
    ]);
    return { items, consistency };
  }

  /** Everything tracked next to its goal, a day at a time. */
  @Get('goals')
  async goals(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.insight.goalLines(me.id, from, to) };
  }
}
