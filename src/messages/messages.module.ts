import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { InstitutionsModule } from '../institutions/institutions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { UsersModule } from '../users/users.module.js';
import { ContactController } from './contact.controller.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

@Module({
  imports: [AuditModule, InstitutionsModule, NotificationsModule, ReportsModule, UsersModule],
  controllers: [MessagesController, ContactController],
  providers: [MessagesService],
  exports: [MessagesService],
})
export class MessagesModule {}
