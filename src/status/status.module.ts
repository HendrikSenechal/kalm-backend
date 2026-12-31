import { Module } from '@nestjs/common';
import { AiModule } from '../assistant/ai.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';

@Module({
  imports: [DrizzleModule, AiModule],
  controllers: [StatusController],
  providers: [StatusService],
})
export class StatusModule {}
