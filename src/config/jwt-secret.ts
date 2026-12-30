import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { Env } from './env.js';

let generated: string | undefined;

/**
 * The key access tokens are signed with. Production requires JWT_SECRET (the
 * config check refuses to start without it). Elsewhere a missing one is
 * replaced by a random key for this run, so access tokens stop working on
 * restart and clients refresh them.
 */
export function jwtSecret(config: ConfigService<Env, true>): string {
  const configured = config.get('JWT_SECRET', { infer: true });
  if (configured) return configured;
  if (!generated) {
    generated = randomBytes(48).toString('base64');
    new Logger('Auth').warn('JWT_SECRET is not set: signing with a random key for this run. Set it in .env to keep tokens valid across restarts.');
  }
  return generated;
}
