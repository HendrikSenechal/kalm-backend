import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { StatusService } from './status.service';

@ApiTags('Status')
@ApiBearerAuth()
@Controller('status')
export class StatusController {
  constructor(private readonly status: StatusService) {}

  /** The database and every AI model; `refresh=true` checks again. */
  @Get()
  get(@Query('refresh') refresh?: string) {
    return this.status.get(refresh === 'true');
  }
}
