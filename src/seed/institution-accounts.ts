import type { Institution } from '../domain/types.js';
import type { Db } from '../prisma/db.js';
import { HOME } from './system-admin.js';

/** The sign-in email of an institution's own account, from its short name: "Fire Brigade" → fire-brigade@example.com. */
export const institutionAccountEmail = (shortName: string) =>
  `${shortName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}@example.com`;

/**
 * Gives each institution an account of its own, which leads it when nobody does, so it can sign in and see the
 * reports in its charge at once. An account that already has the email is never changed: its owner may have
 * set their own password. Returns how many accounts it created and how many institutions it gave a leader.
 */
export async function ensureInstitutionAccounts(db: Db, institutions: readonly Institution[], passwordHash: string): Promise<{ created: number; leading: number }> {
  return db.transaction(async (tx) => {
    const orm = tx.orm.public;
    let created = 0;
    let leading = 0;
    for (const i of institutions) {
      const inst = await orm.Institution.where({ id: i.id }).first();
      if (!inst) continue;
      const email = institutionAccountEmail(i.shortName);
      let user = await orm.User.where({ email }).first();
      if (!user) {
        user = await orm.User.create({ name: i.shortName, email, phone: '', passwordHash, role: 'institution', status: 'active', ...HOME, institutionId: inst.id });
        created++;
      }
      if (!inst.leaderId && user.role === 'institution' && user.status === 'active' && user.institutionId === inst.id) {
        await orm.Institution.where({ id: inst.id }).updateFirst({ leaderId: user.id });
        leading++;
      }
    }
    return { created, leading };
  });
}
