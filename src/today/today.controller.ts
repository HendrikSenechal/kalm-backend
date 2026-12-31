import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { TodayService } from './today.service';

@ApiTags('Today')
@ApiBearerAuth()
@Controller('today')
export class TodayController {
  constructor(private readonly today: TodayService) {}

  @Get()
  get(@CurrentUser() me: Session) {
    return this.today.get(me.id);
  }
}
