import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse } from '../common/pagination.js';
import { AuditEntryDto, AuditFiguresDto, AuditQueryDto } from './audit.dto.js';
import { AuditService } from './audit.service.js';

@ApiTags('Audit log')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get('figures')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'The audit log in numbers: today, the last 7 days, sign-ins, sensitive changes' })
  @ApiOkResponse({ type: AuditFiguresDto })
  figures() {
    return this.audit.figures();
  }

  @Get()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Every change made on the platform, newest first' })
  @ApiPageResponse(AuditEntryDto)
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
