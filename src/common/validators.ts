import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DAY_PATTERN, TIME_PATTERN } from './dates';

const trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Text that has to be there. */
export const Text = (max: number) =>
  applyDecorators(trim(), IsString(), IsNotEmpty(), MaxLength(max));

/** Text that may be left out or empty. */
export const OptionalText = (max: number) =>
  applyDecorators(trim(), IsOptional(), IsString(), MaxLength(max));

export const IsDay = () =>
  Matches(DAY_PATTERN, { message: 'must be a day (YYYY-MM-DD)' });

export const IsTime = () =>
  Matches(TIME_PATTERN, { message: 'must be a time (HH:MM)' });

/** How something feels, 1 to 5; may be left out. */
export const Scale = () =>
  applyDecorators(IsOptional(), IsInt(), Min(1), Max(5));
