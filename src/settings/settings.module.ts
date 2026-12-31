import { Body, Controller, Get, Module, Patch } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditModule } from '../audit/audit.module.js';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ReportFormSettingsDto, SettingsDto, UpdateSettingsDto } from './settings.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @Can.Anyone()
  @ApiOperation({ summary: 'The platform settings: what a report needs, and the response targets' })
  @ApiOkResponse({ type: SettingsDto })
  get() {
    return this.settings.get();
  }

  @Get('report-form')
  @Public()
  @ApiOperation({ summary: 'What the report form needs: anonymous reports, photos, closed categories', description: 'Open to everyone, for reporting before having an account.' })
  @ApiOkResponse({ type: ReportFormSettingsDto })
  async reportForm(): Promise<ReportFormSettingsDto> {
    const { allowAnonymous, requirePhoto, disabledCategories } = await this.settings.get();
    return { allowAnonymous, requirePhoto, disabledCategories };
  }

  @Patch()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Changes settings; each change goes to the audit log' })
  @ApiOkResponse({ type: SettingsDto })
  update(@CurrentUser() user: AuthUser, @Body() body: UpdateSettingsDto) {
    return this.settings.update(user, body);
  }
}

@Module({ imports: [AuditModule], controllers: [SettingsController], providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
