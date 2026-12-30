import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { InstitutionsModule } from '../institutions/institutions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { UsersModule } from '../users/users.module.js';
import { AnalyticsController, DigestController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';

/** Dashboard figures, the landing page's numbers and the weekly digest. */
@Module({
  imports: [AuditModule, InstitutionsModule, NotificationsModule, ReportsModule, SettingsModule, UsersModule],
  controllers: [AnalyticsController, DigestController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
