import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CHECKIN_MOMENTS, type CheckinMoment } from '../common/enums';
import { IsDay, IsTime, OptionalText, Scale, Text } from '../common/validators';

export class SaveCheckinDto {
  @IsDay() day: string;
  @IsTime() time: string;
  @IsIn(CHECKIN_MOMENTS) moment: CheckinMoment;
  @IsInt() @Min(1) @Max(5) mood: number;
  /** Left out by the one-tap check-in */
  @Scale() energy?: number | null;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags: string[];

  @OptionalText(5000) note?: string | null;
}

export class SaveSleepDto {
  @IsOptional() @IsTime() bedtime?: string | null;
  @IsOptional() @IsTime() wakeTime?: string | null;
  /** Garmin's sleep score */
  @IsOptional() @IsInt() @Min(0) @Max(100) score?: number | null;
  @Scale() rested?: number | null;
}

export class PriorityDto {
  @Text(200) text: string;
  @IsBoolean() done: boolean;
}

export class SaveDayPlanDto {
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => PriorityDto)
  priorities: PriorityDto[];

  /** The evening's journal entry; left out, it stays as it is */
  @OptionalText(5000) review?: string | null;
}
