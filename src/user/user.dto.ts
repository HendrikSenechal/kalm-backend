import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BLOCK_PLACES,
  type BlockPlace,
  CALENDAR_COLORS,
  type CalendarColor,
  COLOR_MODES,
  CONTACT_KINDS,
  type ContactKind,
  TONES,
  type ColorMode,
  type Tone,
} from '../common/enums';
import { IsDay, IsTime, OptionalText, Text } from '../common/validators';
import { AddCalendarDto } from '../planner/planner.dto';
import { type Settings } from '../drizzle/schema.types';

const Nullable = () => ValidateIf((_, value) => value !== null);

export class ProfileDto {
  id: number;
  email: string;
  name: string;
  colorMode: ColorMode;
  settings: Settings;
  /** Whether the assistant has an AI key */
  aiReady: boolean;
}

export class UpdateProfileDto {
  @IsOptional()
  @Text(100)
  name?: string;

  @IsOptional()
  @IsIn(COLOR_MODES)
  colorMode?: ColorMode;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(200)
  current: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  next: string;
}

export class TargetsDto {
  @Nullable() @IsInt() @Min(500) @Max(10000) kcal: number | null;
  @Nullable() @IsInt() @Min(0) @Max(1000) protein: number | null;
  @Nullable() @IsInt() @Min(0) @Max(2000) carbs: number | null;
  @Nullable() @IsInt() @Min(0) @Max(1000) fat: number | null;
  @Nullable() @IsInt() @Min(250) @Max(10000) waterMl: number | null;
  @Nullable() @IsInt() @Min(1) @Max(1440) sportMinutes: number | null;
}

export class RhythmDayDto {
  @Nullable() @IsTime() bed: string | null;
  @Nullable() @IsTime() wake: string | null;
}

export class AnchorDto {
  @Text(50) name: string;
  @IsTime() time: string;
}

export class RhythmDto {
  @IsObject()
  @ValidateNested()
  @Type(() => RhythmDayDto)
  workday: RhythmDayDto;

  @IsObject()
  @ValidateNested()
  @Type(() => RhythmDayDto)
  weekend: RhythmDayDto;

  @IsInt() @Min(0) @Max(180) windDown: number;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AnchorDto)
  anchors: AnchorDto[];
}

export class AmountDto {
  /** A week; 0: not suggested */
  @IsInt() @Min(0) @Max(14) times: number;
  @IsInt() @Min(5) @Max(720) minutes: number;
}

export class SportAmountDto extends AmountDto {
  @Text(50) name: string;
}

export class UnwindDto {
  @Text(50) name: string;
  @IsInt() @Min(5) @Max(720) minutes: number;
}

export class WeekDto {
  @IsArray()
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => SportAmountDto)
  sports: SportAmountDto[];

  @IsObject() @ValidateNested() @Type(() => AmountDto) work: AmountDto;
  @IsObject() @ValidateNested() @Type(() => AmountDto) todos: AmountDto;
  @IsObject() @ValidateNested() @Type(() => AmountDto) friends: AmountDto;
  @IsObject() @ValidateNested() @Type(() => AmountDto) free: AmountDto;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => UnwindDto)
  unwind: UnwindDto[];
}

export class PushesDto {
  @Nullable() @IsTime() morning: string | null;
  @Nullable() @IsTime() food: string | null;
  @Nullable() @IsTime() lettingGo: string | null;
  @Nullable() @IsTime() evening: string | null;
  @IsBoolean() checkup: boolean;
}

export class PauseDto {
  @IsDay() from: string;
  @Nullable() @IsDay() to: string | null;
}

export class EmergencyContactDto {
  @Text(100) name: string;

  @Matches(/^\+?[\d\s()./-]{3,30}$/, { message: 'must be a phone number' })
  phone: string;

  @IsOptional() @IsIn(CONTACT_KINDS) kind?: ContactKind | null;
}

export class AreaDto {
  @Text(36) id: string;
  @Text(50) name: string;
}

export class CalendarDto extends AddCalendarDto {
  @Text(36) id: string;
  @IsIn(CALENDAR_COLORS) declare color: CalendarColor;
}

export class CalendarBlockDto {
  @Text(100) match: string;
  @Text(100) title: string;
  @IsInt() @Min(5) @Max(480) minutes: number;
  @IsIn(BLOCK_PLACES) place: BlockPlace;
}

export class AboutMeDto {
  @Nullable() @IsDay() birthday: string | null;
  @OptionalText(50) gender: string | null = null;
  @Nullable() @IsInt() @Min(50) @Max(250) heightCm: number | null;
  @Nullable()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(20)
  @Max(400)
  weightKg: number | null;
  @OptionalText(200) street: string | null = null;
  @OptionalText(20) postcode: string | null = null;
  @OptionalText(100) town: string | null = null;
  @OptionalText(200) work: string | null = null;
  @OptionalText(500) food: string | null = null;
  @OptionalText(3000) description: string | null = null;
}

export class SettingsDto implements Settings {
  @IsObject()
  @ValidateNested()
  @Type(() => AboutMeDto)
  aboutMe: AboutMeDto;

  @IsObject()
  @ValidateNested()
  @Type(() => TargetsDto)
  targets: TargetsDto;

  @IsObject()
  @ValidateNested()
  @Type(() => RhythmDto)
  rhythm: RhythmDto;

  @IsObject()
  @ValidateNested()
  @Type(() => WeekDto)
  week: WeekDto;

  @IsObject()
  @ValidateNested()
  @Type(() => PushesDto)
  pushes: PushesDto;

  @IsIn(TONES) maxTone: Tone;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PauseDto)
  pauses: PauseDto[];

  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => EmergencyContactDto)
  emergencyContacts: EmergencyContactDto[];

  @IsArray()
  @ArrayMaxSize(12)
  @ArrayUnique(({ id }: AreaDto) => id)
  @ValidateNested({ each: true })
  @Type(() => AreaDto)
  areas: AreaDto[];

  @OptionalText(1000) goalText: string | null = null;
  @Nullable() @IsDay() garminKeyExpires: string | null = null;

  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique(({ id }: CalendarDto) => id)
  @ValidateNested({ each: true })
  @Type(() => CalendarDto)
  calendars: CalendarDto[];

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CalendarBlockDto)
  calendarBlocks: CalendarBlockDto[];
}
