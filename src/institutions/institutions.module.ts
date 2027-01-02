import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { MediaModule } from '../media/media.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { InstitutionPolicy } from './institution.policy.js';
import { InstitutionsController } from './institutions.controller.js';
import { InstitutionsRepository } from './institutions.repository.js';
import { InstitutionsService } from './institutions.service.js';

@Module({
  imports: [AuditModule, MediaModule, NotificationsModule, UsersModule],
  controllers: [InstitutionsController],
  providers: [InstitutionsService, InstitutionsRepository, InstitutionPolicy],
  exports: [InstitutionsRepository, InstitutionsService],
})
export class InstitutionsModule {}
