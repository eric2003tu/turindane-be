import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OfficesController } from './offices.controller.js';
import { OfficesService } from './offices.service.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [AuditModule, ModerationModule, NotificationsModule],
  controllers: [UsersController, OfficesController],
  providers: [UsersRepository, UsersService, OfficesService],
  exports: [UsersRepository, UsersService, OfficesService],
})
export class UsersModule {}
