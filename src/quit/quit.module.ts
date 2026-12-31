import { Module } from '@nestjs/common';
import { QuitController } from './quit.controller';
import { QuitService } from './quit.service';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [QuitController],
  providers: [QuitService],
  exports: [QuitService],
})
export class QuitModule {}
