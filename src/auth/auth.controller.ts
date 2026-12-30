import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuditEntryDto, AuditQueryDto } from '../audit/audit.dto.js';
import { AuditService } from '../audit/audit.service.js';
import { ChangePasswordDto, UpdatePreferencesDto, UpdateProfileDto, UserDto } from '../users/users.dto.js';
import { ForgotPasswordDto, ForgotPasswordResultDto, RefreshDto, ResetPasswordDto, SessionDto, SignInDto, SignUpDto, TokensDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth.types.js';
import { ProfileService } from './profile.service.js';
import { NoSystemLog } from '../audit/request-context.js';

/** Ten tries a minute per address for anything that checks a password or a token. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('sign-up')
  @Public()
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Creates a resident account and signs in' })
  @ApiCreatedResponse({ type: SessionDto })
  @ApiConflictResponse({ description: 'An account already uses the email' })
  signUp(@Body() body: SignUpDto) {
    return this.auth.signUp(body);
  }

  @Post('sign-in')
  @ApiOperation({ summary: 'Signs in with email and password; returns an access token and a refresh token' })
  @Public()
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOkResponse({ type: SessionDto })
  @ApiUnauthorizedResponse({ description: 'Wrong email or password' })
  @ApiForbiddenResponse({ description: 'The account is suspended' })
  signIn(@Body() body: SignInDto) {
    return this.auth.signIn(body);
  }

  @NoSystemLog()
  @Post('refresh')
  @Public()
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Exchanges a refresh token for a new pair. A reused token signs that device out.' })
  @ApiOkResponse({ type: TokensDto })
  @ApiUnauthorizedResponse()
  refresh(@Body() body: RefreshDto) {
    return this.auth.refresh(body.refreshToken);
  }

  @Post('sign-out')
  @ApiOperation({ summary: 'Signs this device out by revoking its refresh token' })
  @ApiBearerAuth()
  @Can.Anyone()
  @HttpCode(204)
  @ApiNoContentResponse()
  signOut(@CurrentUser() user: AuthUser, @Body() body: RefreshDto) {
    return this.auth.signOut(user, body.refreshToken);
  }

  @Post('forgot-password')
  @Public()
  @HttpCode(202)
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Starts a password reset; the answer does not say whether the email is registered' })
  @ApiOkResponse({ type: ForgotPasswordResultDto })
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.auth.forgotPassword(body.email);
  }

  @Post('reset-password')
  @ApiOperation({ summary: 'Sets a new password with the token from the reset email' })
  @Public()
  @HttpCode(204)
  @Throttle(STRICT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'The token expired or was used' })
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.auth.resetPassword(body.token, body.password);
  }
}

@ApiTags('My account')
@ApiBearerAuth()
@Can.Anyone()
@Controller('me')
export class MeController {
  constructor(
    private readonly profile: ProfileService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My account' })
  @ApiOkResponse({ type: UserDto })
  me(@CurrentUser() user: AuthUser) {
    return this.profile.me(user);
  }

  @Get('history')
  @ApiOperation({ summary: 'My recent sign-ins', description: 'The last sign-ins, sign-outs and password changes on my account, newest first.' })
  @ApiOkResponse({ type: [AuditEntryDto] })
  async history(@CurrentUser() user: AuthUser): Promise<AuditEntryDto[]> {
    const page = await this.audit.list(Object.assign(new AuditQueryDto(), { area: 'auth' as const, actorId: user.id, pageSize: 6 }));
    return page.items;
  }

  @Patch()
  @ApiOperation({ summary: 'Changes my name, phone, place or bio' })
  @ApiOkResponse({ type: UserDto })
  update(@CurrentUser() user: AuthUser, @Body() body: UpdateProfileDto) {
    return this.profile.update(user, body);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Which notifications I get' })
  @ApiOkResponse({ type: UserDto })
  preferences(@CurrentUser() user: AuthUser, @Body() body: UpdatePreferencesDto) {
    return this.profile.preferences(user, body);
  }

  @Post('password')
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Changes my password, signs out my other devices and returns new tokens' })
  @ApiOkResponse({ type: TokensDto })
  @ApiBadRequestResponse({ description: 'The current password is wrong' })
  changePassword(@CurrentUser() user: AuthUser, @Body() body: ChangePasswordDto) {
    return this.auth.changePassword(user, body.currentPassword, body.newPassword);
  }
}
