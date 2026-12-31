import { IsBoolean, IsIn, IsInt, IsOptional } from 'class-validator';
import { GOAL_TERMS, type GoalTerm } from '../common/enums';
import { IsDay, IsTime, OptionalText, Text } from '../common/validators';

export class SaveGoalDto {
  @Text(200) title: string;
  @IsIn(GOAL_TERMS) term: GoalTerm;
  /** The goal it works towards: one that takes longer */
  @IsOptional() @IsInt() goalId?: number | null;
  /** The part of life it belongs to (Settings.areas) */
  @OptionalText(36) areaId?: string | null;
  @OptionalText(2000) why?: string | null;
  @IsOptional() @IsDay() day?: string | null;
  @IsOptional() @IsBoolean() done?: boolean;
}

export class SaveTodoDto {
  @Text(200) title: string;
  /** The goal it's a step towards */
  @IsOptional() @IsInt() goalId?: number | null;
  /** That of its goal when it has one; left out: by its day */
  @IsOptional() @IsIn(GOAL_TERMS) term?: GoalTerm | null;
  /** Left out: that of its goal */
  @OptionalText(36) areaId?: string | null;
  @OptionalText(5000) notes?: string | null;
  /** To be done by */
  @IsOptional() @IsDay() day?: string | null;
  /** When to be reminded on that day */
  @IsOptional() @IsTime() time?: string | null;
  @IsOptional() @IsBoolean() done?: boolean;
}
