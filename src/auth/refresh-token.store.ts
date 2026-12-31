import { Injectable } from '@nestjs/common';
import { AuthenticationStorage, type RefreshTokenRecord, type RefreshTokenStore } from '@nestjs/authentication';
import { Database } from '../database/database.service.js';

/** How long a revocation is kept when no token of the family is left to date it. */
const REVOCATION_KEEP_MS = 90 * 24 * 3_600_000;

/**
 * Refresh tokens in Postgres, so sign-ins survive restarts and are shared by every instance.
 * Only SHA-256 hashes of the tokens are stored.
 */
@Injectable()
export class PostgresRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.db.orm.RefreshToken.first({ id });
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      ...(row.usedAt ? { usedAt: row.usedAt } : {}),
      ...(row.claims ? { claims: row.claims as Record<string, unknown> } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    // Keep the tables bounded: families past their absolute lifetime can no longer be used.
    await this.db.orm.RefreshToken.where((t) => t.familyExpiresAt.lt(record.createdAt)).deleteAll();
    await this.db.orm.RevokedTokenFamily.where((f) => f.expiresAt.lt(record.createdAt)).deleteAll();
    await this.db.orm.RefreshToken.create({
      id: record.id,
      familyId: record.familyId,
      userId: record.userId,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      familyExpiresAt: record.familyExpiresAt,
      usedAt: record.usedAt ?? null,
      claims: (record.claims ?? null) as never,
    });
  }

  /** One conditional UPDATE: of two concurrent uses, exactly one wins. */
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const changed = await this.db.orm.RefreshToken.where({ id, usedAt: null }).updateAndCount({ usedAt: at });
    return changed === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    const latest = await this.db.orm.RefreshToken.where({ familyId }).aggregate((a) => ({ until: a.max('familyExpiresAt') }));
    const now = new Date();
    const expiresAt = latest.until ?? new Date(now.getTime() + REVOCATION_KEEP_MS);
    await this.db.orm.RevokedTokenFamily.upsert({ create: { familyId, revokedAt: now, expiresAt }, update: { revokedAt: now, expiresAt } });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.db.orm.RevokedTokenFamily.first({ familyId })) !== null;
  }

  /**
   * Two queries however many devices the user signed in on: one by one, each sign-in cost two round
   * trips, and a password reset waited half a minute for an account with many of them. A family revoked
   * before is left as it is: its lifetime, and so its revocation's, never changes.
   */
  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.db.orm.RefreshToken.where({ userId }).groupBy('familyId').aggregate((a) => ({ until: a.max('familyExpiresAt') }));
    if (!families.length) return;
    const now = new Date();
    await this.db.orm.RevokedTokenFamily.createAndCount(
      families.map(({ familyId, until }) => ({ familyId, revokedAt: now, expiresAt: until ?? new Date(now.getTime() + REVOCATION_KEEP_MS) })),
      { onConflict: 'skip', conflictOn: ['familyId'] },
    );
  }
}
