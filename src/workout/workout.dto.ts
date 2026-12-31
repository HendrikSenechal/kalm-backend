import { IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { INTENSITIES, type Intensity } from '../common/enums';
import { IsDay, IsTime, OptionalText, Scale, Text } from '../common/validators';

export class SaveWorkoutDto {
  /** running, cycling, walking, football or a name of your own */
  @Text(50) type: string;
  @IsDay() day: string;
  @IsTime() time: string;
  @IsInt() @Min(1) @Max(1440) minutes: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(2000)
  distanceKm?: number | null;

  @IsOptional() @IsIn(INTENSITIES) intensity?: Intensity | null;
  @Scale() feelingBefore?: number | null;
  @Scale() feelingAfter?: number | null;
  @IsOptional() @IsIn(['training', 'match']) footballKind?: string | null;
  @OptionalText(5000) notes?: string | null;
}
