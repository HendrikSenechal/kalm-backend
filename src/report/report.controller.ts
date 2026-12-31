import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { WriteReportDto } from './report.dto';
import { ReportService } from './report.service';

@ApiTags('Weekly report')
@ApiBearerAuth()
@Controller('reports')
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  /** The weekly reports, newest first. */
  @Get()
  async getAll(@CurrentUser() me: Session) {
    return { items: await this.reports.getAll(me.id) };
  }

  /** Writes one now, in place of the one there was of that week. */
  @Post()
  @HttpCode(200)
  write(@CurrentUser() me: Session, @Body() { week }: WriteReportDto) {
    return this.reports.writeNow(me.id, week);
  }
}
