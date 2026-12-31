import { generateKeyPairSync } from 'node:crypto';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtError, JwtSigner, JwtVerifier, type JwtClaims } from '@nestjs/authentication';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import { GoogleIdentity, googleProfile, googleVerifierOptions } from './google-identity.js';

const CLIENT_ID = 'turindane-test.apps.googleusercontent.com';

// Stands in for Google: a key of our own, checked the way Google's keys are, in place of fetching them.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const google = new JwtSigner({ key: privateKey });
const verifier = new JwtVerifier({ ...googleVerifierOptions(CLIENT_ID), jwks: undefined, key: publicKey });

const claims = (extra: JwtClaims = {}): JwtClaims => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  sub: '109876543210',
  email: 'Aline.Uwase@Gmail.com',
  email_verified: true,
  name: 'Aline Uwase',
  ...extra,
});

const configWith = (clientId?: string) => ({ get: () => clientId }) as unknown as ConfigService<Env, true>;

describe('Google ID tokens', () => {
  it('names the person a token Google signed for this app names', async () => {
    const profile = googleProfile(await verifier.verify(google.sign(claims(), { ttl: '1h' })));
    expect(profile).toEqual({ subject: '109876543210', email: 'aline.uwase@gmail.com', name: 'Aline Uwase' });
  });

  it('accepts both names Google issues under', async () => {
    await expect(verifier.verify(google.sign(claims({ iss: 'accounts.google.com' }), { ttl: '1h' }))).resolves.toBeTruthy();
  });

  it("refuses a token for another app, from another issuer, or past its time", async () => {
    await expect(verifier.verify(google.sign(claims({ aud: 'another-app.apps.googleusercontent.com' }), { ttl: '1h' }))).rejects.toBeInstanceOf(JwtError);
    await expect(verifier.verify(google.sign(claims({ iss: 'https://evil.example' }), { ttl: '1h' }))).rejects.toBeInstanceOf(JwtError);
    // Read two hours on: an hour-long token has run out, even with the half minute of leeway.
    const later = new JwtVerifier({ ...googleVerifierOptions(CLIENT_ID), jwks: undefined, key: publicKey, now: () => Date.now() + 2 * 3_600_000 });
    await expect(later.verify(google.sign(claims(), { ttl: '1h' }))).rejects.toBeInstanceOf(JwtError);
  });

  it('refuses an email Google has not verified', () => {
    expect(() => googleProfile(claims({ email_verified: false }))).toThrow(UnauthorizedException);
    expect(() => googleProfile(claims({ email: undefined }))).toThrow(UnauthorizedException);
  });

  it('answers 401 for a token that is not one, and 503 when Google sign-in is off', async () => {
    await expect(new GoogleIdentity(configWith(CLIENT_ID)).verify('not-a-token')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(new GoogleIdentity(configWith(undefined)).verify('anything')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
