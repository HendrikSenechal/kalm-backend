import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  GUIDE_SOURCES,
  GUIDE_TYPES,
  type GuideSource,
  type GuideType,
} from '../common/enums';
import { OptionalText, Text } from '../common/validators';

export class GuideStepDto {
  @Text(500) text: string;
  @IsOptional() @IsInt() @Min(5) @Max(3600) seconds: number | null = null;
}

export class SaveGuideEntryDto {
  @IsIn(GUIDE_TYPES) type: GuideType;
  @Text(150) title: string;
  @OptionalText(10000) body?: string | null;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => GuideStepDto)
  steps: GuideStepDto[];

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags: string[];

  @IsIn(GUIDE_SOURCES) source: GuideSource;

  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  @MaxLength(500)
  sourceUrl?: string | null;
}

export class UseGuideEntryDto {
  @IsInt() @Min(1) @Max(5) helped: number;
  @OptionalText(50) feeling?: string | null;
}
