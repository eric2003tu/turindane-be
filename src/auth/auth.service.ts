import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { located } from '../common/place.dto.js';
import type { Env } from '../config/env.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import type { UserDto } from '../users/users.dto.js';
import { toUserDto } from '../users/users.mapper.js';
import { accountChanges } from '../users/user-changes.js';
import { UsersRepository, type UserRow } from '../users/users.repository.js';
import type { ForgotPasswordResultDto, SessionDto, SignInDto, SignUpDto, TokensDto } from './auth.dto.js';
import type { AuthUser } from './auth.types.js';

const RESET_TTL_MS = 30 * 60_000;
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
  ) {}

  /** Anyone can join as a resident. Leaders, institution staff and administrators are added by administrators. */
  async signUp(input: SignUpDto): Promise<SessionDto> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.findByEmail(email)) throw new ConflictException('An account already uses this email');
    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.db.transaction(async (tx) => {
      const row = await this.users.create(
        { name: input.name.trim(), email, phone: input.phone.trim(), passwordHash, role: 'resident', status: 'active', ...located(input.place) },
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
    return this.session(user, 'password');
  }

  async signIn(input: SignInDto): Promise<SessionDto> {
    const found = await this.users.findByEmail(input.email);
    // Checked against a dummy hash when there is no account, so an unknown email takes as long as a wrong password.
    const valid = await this.hasher.verify(input.password, found?.passwordHash);
    if (!found || !valid) throw new UnauthorizedException('Wrong email or password');
    if (found.status === 'suspended') throw new ForbiddenException('This account is suspended. Contact an administrator.');
    await this.audit.record({ actorId: found.id, area: 'auth', action: msg('Signed in'), target: found.email, detail: msg('Email and password') });
    return this.session(found, 'password');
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
   * Starts a password reset. The answer is the same whether or not an account
   * uses the address. The platform sends no e-mail yet, so outside production
   * the token comes back in the answer for testing.
   */
  async forgotPassword(email: string): Promise<ForgotPasswordResultDto> {
    const message = 'If an account uses this email, a link to choose a new password is on its way.';
    const user = await this.users.findByEmail(email);
    if (!user) return { message };
    const token = randomBytes(32).toString('base64url');
    await this.db.transaction(async (tx) => {
      await tx.orm.public.PasswordReset.create({ id: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_TTL_MS) });
      await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Asked for a password reset link') }, tx.orm.public);
    });
    this.logger.log('Password reset requested', { userId: user.id });
    return this.config.get('NODE_ENV', { infer: true }) === 'production' ? { message } : { message, resetToken: token };
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const id = sha256(token);
    const passwordHash = await this.hasher.hash(password);
    const userId = await this.db.transaction(async (tx) => {
      // Spends the token in one conditional write, so it works once.
      const reset = await tx.orm.public.PasswordReset.where((r) => r.id.eq(id))
        .where({ usedAt: null })
        .where((r) => r.expiresAt.gt(new Date()))
        .updateFirst({ usedAt: new Date() });
      if (!reset) return null;
      await this.users.update(reset.userId, { passwordHash }, tx.orm.public);
      await this.audit.record({ actorId: reset.userId, area: 'auth', action: msg('Reset their password'), detail: msg('Forgot password link') }, tx.orm.public);
      return reset.userId;
    });
    if (!userId) throw new BadRequestException('This link has expired or was already used. Ask for a new one.');
    await this.tokens.revokeAll(userId);
  }

  /** Checks the current password, sets the new one, signs out other devices and returns fresh tokens. */
  async changePassword(actor: AuthUser, current: string, next: string): Promise<TokensDto> {
    const user = await this.users.findById(actor.id);
    if (!user || !(await this.hasher.verify(current, user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await this.hasher.hash(next);
    await this.db.transaction(async (tx) => {
      await this.users.update(user.id, { passwordHash }, tx.orm.public);
      await this.audit.record({ actorId: user.id, area: 'auth', action: msg('Changed their password') }, tx.orm.public);
    });
    await this.tokens.revokeAll(user.id);
    const pair = await this.tokens.issue(user.id, { method: 'password' });
    return { ...pair, tokenType: 'Bearer' };
  }

  private async session(user: UserRow, method: 'password'): Promise<SessionDto> {
    const pair = await this.tokens.issue(user.id, { method });
    const dto: UserDto = toUserDto(user);
    return { ...pair, tokenType: 'Bearer', user: dto };
  }
}
