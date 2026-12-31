import { Module } from '@nestjs/common';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { AiModule } from '../ai/ai.module';
import { InsightModule } from '../insight/insight.module';
import { NotificationModule } from '../notification/notification.module';
import { PlanningModule } from '../planning/planning.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    DrizzleModule,
    AiModule,
    InsightModule,
    NotificationModule,
    PlanningModule,
    UserModule,
  ],
  controllers: [ReportController],
  providers: [ReportService],
  exports: [ReportService],
})
export class ReportModule {}
