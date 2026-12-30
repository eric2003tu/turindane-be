import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { UsersRepository } from '../users/users.repository.js';
import type { AuthUser } from './auth.types.js';

/**
 * Bearer access tokens. The account is loaded on every request (cached
 * briefly, dropped on any change), so a role change, a suspension or a removal
 * takes effect at once.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  async validate({ sub }: JwtClaims): Promise<AuthUser | null> {
    if (!sub) return null;
    const user = await this.users.findForRequest(sub);
    if (!user || user.status !== 'active') return null;
    const { passwordHash: _hash, ...rest } = user;
    return rest;
  }
}
