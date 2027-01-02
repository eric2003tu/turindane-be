import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthUser } from './auth/auth.types.js';
import type { Env } from './config/env.js';

/**
 * Rate limits per signed-in person, or per address before sign-in. Imported
 * after the authentication module, so its guard runs once the user is known.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [{ ttl: 60_000, limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }) }],
        // Shown to people as it is (the web app translates it), in place of "ThrottlerException: Too Many Requests".
        errorMessage: 'Too many requests. Wait a few minutes, then try again.',
        getTracker: (req: Record<string, unknown>) => {
          const request = req as unknown as Request & { user?: AuthUser };
          return request.user ? `user:${request.user.id}` : `ip:${request.ip}`;
        },
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class RateLimitModule {}
