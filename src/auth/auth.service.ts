import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { CacheService } from '../cache/cache.service.js';
import { located, type PlaceDto } from '../common/place.dto.js';
import type { Env } from '../config/env.js';
import { normalizePhone } from '../domain/phone.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import { passwordChangedMail, resetMail } from '../mail/messages.js';
import { MailService } from '../mail/mail.service.js';
import { SMS, SmsService, smsText } from '../sms/sms.service.js';
import type { Language } from '../translation/mymemory.client.js';
import type { UserDto } from '../users/users.dto.js';
import { toUserDto } from '../users/users.mapper.js';
import { accountChanges } from '../users/user-changes.js';
import { UsersRepository, type UserRow } from '../users/users.repository.js';
import type {
  AuthOptionsDto,
  ForgotPasswordDto,
  ForgotPasswordResultDto,
  GoogleSignUpDto,
  PhoneCodeSentDto,
  PhoneSessionDto,
  PhoneSessionResultDto,
  ResetTokenStatusDto,
  SessionDto,
  SignInDto,
  SignUpDto,
  TokensDto,
} from './auth.dto.js';
import type { AuthUser } from './auth.types.js';
import { GoogleIdentity } from './google-identity.js';
import { PhoneCodesService, requirePhone } from './phone-codes.service.js';

