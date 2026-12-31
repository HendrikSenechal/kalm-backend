import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MEAL_CONTEXTS,
  MEAL_KINDS,
  type MealContext,
  type MealKind,
} from '../common/enums';
import { IsDay, IsTime, OptionalText, Scale, Text } from '../common/validators';

export class SaveFavouriteDto {
  @IsIn(MEAL_KINDS) kind: MealKind;
  @Text(500) description: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000) kcal?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1000) protein?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2000) carbs?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1000) fat?: number | null;
}

export class SaveMealDto extends SaveFavouriteDto {
  @IsDay() day: string;
  @IsTime() time: string;
  @Scale() hungerBefore?: number | null;
  @Scale() fullnessAfter?: number | null;
  @Scale() energyAfter?: number | null;
  @Scale() moodAfter?: number | null;
  @IsOptional() @IsIn(MEAL_CONTEXTS) context?: MealContext | null;
  @IsOptional() @IsBoolean() rushed?: boolean;
}

export class EstimateMealDto {
  @OptionalText(1000) text?: string;
}

export class WaterDto {
  @IsInt() @Min(0) @Max(20000) ml: number;
}
