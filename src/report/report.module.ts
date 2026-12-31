import { Module } from '@nestjs/common';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { AiModule } from '../assistant/ai.module';
import { AssistantModule } from '../assistant/assistant.module';
import { InsightModule } from '../insight/insight.module';
import { NotificationModule } from '../notification/notification.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    DrizzleModule,
    AiModule,
    AssistantModule,
    InsightModule,
    NotificationModule,
    UserModule,
  ],
  controllers: [ReportController],
  providers: [ReportService],
})
export class ReportModule {}
