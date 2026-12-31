import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtError, JwtVerifier, type JwtClaims, type JwtVerifierOptions } from '@nestjs/authentication';
import type { Env } from '../config/env.js';

/** The keys Google signs ID tokens with. They rotate: the verifier refetches them when it meets a new one. */
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
/** Google issues ID tokens under either name. */
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Who a Google ID token says the person is. */
export interface GoogleProfile {
  /** Google's own ID for the account: it stays when the person changes their email. */
  subject: string;
  /** Lower-cased, and verified by Google. */
  email: string;
  /** Their name on Google, if they shared it: a starting point, which they can change before joining. */
  name?: string;
}

/** How a Google ID token is checked: signed with Google's keys, by Google, for this app, and not expired. */
export const googleVerifierOptions = (clientId: string): JwtVerifierOptions => ({
  jwks: GOOGLE_KEYS,
  issuer: GOOGLE_ISSUERS,
  audience: clientId,
  algorithms: ['RS256'],
  // Google's clock and this server's can differ by a few seconds.
  clockTolerance: '30s',
});

/** The person a verified token names. Refuses an email Google has not verified: anyone can type one into a Google account. */
export function googleProfile(claims: JwtClaims): GoogleProfile {
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  if (!email || !verified || !claims.sub) throw new UnauthorizedException('This Google account has no verified email address');
  const name = typeof claims.name === 'string' ? claims.name.trim() : '';
  return { subject: claims.sub, email, ...(name ? { name } : {}) };
}

/**
 * Checks the ID token Google Identity Services gives the page when someone picks their Google account.
 * Off when GOOGLE_CLIENT_ID is not set.
 */
@Injectable()
export class GoogleIdentity {
  private readonly verifier?: JwtVerifier;

  constructor(config: ConfigService<Env, true>) {
    const clientId = config.get('GOOGLE_CLIENT_ID', { infer: true });
    if (clientId) this.verifier = new JwtVerifier(googleVerifierOptions(clientId));
  }

  async verify(credential: string): Promise<GoogleProfile> {
    if (!this.verifier) throw new ServiceUnavailableException('Sign-in with Google is not set up on this server');
    try {
      return googleProfile(await this.verifier.verify(credential));
    } catch (error) {
      // A token Google did not sign for this app, or one that expired. Anything else (Google's keys out of reach) stays a 500.
      if (error instanceof JwtError) throw new UnauthorizedException('Google could not confirm this account. Try again.');
      throw error;
    }
  }
}
