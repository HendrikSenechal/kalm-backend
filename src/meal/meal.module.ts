import { Module } from '@nestjs/common';
import { MealController } from './meal.controller';
import { MealService } from './meal.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { AiModule } from '../assistant/ai.module';

@Module({
  imports: [DrizzleModule, AiModule],
  controllers: [MealController],
  providers: [MealService],
  exports: [MealService],
})
export class MealModule {}
