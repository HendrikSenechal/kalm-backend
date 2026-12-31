import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TIMES_OF_DAY, type TimeOfDay } from '../common/enums';
import { IsDay, IsTime, Text } from '../common/validators';

export class RoutineStepDto {
  /** Made by the webapp; stays the same when the step moves or is renamed */
  @Text(40) id: string;
  @Text(100) name: string;
  @IsOptional() @IsInt() @Min(1) @Max(180) minutes: number | null = null;
}

export class SaveRoutineDto {
  @Text(100) name: string;
  @IsIn(TIMES_OF_DAY) timeOfDay: TimeOfDay;
  @IsOptional() @IsTime() startTime?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => RoutineStepDto)
  steps: RoutineStepDto[];
}

export class LogRoutineDto {
  @IsDay() day: string;

  /** The ids of the steps done */
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  done: string[];
}

/** For one day; null: the usual time again */
export class RoutineTimeDto {
  @IsDay() day: string;
  @IsOptional() @IsTime() startTime?: string | null;
}

export class RoutineDayDto {
  routineId: number;
  day: string;
  startTime: string;
  /** You asked for this time: planning the day again keeps it */
  chosen: boolean;
}

export class RoutineDto {
  id: number;
  name: string;
  timeOfDay: TimeOfDay;
  startTime: string | null;
  steps: RoutineStepDto[];
}
