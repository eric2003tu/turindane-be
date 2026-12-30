// Seeds the database: npm run db:seed (the hierarchy, then the demo world),
// npm run db:seed:geography (only Rwanda's administrative hierarchy, safe for production) or
// npm run db:seed:admin (only the system administrator, safe for production) or
// npm run db:seed:translations (only the demo texts' French and Kinyarwanda, safe for production).
// Each of them also creates the system administrator when SYSTEM_ADMIN_EMAIL is set.
import '../timezone.js';
import { PasswordHasher } from '@nestjs/authentication';
import { setGeography } from '../domain/catalog.js';
import { createDb } from '../prisma/db.js';
import { createSeed, DEMO_PASSWORD } from './demo-data.js';
import { demoRows } from './demo-rows.js';
import { geographyRows } from './geography-rows.js';
import { loadDemo } from './load-demo.js';
import { loadGeography } from './load-geography.js';
import { loadSampleTranslations } from './load-translations.js';
import { bundledGeography } from './places.js';
import { ensureSystemAdmin, systemAdminFrom } from './system-admin.js';

const geographyOnly = process.argv.includes('--geography-only');
const adminOnly = process.argv.includes('--admin-only');
const translationsOnly = process.argv.includes('--translations-only');
/** Seeds that only add or replace their own rows, and so may run on a database in use. */
const partial = geographyOnly || adminOnly || translationsOnly;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Run with: node --env-file=.env dist/seed/seed.js');
  if (!partial && process.env.NODE_ENV === 'production') throw new Error('Not loading demo data: NODE_ENV is production, and it replaces every row. Use npm run db:seed:geography.');
  // Read first, so a wrong value stops the seed before it changes anything.
  const admin = systemAdminFrom(process.env);
  if (adminOnly && !admin) throw new Error('Set SYSTEM_ADMIN_EMAIL and SYSTEM_ADMIN_PASSWORD (in .env) to create the system administrator.');

  const started = Date.now();
  const geography = bundledGeography();
  // The demo world is generated from the same hierarchy that goes into the database.
  setGeography(geography);
  const db = createDb(url, { max: 1, connectionTimeoutMillis: 60_000, idleTimeoutMillis: 10_000 });
  try {
    if (!adminOnly && !translationsOnly) {
      console.log("Rwanda's administrative hierarchy:");
      await loadGeography(db, geographyRows(geography), (step) => console.log(`  ${step}`));
    }
    if (!partial) {
      // One hash for every demo account: the password is public, and hashing thousands would take minutes.
      const passwordHash = await new PasswordHasher().hash(process.env.SEED_PASSWORD || DEMO_PASSWORD);
      const rows = demoRows(createSeed(), passwordHash);
      console.log(`Demo world: ${rows.users.length} people, ${rows.reports.length} reports.`);
      await loadDemo(db, rows, (step) => console.log(`  ${step}`));
      console.log(`Sign in with any demo account and the password ${process.env.SEED_PASSWORD ? 'in SEED_PASSWORD' : DEMO_PASSWORD}.`);
    }
    if (!geographyOnly && !adminOnly) {
      const count = await loadSampleTranslations(db);
      console.log(`Translations of the demo texts: ${count} (French and Kinyarwanda).`);
    }
    if (admin && !translationsOnly) {
      const done = await ensureSystemAdmin(db.orm.public, admin, await new PasswordHasher().hash(admin.password));
      console.log(`System administrator ${admin.email}: ${done}. Sign in with the password in SYSTEM_ADMIN_PASSWORD.`);
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(adminOnly || translationsOnly ? `Done in ${seconds} s.` : `Done in ${seconds} s. A running server reads the hierarchy again when it restarts.`);
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Seeding failed; the step that failed left its tables as they were.');
  console.error(error);
  process.exitCode = 1;
});
