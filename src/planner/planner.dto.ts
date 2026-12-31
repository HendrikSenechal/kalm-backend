import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CALENDAR_COLORS,
  type CalendarColor,
  PLANNER_TOPICS,
  type PlannerTopic,
} from '../common/enums';
import { IsDay, IsTime, OptionalText, Text } from '../common/validators';

export class SavePlannerItemDto {
  @Text(200) title: string;
  @IsDay() day: string;
  /** Left out: a task for some time that day */
  @IsOptional() @IsTime() startTime?: string | null;
  @IsOptional() @IsTime() endTime?: string | null;
  @OptionalText(5000) notes?: string | null;
  @IsOptional() @IsBoolean() done?: boolean;
  /** For its colour; left out: worked out from the title */
  @IsOptional() @IsIn(PLANNER_TOPICS) topic?: PlannerTopic | null;
  /** Who it's with; null: the friends named in the title; left out: as it was */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  friendIds?: number[] | null;
}

/** A meal or other fixed moment of the settings, on one day; null: as usual */
export class AnchorTimeDto {
  @Text(50) name: string;
  @IsDay() day: string;
  @IsOptional() @IsTime() startTime?: string | null;
}

/** A calendar to show and plan around, by its iCal link. */
export class AddCalendarDto {
  @Text(50) name: string;

  // Calendar apps also write https as webcal
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.trim().replace(/^webcals?:/i, 'https:')
      : value,
  )
  @Matches(/^https:\/\/[^\s/]+\.[^\s/]+\/\S+$/i, {
    message: 'must be a link that starts with https:// or webcal://',
  })
  @MaxLength(1000)
  url: string;

  @IsOptional() @IsIn(CALENDAR_COLORS) color?: CalendarColor;
}

export class CalendarColorDto {
  @IsIn(CALENDAR_COLORS) color: CalendarColor;
}

/** An appointment from one of the calendars, on one of its days. */
export class CalendarEventDto {
  /** The name you gave the calendar */
  calendar: string;
  color: CalendarColor;
  title: string;
  day: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
}
