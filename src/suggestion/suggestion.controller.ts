import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { IsDay } from '../common/validators';
import { SuggestionService } from './suggestion.service';

class WeekDto {
  /** A day of that week */
  @IsDay() day: string;
}

@ApiTags('Suggestions')
@ApiBearerAuth()
@Controller('suggestions')
export class SuggestionController {
  constructor(private readonly suggestions: SuggestionService) {}

  @Get()
  async forWeek(@CurrentUser() me: Session, @Query() { day }: WeekDto) {
    return { items: await this.suggestions.forWeek(me.id, day) };
  }
}
