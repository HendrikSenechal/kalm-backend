import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { HANGOUT_KINDS, type HangoutKind } from '../common/enums';
import { IsDay, OptionalText, Scale, Text } from '../common/validators';

export class SaveFriendDto {
  @Text(100) name: string;
  @OptionalText(50) group?: string | null;
  /** Only suggested as that whole group; left out: as it was */
  @IsOptional() @IsBoolean() withGroup?: boolean;
  /** How often you'd like to see them, in days */
  @IsOptional() @IsInt() @Min(1) @Max(730) everyDays?: number | null;
  @IsOptional() @IsDay() birthday?: string | null;
  /** Last seen, by hand; left out: as it was */
  @IsOptional() @IsDay() seenOn?: string | null;
  @OptionalText(5000) notes?: string | null;
  /** Kept, but nothing asks about them; left out: as it was */
  @IsOptional() @IsBoolean() inactive?: boolean;
}

export class SeenDto {
  @IsDay() day: string;
}

export class SaveHangoutDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsInt({ each: true })
  friendIds: number[];

  @IsDay() day: string;
  @IsIn(HANGOUT_KINDS) kind: HangoutKind;
  @OptionalText(200) activity?: string | null;
  @Scale() feeling?: number | null;
  @OptionalText(5000) note?: string | null;
}
