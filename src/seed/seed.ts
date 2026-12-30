// Seeds the database: npm run db:seed (the hierarchy, then the demo world) or
// npm run db:seed:geography (only Rwanda's administrative hierarchy, safe for production).
import '../timezone.js';
import { PasswordHasher } from '@nestjs/authentication';
import { setGeography } from '../domain/catalog.js';
import { createDb } from '../prisma/db.js';
import { createSeed, DEMO_PASSWORD } from './demo-data.js';
import { demoRows } from './demo-rows.js';
import { geographyRows } from './geography-rows.js';
import { loadDemo } from './load-demo.js';
import { loadGeography } from './load-geography.js';
import { bundledGeography } from './places.js';

const geographyOnly = process.argv.includes('--geography-only');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Run with: node --env-file=.env dist/seed/seed.js');
  if (!geographyOnly && process.env.NODE_ENV === 'production') throw new Error('Not loading demo data: NODE_ENV is production, and it replaces every row. Use npm run db:seed:geography.');

  const started = Date.now();
  const geography = bundledGeography();
  // The demo world is generated from the same hierarchy that goes into the database.
  setGeography(geography);
  const db = createDb(url, { max: 1, connectionTimeoutMillis: 60_000, idleTimeoutMillis: 10_000 });
  try {
    console.log("Rwanda's administrative hierarchy:");
    await loadGeography(db, geographyRows(geography), (step) => console.log(`  ${step}`));
    if (!geographyOnly) {
      // One hash for every demo account: the password is public, and hashing thousands would take minutes.
      const passwordHash = await new PasswordHasher().hash(process.env.SEED_PASSWORD || DEMO_PASSWORD);
      const rows = demoRows(createSeed(), passwordHash);
      console.log(`Demo world: ${rows.users.length} people, ${rows.reports.length} reports.`);
      await loadDemo(db, rows, (step) => console.log(`  ${step}`));
      console.log(`Sign in with any demo account and the password ${process.env.SEED_PASSWORD ? 'in SEED_PASSWORD' : DEMO_PASSWORD}.`);
    }
    console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)} s. A running server reads the hierarchy again when it restarts.`);
  } finally {
    await db.close();
  }
}

main().catch((error: unknown) => {
  console.error('Seeding failed; the step that failed left its tables as they were.');
  console.error(error);
  process.exitCode = 1;
});
