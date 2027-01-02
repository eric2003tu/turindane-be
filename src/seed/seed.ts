// Seeds the database, with no people but the system administrator:
// npm run db:seed (Rwanda's administrative hierarchy, the settings and institutions the platform starts with,
// and the system administrator when SYSTEM_ADMIN_EMAIL is set; safe for production) or
// npm run db:seed:geography (only the hierarchy, and the administrator) or
// npm run db:seed:admin (only the system administrator) or
// npm run db:seed:institutions (only the settings, the institutions and the types each is in charge of) or
// npm run db:seed:translations (only the French and Kinyarwanda of the sample texts).
// With INSTITUTION_PASSWORD set, db:seed and db:seed:institutions also give each institution an account of its own
// (<short name>@example.com) with that password, leading it when nobody does; an existing account is left as it is.
// None of them deletes an account or a report. The sample people and reports are loaded only by the demo reset
// (POST /api/admin/demo/reset, when DEMO_RESET_ENABLED is set), which replaces every row.
import '../timezone.js';
import { PasswordHasher } from '@nestjs/authentication';
import { createDb } from '../prisma/db.js';
import { INSTITUTIONS } from './demo-data.js';
import { geographyRows } from './geography-rows.js';
import { ensureInstitutionAccounts, institutionAccountEmail } from './institution-accounts.js';
import { loadGeography } from './load-geography.js';
import { loadStarting } from './load-starting.js';
import { loadSampleTranslations } from './load-translations.js';
import { bundledGeography } from './places.js';
import { startingRows } from './starting-rows.js';
import { ensureSystemAdmin, systemAdminFrom } from './system-admin.js';

const geographyOnly = process.argv.includes('--geography-only');
const adminOnly = process.argv.includes('--admin-only');
const translationsOnly = process.argv.includes('--translations-only');
const institutionsOnly = process.argv.includes('--institutions-only');
const full = !geographyOnly && !adminOnly && !translationsOnly && !institutionsOnly;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Run with: node --env-file=.env dist/seed/seed.js');
  // Read first, so a wrong value stops the seed before it changes anything.
  const admin = systemAdminFrom(process.env);
  if (adminOnly && !admin) throw new Error('Set SYSTEM_ADMIN_EMAIL and SYSTEM_ADMIN_PASSWORD (in .env) to create the system administrator.');

  const started = Date.now();
  const db = createDb(url, { max: 1, connectionTimeoutMillis: 60_000, idleTimeoutMillis: 10_000 });
  try {
    if (full || geographyOnly) {
      console.log("Rwanda's administrative hierarchy:");
      await loadGeography(db, geographyRows(bundledGeography()), (step) => console.log(`  ${step}`));
    }
    if (full || institutionsOnly) {
      const added = await loadStarting(db, startingRows());
      const list = Object.entries(added).map(([table, count]) => `${table} ${count}`).join(', ');
      console.log(`What the platform starts with, added where missing: ${list}.`);
      const password = process.env.INSTITUTION_PASSWORD;
      if (password) {
        if (password.length < 8) throw new Error('INSTITUTION_PASSWORD needs at least 8 characters');
        const { created, leading } = await ensureInstitutionAccounts(db, INSTITUTIONS, await new PasswordHasher().hash(password));
        console.log(`Institution accounts: ${created} created, ${leading} now lead their institution (${institutionAccountEmail('RNP')}, …; password from INSTITUTION_PASSWORD).`);
      } else {
        console.log('No institution accounts: set INSTITUTION_PASSWORD to give each institution one.');
      }
    }
    if (translationsOnly) {
      const count = await loadSampleTranslations(db);
      console.log(`Translations of the sample texts: ${count} (French and Kinyarwanda).`);
    }
    if (admin && !translationsOnly && !institutionsOnly) {
      const done = await ensureSystemAdmin(db.orm.public, admin, await new PasswordHasher().hash(admin.password));
      console.log(`System administrator ${admin.email}: ${done}. Sign in with the password in SYSTEM_ADMIN_PASSWORD.`);
    } else if (full) {
      console.log('No system administrator: set SYSTEM_ADMIN_EMAIL and SYSTEM_ADMIN_PASSWORD in .env to create one.');
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(adminOnly || translationsOnly || institutionsOnly ? `Done in ${seconds} s.` : `Done in ${seconds} s. A running server reads the hierarchy again when it restarts.`);
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Seeding failed; the step that failed left its tables as they were.');
  console.error(error);
  process.exitCode = 1;
});
