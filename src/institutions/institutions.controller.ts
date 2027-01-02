import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { CreatedUserDto, UserDto } from '../users/users.dto.js';
import {
  InstitutionDetailsDto,
  InstitutionDto,
  InstitutionFiguresDto,
  InstitutionInputDto,
  NewStaffDto,
  SavedInstitutionDto,
  StaffMemberDto,
  StaffPatchDto,
} from './institutions.dto.js';
import { InstitutionsService } from './institutions.service.js';

@ApiTags('Institutions')
@Controller('institutions')
export class InstitutionsController {
  constructor(private readonly institutions: InstitutionsService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Every institution, with the report types it is in charge of' })
  @ApiOkResponse({ type: InstitutionDto, isArray: true })
  list(): Promise<InstitutionDto[]> {
    return this.institutions.list();
  }

  @Get('figures')
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'Every institution’s work in numbers', description: 'Open reports of its types, how many were handed to it, resolved in the last 30 days, its team and its leader.' })
  @ApiOkResponse({ type: InstitutionFiguresDto })
  figures(): Promise<InstitutionFiguresDto> {
    return this.institutions.figures();
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'One institution' })
  @ApiOkResponse({ type: InstitutionDto })
  @ApiNotFoundResponse()
  get(@Param('id') id: string): Promise<InstitutionDto> {
    return this.institutions.get(id);
  }

  @Get(':id/staff')
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'The people who work for an institution', description: 'For its own staff, leaders and administrators.' })
  @ApiOkResponse({ type: StaffMemberDto, isArray: true })
  @ApiForbiddenResponse()
  staff(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<StaffMemberDto[]> {
    return this.institutions.staff(actor, id);
  }

  @Post(':id/staff')
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'Add someone to the team', description: 'Its leader or an administrator. The account gets a one-time password, returned once. Only an administrator sets a job title.' })
  @ApiCreatedResponse({ type: CreatedUserDto })
  @ApiConflictResponse({ description: 'Another account uses the email' })
  @ApiForbiddenResponse()
  addStaff(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() input: NewStaffDto): Promise<CreatedUserDto> {
    return this.institutions.addStaff(actor, id, input);
  }

  @Patch(':id/staff/:userId')
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'Correct a team member’s name or phone, or suspend them', description: 'Its leader or an administrator. Only an administrator sets a job title.' })
  @ApiOkResponse({ type: UserDto })
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  editStaff(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Param('userId') userId: string, @Body() patch: StaffPatchDto): Promise<UserDto> {
    return this.institutions.editStaff(actor, id, userId, patch);
  }

  @Delete(':id/staff/:userId')
  @HttpCode(204)
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'Take someone off the team', description: 'Its leader or an administrator. The account stays, as a resident’s; the leader is changed by an administrator instead.' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  removeStaff(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Param('userId') userId: string): Promise<void> {
    return this.institutions.removeStaff(actor, id, userId);
  }

  @Post()
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({
    summary: 'Add an institution',
    description: 'A report type another institution is in charge of moves to this one, and both teams are told. The leader is an existing institution account or a new one.',
  })
  @ApiCreatedResponse({ type: SavedInstitutionDto })
  @ApiConflictResponse({ description: 'The new leader’s email is taken' })
  create(@CurrentUser() actor: AuthUser, @Body() input: InstitutionInputDto): Promise<SavedInstitutionDto> {
    return this.institutions.create(actor, input);
  }

  @Put(':id')
  @ApiBearerAuth()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Change an institution’s details, report types and leader' })
  @ApiOkResponse({ type: SavedInstitutionDto })
  @ApiNotFoundResponse()
  edit(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() input: InstitutionInputDto): Promise<SavedInstitutionDto> {
    return this.institutions.edit(actor, id, input);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Can.Anyone()
  @ApiOperation({ summary: 'Update an institution’s contact details and description', description: 'For its own staff and administrators.' })
  @ApiOkResponse({ type: InstitutionDto })
  @ApiForbiddenResponse()
  updateDetails(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() patch: InstitutionDetailsDto): Promise<InstitutionDto> {
    return this.institutions.updateDetails(actor, id, patch);
  }
}
