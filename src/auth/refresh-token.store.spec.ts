import { PostgresRefreshTokenStore } from './refresh-token.store.js';

/** A store whose database records the writes it is asked for. */
function setup(families: { familyId: string; until: Date | null }[]) {
  const revoked: { rows: unknown[]; options: unknown }[] = [];
  const db = {
    orm: {
      RefreshToken: { where: () => ({ groupBy: () => ({ aggregate: () => Promise.resolve(families) }) }) },
      RevokedTokenFamily: { createAndCount: (rows: unknown[], options: unknown) => Promise.resolve(void revoked.push({ rows, options })) },
    },
  };
  const store = new PostgresRefreshTokenStore(db as never, { registerSource: () => undefined } as never);
  return { store, revoked };
}

describe('signing a user out everywhere', () => {
  it('revokes every family in one write, leaving the ones revoked before as they are', async () => {
    const until = new Date('2027-01-30T00:00:00Z');
    const { store, revoked } = setup([
      { familyId: 'phone', until },
      { familyId: 'laptop', until },
    ]);
    await store.revokeUserRefreshTokens('u1');
    expect(revoked).toEqual([
      {
        rows: [
          { familyId: 'phone', revokedAt: expect.any(Date), expiresAt: until },
          { familyId: 'laptop', revokedAt: expect.any(Date), expiresAt: until },
        ],
        options: { onConflict: 'skip', conflictOn: ['familyId'] },
      },
    ]);
  });

  it('writes nothing for a user with no sessions', async () => {
    const { store, revoked } = setup([]);
    await store.revokeUserRefreshTokens('u1');
    expect(revoked).toEqual([]);
  });
});
