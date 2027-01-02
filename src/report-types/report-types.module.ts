import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { InstitutionsModule } from '../institutions/institutions.module.js';
import { ReportTypesController } from './report-types.controller.js';
import { ReportTypesService } from './report-types.service.js';

@Module({ imports: [AuditModule, InstitutionsModule], controllers: [ReportTypesController], providers: [ReportTypesService] })
export class ReportTypesModule {}
