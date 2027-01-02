import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { SkipThrottle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { NewReportTypeDto, ReportTypeDto, ReportTypeInputDto, ReportTypeInstitutionDto } from './report-types.dto.js';
import { ReportTypesService } from './report-types.service.js';

@ApiTags('Report types')
@Controller('report-types')
export class ReportTypesController {
  constructor(private readonly types: ReportTypesService) {}

  @Get()
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Every report type, the app’s own first, with the institution in charge of each' })
  @ApiOkResponse({ type: ReportTypeDto, isArray: true })
  list(): Promise<ReportTypeDto[]> {
    return this.types.list();
  }

  @Post()
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Add a report type', description: 'Its words in English, French and Kinyarwanda, and optionally the institution in charge of it.' })
  @ApiCreatedResponse({ type: ReportTypeDto })
  @ApiConflictResponse({ description: 'A type already uses this id' })
  create(@CurrentUser() actor: AuthUser, @Body() input: NewReportTypeDto): Promise<ReportTypeDto> {
    return this.types.create(actor, input);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Edit a type an administrator added', description: 'Its id never changes. The app’s own types keep their words.' })
  @ApiOkResponse({ type: ReportTypeDto })
  @ApiBadRequestResponse({ description: 'One of the app’s own types' })
  @ApiNotFoundResponse()
  update(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() input: ReportTypeInputDto): Promise<ReportTypeDto> {
    return this.types.update(actor, id, input);
  }

  @Put(':id/institution')
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Choose who handles a type', description: 'An institution, or local leaders (null). Works for the app’s own types too.' })
  @ApiOkResponse({ type: ReportTypeDto })
  @ApiNotFoundResponse()
  setInstitution(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() input: ReportTypeInstitutionDto): Promise<ReportTypeDto> {
    return this.types.setInstitution(actor, id, input.institutionId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Remove a type an administrator added', description: 'Only while no report uses it; otherwise turn it off in the settings.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'Reports use this type' })
  @ApiNotFoundResponse()
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<void> {
    return this.types.remove(actor, id);
  }
}
