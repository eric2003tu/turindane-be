import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DemoController } from './demo.controller.js';
import { DemoService } from './demo.service.js';

/** Reloading the sample data from the API, for a public demo. */
@Module({
  imports: [AuditModule],
  controllers: [DemoController],
  providers: [DemoService],
})
export class DemoModule {}