const RESET_TTL_MS = 30 * 60_000;
const HOUR_MS = 60 * 60_000;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
    private readonly google: GoogleIdentity,
    private readonly mail: MailService,
    private readonly cache: CacheService,
    private readonly codes: PhoneCodesService,
    private readonly sms: SmsService,
  ) {}

  /** What the sign-in pages can offer on this server. */
  options(): AuthOptionsDto {
    return { phoneCodes: this.codes.available };
  }

  /**
   * Anyone can join as a resident, with an email or with a phone number only. Without an email, the
   * number must be a Rwandan mobile number no other account uses, since it is how they sign in.
   * Leaders, institution staff and administrators are added by administrators.
   */
  async signUp(input: SignUpDto): Promise<SessionDto> {
    const email = input.email?.trim().toLowerCase() || null;
    const phone = normalizePhone(input.phone);
    if (email) {
      if (await this.users.findByEmail(email)) throw new ConflictException('An account already uses this email');
    } else {
      if (!phone) throw new BadRequestException('Enter a Rwandan mobile number, such as 0788 123 456, or an email address.');
      if ((await this.users.findByPhone(phone)).length > 0) throw new ConflictException('An account already uses this phone number');
    }
    const user = await this.createResident({ name: input.name, email, phone: phone ?? input.phone, place: input.place }, await this.hasher.hash(input.password));
    return this.session(user, 'password');
  }

  async signIn(input: SignInDto): Promise<SessionDto> {
    const found = input.email ? await this.users.findByEmail(input.email) : await this.onlyAccountWith(input.phone ?? '');
    // Checked against a dummy hash when there is no account, so an unknown email takes as long as a wrong password.
    const valid = await this.hasher.verify(input.password, found?.passwordHash);
    if (!found || !valid) throw new UnauthorizedException(input.email ? 'Wrong email or password' : 'Wrong phone number or password');
    if (found.status === 'suspended') throw new ForbiddenException('This account is suspended. Contact an administrator.');
    await this.audit.record({ actorId: found.id, area: 'auth', action: msg('Signed in'), target: found.email ?? found.phone, detail: input.email ? msg('Email and password') : msg('Phone and password') });
    return this.session(found, 'password');
  }

  /** The one account that uses a phone number; none when the number is not Rwandan or several accounts share it. */
  private async onlyAccountWith(input: string): Promise<UserRow | null> {
    const phone = normalizePhone(input);
    if (!phone) return null;
    const found = await this.users.findByPhone(phone);
    return found.length === 1 ? found[0]! : null;
  }

  /** Sends a sign-in code by SMS. */
  async sendPhoneCode(phone: string, language: Language = 'en'): Promise<PhoneCodeSentDto> {
    const sent = await this.codes.send(phone, language);
    return { sentTo: sent.sentTo, expiresAt: sent.expiresAt.toISOString(), codesLeft: sent.codesLeft };
  }

  /**
   * Signs in with a code sent by SMS. When no account uses the number, a name and a place make one;
   * without them the answer is a 404, given only for a right code, and the code stays good for the
   * second try. Several accounts on one number must sign in with their email.
   */
  async phoneSession(input: PhoneSessionDto): Promise<PhoneSessionResultDto> {
    const phone = requirePhone(input.phone);
    const found = await this.users.findByPhone(phone);
    if (found.length > 1) throw new ConflictException('Several accounts use this phone number: sign in with your email.');
    if (found.length === 0 && !(input.name && input.place)) {
      await this.codes.check(phone, input.code, { spend: false });
      throw new NotFoundException('No account uses this phone number yet');
    }
    await this.codes.check(phone, input.code, { spend: true });
    let user = found[0];
    if (!user) {
      const unusable = await this.hasher.hash(randomBytes(32).toString('base64url'));
      user = await this.createResident({ name: input.name!, email: null, phone, place: input.place! }, unusable);
    } else if (user.status === 'suspended') {
      throw new ForbiddenException('This account is suspended. Contact an administrator.');
    } else {
      await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Signed in'), target: user.email ?? user.phone, detail: msg('Code sent by SMS') });
    }
    return Object.assign(await this.session(user, 'phone'), { created: found.length === 0 });
  }

  /**
   * Signs in the account that uses the email of the Google account the person picked. With no such account
   * the answer is a 404, and the page asks for the rest of what joining needs. Saying so tells nobody
   * anything: the token proves the caller holds that email.
   */
  async signInWithGoogle(credential: string): Promise<SessionDto> {
    const google = await this.google.verify(credential);
    const found = await this.users.findByEmail(google.email);
    if (!found) throw new NotFoundException('No account uses this Google email yet');
    if (found.status === 'suspended') throw new ForbiddenException('This account is suspended. Contact an administrator.');
    await this.audit.record({ actorId: found.id, area: 'auth', action: msg('Signed in'), target: found.email ?? found.phone, detail: msg('With Google') });
    return this.session(found, 'google');
  }

  /**
   * Joins as a resident with a Google account: its verified email, with the name, phone and place the
   * person gave. The account gets no usable password; "Forgot password" sets one if they want it.
   */
  async signUpWithGoogle(input: GoogleSignUpDto): Promise<SessionDto> {
    const google = await this.google.verify(input.credential);
    if (await this.users.findByEmail(google.email)) throw new ConflictException('An account already uses this email');
    const unusable = await this.hasher.hash(randomBytes(32).toString('base64url'));
    const user = await this.createResident({ name: input.name, email: google.email, phone: input.phone, place: input.place }, unusable);
    return this.session(user, 'google');
  }

  async refresh(refreshToken: string): Promise<TokensDto> {
    const pair = await this.tokens.refresh(refreshToken);
    return { ...pair, tokenType: 'Bearer' };
  }

  async signOut(user: AuthUser, refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
    await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Signed out') });
  }

  /**
   * Starts a password reset. The answer comes before anything is looked up, so it is the same, and as
   * quick, whether or not an account uses the address. The link goes only to that address, by email:
   * never in the answer.
   */
  async forgotPassword({ email, phone, language = 'en' }: ForgotPasswordDto): Promise<ForgotPasswordResultDto> {
    if (!email) {
      // By SMS: only once a text can reach someone.
      if (!this.sms.available) throw new ServiceUnavailableException('Password reset by SMS is not available yet.');
      const number = requirePhone(phone ?? '');
      const { linksLeft, availableAt } = await this.takeResetLink(number);
      void this.sendResetSms(number, language).catch((error: unknown) =>
        this.logger.error('A password reset could not be started', { error: (error as Error).message }),
      );
      return { message: 'If an account uses this number, a link to choose a new password is on its way by SMS.', linksLeft, availableAt: availableAt?.toISOString() ?? null };
    }
    const { linksLeft, availableAt } = await this.takeResetLink(email);
    void this.sendResetLink(email, language).catch((error: unknown) =>
      this.logger.error('A password reset could not be started', { error: (error as Error).message }),
    );
    return {
      message: 'If an account uses this email, a link to choose a new password is on its way.',
      linksLeft,
      availableAt: availableAt?.toISOString() ?? null,
    };
  }

  /**
   * Counts the links asked for one address in the last hour, so nobody can fill someone's inbox with
   * them. The count is per address typed, account or not: every address gets the same answers, so the
   * limit tells nobody whether an account uses it. Past the limit, a 429 says when the next link can be
   * asked for.
   */
  private async takeResetLink(email: string): Promise<{ linksLeft: number | null; availableAt?: Date }> {
    const perHour = this.config.get('RESET_LINKS_PER_HOUR', { infer: true });
    if (perHour === 0) return { linksLeft: null };
    const key = `reset-links:${sha256(email.trim().toLowerCase())}`;
    const now = Date.now();
    const asked = ((await this.cache.get<number[]>(key)) ?? []).filter((at) => at > now - HOUR_MS);
    if (asked.length >= perHour) {
      const availableAt = new Date(asked[0]! + HOUR_MS).toISOString();
      throw new HttpException(
        { statusCode: 429, message: 'This address was sent the most reset links allowed in an hour', error: 'Too Many Requests', availableAt },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    asked.push(now);
    await this.cache.set(key, asked, HOUR_MS);
    const linksLeft = perHour - asked.length;
    return { linksLeft, availableAt: linksLeft === 0 ? new Date(asked[0]! + HOUR_MS) : undefined };
  }

  private async sendResetLink(email: string, language: Language): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user?.email || user.status === 'suspended') return;
    const now = new Date();
    const link = await this.newResetLink(user, now);
    if (this.mail.configured) {
      await this.mail.send(user.email, resetMail(language, { name: user.name, email: user.email }, link, RESET_TTL_MS / 60_000, now));
    } else if (this.config.get('RESET_LINKS_IN_CONSOLE', { infer: true })) {
      this.logger.warn(`Password reset link, shown because RESET_LINKS_IN_CONSOLE is on: ${link}`);
    } else {
      this.logger.warn('A reset link was asked for, but no email is set up (RESEND_API_KEY): nobody received it', { userId: user.id });
    }
  }

  /** The same link, by SMS, for the one account that uses the number. */
  private async sendResetSms(phone: string, language: Language): Promise<void> {
    const user = await this.onlyAccountWith(phone);
    if (!user || user.status === 'suspended') return;
    await this.sms.send(phone, smsText(SMS.reset, language, { link: await this.newResetLink(user, new Date()) }), { asked: true });
  }

  /** A new reset link for the account; the ones sent before stop working. */
  private async newResetLink(user: UserRow, now: Date): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.transaction(async (tx) => {
      // Only the newest link works: the ones sent before stop working.
      await tx.orm.public.PasswordReset.where({ userId: user.id, usedAt: null }).updateAll({ usedAt: now });
      await tx.orm.public.PasswordReset.create({ id: sha256(token), userId: user.id, expiresAt: new Date(now.getTime() + RESET_TTL_MS) });
      await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Asked for a password reset link') }, tx.orm.public);
    });
    return `${this.config.get('APP_URL', { infer: true }).replace(/\/$/, '')}/auth/reset-password?token=${token}`;
  }

  /** Whether a reset link can still be used, so the page can say so before a new password is typed. */
  async resetLinkStatus(token: string): Promise<ResetTokenStatusDto> {
    const found = await this.db.orm.PasswordReset.where((r) => r.id.eq(sha256(token)))
      .where({ usedAt: null })
      .where((r) => r.expiresAt.gt(new Date()))
      .first();
    return { valid: !!found };
  }

  async resetPassword(token: string, password: string, language: Language = 'en'): Promise<void> {
    const id = sha256(token);
    const passwordHash = await this.hasher.hash(password);
    const at = new Date();
    const userId = await this.db.transaction(async (tx) => {
      // Spends the token in one conditional write, so it works once.
      const reset = await tx.orm.public.PasswordReset.where((r) => r.id.eq(id))
        .where({ usedAt: null })
        .where((r) => r.expiresAt.gt(at))
        .updateFirst({ usedAt: at });
      if (!reset) return null;
      // Any other link still out stops working too.
      await tx.orm.public.PasswordReset.where({ userId: reset.userId, usedAt: null }).updateAll({ usedAt: at });
      await this.users.update(reset.userId, { passwordHash }, tx.orm.public);
      await this.audit.record({ actorId: reset.userId, area: 'auth', action: msg('Reset their password'), detail: msg('Forgot password link') }, tx.orm.public);
      return reset.userId;
    });
    if (!userId) throw new BadRequestException('This link has expired or was already used. Ask for a new one.');
    await this.tokens.revokeAll(userId);
    void this.users
      .findById(userId)
      .then((user) => user && this.tellPasswordChanged(user, language, at))
      .catch(() => undefined);
  }

  /** Emails the owner that their password changed, so a change they did not make does not go unnoticed. */
  private async tellPasswordChanged(user: UserRow, language: Language, at: Date): Promise<void> {
    if (!user.email) return;
    await this.mail.send(user.email, passwordChangedMail(language, { name: user.name, email: user.email }, at, this.config.get('APP_URL', { infer: true }))).catch(() => false);
  }

  /** Checks the current password, sets the new one, signs out other devices and returns fresh tokens. */
  async changePassword(actor: AuthUser, current: string, next: string, language: Language = 'en'): Promise<TokensDto> {
    const user = await this.users.findById(actor.id);
    if (!user || !(await this.hasher.verify(current, user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await this.hasher.hash(next);
    await this.db.transaction(async (tx) => {
      await this.users.update(user.id, { passwordHash }, tx.orm.public);
      await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Changed their password') }, tx.orm.public);
    });
    await this.tokens.revokeAll(user.id);
    void this.tellPasswordChanged(user, language, new Date());
    const pair = await this.tokens.issue(user.id, { method: 'password' });
    return { ...pair, tokenType: 'Bearer' };
  }

  /** A new resident account, recorded in the system logs with what it was created with. */
  private createResident(input: { name: string; email: string | null; phone: string; place: PlaceDto }, passwordHash: string): Promise<UserRow> {
    return this.db.transaction(async (tx) => {
      const row = await this.users.create(
        { name: input.name.trim(), email: input.email, phone: input.phone.trim(), passwordHash, role: 'resident', status: 'active', ...located(input.place) },
        tx.orm.public,
      );
      await this.audit.record(
        {
          actorId: row.id,
          area: 'auth',
          action: msg('Created an account'),
          target: row.name,
          detail: msg('{sector}, {district}', { sector: row.sector, district: row.district }),
          changes: await accountChanges(tx.orm.public, null, row),
        },
        tx.orm.public,
      );
      return row;
    });
  }

  private async session(user: UserRow, method: 'password' | 'google' | 'phone'): Promise<SessionDto> {
    const pair = await this.tokens.issue(user.id, { method });
    const dto: UserDto = toUserDto(user);
    return { ...pair, tokenType: 'Bearer', user: dto };
  }
}
