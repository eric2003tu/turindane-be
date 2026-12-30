import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { MessagesModule } from '../messages/messages.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { BadgesController } from './badges.controller.js';
import { BadgesService } from './badges.service.js';

/** The counts beside the menu items, and the figures on the profile page, each in one request. */
@Module({
  imports: [AlertsModule, MessagesModule, NotificationsModule, ReportsModule],
  controllers: [BadgesController],
  providers: [BadgesService],
})
export class BadgesModule {}
