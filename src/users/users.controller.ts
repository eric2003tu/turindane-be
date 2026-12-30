import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse } from '../common/pagination.js';
import { CreatedUserDto, CreateUserDto, OptionalReasonDto, ReasonDto, UpdateUserDto, UserDto, UserFiguresDto, UserListItemDto, UsersQueryDto, UserStatusCountsDto } from './users.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Can(RolePolicy, 'admin')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Accounts, by name, with filters' })
  @ApiPageResponse(UserListItemDto)
  list(@Query() query: UsersQueryDto) {
    return this.users.list(query);
  }

  @Get('figures')
  @ApiOperation({ summary: 'Headline figures: accounts, newcomers, residents, suspensions, warnings' })
  @ApiOkResponse({ type: UserFiguresDto })
  figures() {
    return this.users.figures();
  }

  @Get('status-counts')
  @ApiOperation({ summary: 'Accounts matching the list filters, by standing' })
  @ApiOkResponse({ type: UserStatusCountsDto })
  statusCounts(@Query() query: UsersQueryDto) {
    return this.users.statusCounts(query);
  }

  @Post()
  @ApiOperation({ summary: 'Adds an account with any role' })
  @ApiCreatedResponse({ type: CreatedUserDto })
  @ApiConflictResponse({ description: 'Another account uses the email' })
  create(@CurrentUser() user: AuthUser, @Body() body: CreateUserDto) {
    return this.users.create(user, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One account' })
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse()
  get(@Param('id') id: string) {
    return this.users.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Changes details, role, leader level or institution' })
  @ApiOkResponse({ type: UserDto })
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: UpdateUserDto) {
    return this.users.update(user, id, body);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspends an account and signs it out everywhere' })
  @ApiOkResponse({ type: UserDto })
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: OptionalReasonDto) {
    return this.users.setStatus(user, id, 'suspended', body.reason);
  }

  @Post(':id/reinstate')
  @ApiOperation({ summary: 'Lifts a suspension' })
  @HttpCode(200)
  @ApiOkResponse({ type: UserDto })
  reinstate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: OptionalReasonDto) {
    return this.users.setStatus(user, id, 'active', body.reason);
  }

  @Post(':id/warn')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sends the person a warning' })
  @ApiNoContentResponse()
  warn(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: ReasonDto) {
    return this.users.warn(user, id, body.reason);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Removes an account; what they wrote stays, as by a former member' })
  @ApiNoContentResponse()
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.remove(user, id);
  }
}
