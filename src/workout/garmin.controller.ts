import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { GarminService } from './garmin.service';

@ApiTags('Garmin')
@ApiBearerAuth()
@Controller('garmin')
export class GarminController {
  constructor(private readonly garmin: GarminService) {}

  @Get()
  status() {
    return this.garmin.status();
  }

  @Post('sync')
  @HttpCode(200)
  async sync(@CurrentUser() me: Session) {
    return { count: await this.garmin.sync(me.id) };
  }
}
