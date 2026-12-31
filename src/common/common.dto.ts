import { IsDay } from './validators';

/** Days from `from` up to and including `to`. */
export class RangeDto {
  @IsDay() from: string;
  @IsDay() to: string;
}

export class CreatedDto {
  id: number;
}
