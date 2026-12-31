import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  FREQUENCIES,
  TIMES_OF_DAY,
  type Frequency,
  type TimeOfDay,
} from '../common/enums';
import { IsDay, IsTime, OptionalText, Text } from '../common/validators';

export class SaveHabitDto {
  @Text(100) name: string;
  @Text(30) icon: string;
  @IsIn(TIMES_OF_DAY) timeOfDay: TimeOfDay;
  @IsIn(FREQUENCIES) frequency: Frequency;

  /** For 'weekdays': 1 (Monday) to 7 (Sunday) */
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  weekdays: number[];

  /** 'weekly': times a week; 'interval': every so many days */
  @IsInt() @Min(1) @Max(60) every: number;

  @IsInt() @Min(1) @Max(100) target: number;
  @OptionalText(20) unit?: string | null;
  @IsOptional() @IsTime() reminderTime?: string | null;
  /** Done by itself by a workout of this type */
  @OptionalText(50) sport?: string | null;
  /** Done by itself by finishing this routine */
  @IsOptional() @IsInt() routineId?: number | null;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class LogHabitDto {
  @IsDay() day: string;
  @IsInt() @Min(0) @Max(1000) count: number;
}

export class HabitDto {
  id: number;
  name: string;
  icon: string;
  timeOfDay: TimeOfDay;
  frequency: Frequency;
  weekdays: number[];
  every: number;
  startDay: string;
  target: number;
  unit: string | null;
  reminderTime: string | null;
  sport: string | null;
  routineId: number | null;
  archived: boolean;
  /** This week as "4 of 7" */
  week: { done: number; goal: number; soFar: number };
}

export class HabitDayDto {
  day: string;
  count: number;
  done: boolean;
  due: boolean;
  paused: boolean;
}
