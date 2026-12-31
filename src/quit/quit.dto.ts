import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { QUIT_LOG_KINDS, type QuitLogKind } from '../common/enums';
import { IsDay, IsTime, OptionalText, Scale, Text } from '../common/validators';

export class SaveQuitDto {
  @Text(100) name: string;
  @IsDay() startDay: string;
  /** Why you want to stop */
  @OptionalText(1000) reason?: string | null;
  /** What you'll do instead when it comes up */
  @OptionalText(1000) plan?: string | null;
  @IsOptional() @IsBoolean() onToday?: boolean;
  @IsOptional() @IsBoolean() archived?: boolean;
}

export class SaveQuitLogDto {
  @IsIn(QUIT_LOG_KINDS) kind: QuitLogKind;
  @IsDay() day: string;
  @IsTime() time: string;
  /** How strong the urge was */
  @Scale() strength?: number | null;
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? [
          ...new Set(
            value.map((item: unknown) =>
              typeof item === 'string' ? item.trim().toLowerCase() : item,
            ),
          ),
        ].filter((item) => item !== '')
      : value,
  )
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  triggers: string[];
  @OptionalText(5000) note?: string | null;
}
