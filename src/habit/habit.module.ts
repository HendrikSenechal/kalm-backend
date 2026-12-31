import { Module } from '@nestjs/common';
import { HabitController } from './habit.controller';
import { HabitService } from './habit.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [DrizzleModule, UserModule],
  controllers: [HabitController],
  providers: [HabitService],
  exports: [HabitService],
})
export class HabitModule {}
