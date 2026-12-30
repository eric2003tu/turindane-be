import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller.js';
import { AuditService } from './audit.service.js';
import { RequestLogService } from './request-log.service.js';

@Module({ controllers: [AuditController], providers: [AuditService, RequestLogService], exports: [AuditService, RequestLogService] })
export class AuditModule {}
