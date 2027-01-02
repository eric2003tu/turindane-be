import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { UsersModule } from '../users/users.module.js';
import { AlertPolicy } from './alert.policy.js';
import { AlertsController } from './alerts.controller.js';
import { AlertsService } from './alerts.service.js';

@Module({
  imports: [AuditModule, MediaModule, NotificationsModule, SettingsModule, SmsModule, UsersModule],
  controllers: [AlertsController],
  providers: [AlertsService, AlertPolicy],
  exports: [AlertsService],
})
export class AlertsModule {}
