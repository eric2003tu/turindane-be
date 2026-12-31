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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuditEntryDto, AuditQueryDto } from '../audit/audit.dto.js';
import { AuditService } from '../audit/audit.service.js';
import { ChangePasswordDto, UpdatePreferencesDto, UpdateProfileDto, UserDto } from '../users/users.dto.js';
import {
  ForgotPasswordDto,
  ForgotPasswordResultDto,
  GoogleSignInDto,
  GoogleSignUpDto,
  RefreshDto,
  ResetPasswordDto,
  ResetTokenDto,
  ResetTokenStatusDto,
  SessionDto,
  SignInDto,
  SignUpDto,
  TokensDto,
} from './auth.dto.js';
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

  @Post('google')
  @Public()
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({
    summary: 'Signs in with Google',
    description: 'Takes the ID token Google Identity Services gives the page. A 404 means no account uses its email yet: join at POST /auth/google/sign-up.',
  })
  @ApiOkResponse({ type: SessionDto })
  @ApiUnauthorizedResponse({ description: 'Google did not sign the token for this app, it expired, or its email is not verified' })
  @ApiForbiddenResponse({ description: 'The account is suspended' })
  @ApiNotFoundResponse({ description: 'No account uses the Google email yet' })
  @ApiServiceUnavailableResponse({ description: 'GOOGLE_CLIENT_ID is not set' })
  google(@Body() body: GoogleSignInDto) {
    return this.auth.signInWithGoogle(body.credential);
  }

  @Post('google/sign-up')
  @Public()
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Creates a resident account with a Google account and signs in' })
  @ApiCreatedResponse({ type: SessionDto })
  @ApiUnauthorizedResponse({ description: 'Google did not sign the token for this app, it expired, or its email is not verified' })
  @ApiConflictResponse({ description: 'An account already uses the Google email: sign in at POST /auth/google' })
  @ApiServiceUnavailableResponse({ description: 'GOOGLE_CLIENT_ID is not set' })
  googleSignUp(@Body() body: GoogleSignUpDto) {
    return this.auth.signUpWithGoogle(body);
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
  @ApiOperation({
    summary: 'Starts a password reset: emails a link to the address, if an account uses it',
    description:
      'The answer is the same, and as quick, for every address. The link is never in it. Each address can be sent RESET_LINKS_PER_HOUR links an hour (5 by default), account or not; past that the answer is a 429 whose availableAt says when the next can be asked for.',
  })
  @ApiOkResponse({ type: ForgotPasswordResultDto })
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.auth.forgotPassword(body.email, body.language);
  }

  @Post('reset-password/check')
  @Public()
  @HttpCode(200)
  @Throttle(STRICT)
  @ApiOperation({ summary: 'Whether a reset link still works, so the page can say so before a password is typed' })
  @ApiOkResponse({ type: ResetTokenStatusDto })
  resetLinkStatus(@Body() body: ResetTokenDto) {
    return this.auth.resetLinkStatus(body.token);
  }

  @Post('reset-password')
  @ApiOperation({ summary: 'Sets a new password with the token from the reset email' })
  @Public()
  @HttpCode(204)
  @Throttle(STRICT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'The token expired or was used' })
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.auth.resetPassword(body.token, body.password, body.language);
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
    return this.auth.changePassword(user, body.currentPassword, body.newPassword, body.language);
  }
}
