import { z } from 'zod';
import { systemAdminShape } from '../config/env.js';
import type { Orm } from '../prisma/db.js';

/** The person who runs the platform, from SYSTEM_ADMIN_EMAIL, SYSTEM_ADMIN_PASSWORD and SYSTEM_ADMIN_NAME. */
export interface SystemAdmin {
  email: string;
  password: string;
  name: string;
}

/** Where the account lives until its owner sets their own place on the profile page: central Kigali. */
export const HOME = { province: 'kigali', district: 'Gasabo', sector: 'Kimihurura', cell: 'Rugando', village: 'Gasasa' };

/** Reads the system administrator from the environment. Null when no email is set; an error when a value is wrong. */
export function systemAdminFrom(env: Record<string, string | undefined>): SystemAdmin | null {
  const found = z.object(systemAdminShape).safeParse(env);
  if (!found.success) throw new Error(`The system administrator's settings are not valid:\n${z.prettifyError(found.error)}`);
  const { SYSTEM_ADMIN_EMAIL: email, SYSTEM_ADMIN_PASSWORD: password, SYSTEM_ADMIN_NAME: name } = found.data;
  if (!email) return null;
  if (!password) throw new Error('SYSTEM_ADMIN_EMAIL is set, so SYSTEM_ADMIN_PASSWORD is needed too');
  return { email: email.trim().toLowerCase(), password, name };
}

/**
 * Creates the system administrator's account, or makes the account with that email an active administrator
 * again, with this name and password. Touches no other row, so it is safe on a database in use.
 */
export async function ensureSystemAdmin(orm: Orm, admin: SystemAdmin, passwordHash: string): Promise<'created' | 'updated'> {
  const found = await orm.User.where({ email: admin.email }).first();
  if (found) {
    await orm.User.where({ id: found.id }).updateFirst({ name: admin.name, passwordHash, role: 'admin', status: 'active', leaderLevel: null, institutionId: null });
    return 'updated';
  }
  await orm.User.create({ name: admin.name, email: admin.email, phone: '', passwordHash, role: 'admin', status: 'active', ...HOME, title: 'System Administrator' });
  return 'created';
}
