import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { InstitutionsModule } from '../institutions/institutions.module.js';
import { MediaModule } from '../media/media.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { UsersModule } from '../users/users.module.js';
import { PhotosController } from './photos.controller.js';
import { PhotosService } from './photos.service.js';
import { ReportActionsController } from './report-actions.controller.js';
import { ReportCommunityService } from './report-community.service.js';
import { ReportHandlingService } from './report-handling.service.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import { ReportPolicy } from './report.policy.js';
import { ReportSweepService } from './report-sweep.service.js';
import { ReportWorkflow } from './report-workflow.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { UmugandaController } from './umuganda.controller.js';
import { UmugandaService } from './umuganda.service.js';

@Module({
  imports: [AuditModule, InstitutionsModule, MediaModule, ModerationModule, NotificationsModule, SettingsModule, SmsModule, UsersModule],
  controllers: [ReportsController, ReportActionsController, UmugandaController, PhotosController],
  providers: [ReportPolicy, ReportWorkflow, ReportsService, ReportLifecycleService, ReportHandlingService, ReportCommunityService, UmugandaService, PhotosService, ReportSweepService],
  exports: [ReportsService, ReportWorkflow],
})
export class ReportsModule {}
