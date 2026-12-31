import { IsIn, IsOptional } from 'class-validator';
import { CHECKIN_MOMENTS, type CheckinMoment } from '../common/enums';
import { IsDay, IsTime, Text } from '../common/validators';

export class SaveJournalDto {
  @IsDay() day: string;
  @IsOptional() @IsTime() time?: string | null;
  /** Morning and evening: the one of that routine */
  @IsIn(CHECKIN_MOMENTS) moment: CheckinMoment;
  @Text(5000) text: string;
}
