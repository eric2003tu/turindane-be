import { chunks } from '../common/batch.js';
import type { Db } from '../prisma/db.js';
import type { GeographyRows } from './geography-rows.js';

/**
 * Replaces the administrative hierarchy in one transaction. Nothing refers to these tables by key:
 * people and reports keep the names of their place, so reloading them leaves every other row alone.
 */
export async function loadGeography(db: Pick<Db, 'transaction'>, rows: GeographyRows, onStep: (step: string) => void = () => {}): Promise<Record<string, number>> {
  return db.transaction(async (tx) => {
    onStep('Emptying the hierarchy');
    await tx.execute(tx.raw.sql`TRUNCATE TABLE "Village", "Cell", "Sector", "District", "Province"`.affectedCount().build());
    const s = tx.sql.public;
    const counts: Record<string, number> = {};
    const write = async <T>(table: string, list: T[], insert: (part: T[]) => Promise<unknown>) => {
      onStep(`${table}: ${list.length}`);
      for (const part of chunks(list, 2000)) await insert(part);
      counts[table] = list.length;
    };
    await write('Province', rows.provinces, (part) => tx.execute(s.Province.insert(part).build()));
    await write('District', rows.districts, (part) => tx.execute(s.District.insert(part).build()));
    await write('Sector', rows.sectors, (part) => tx.execute(s.Sector.insert(part).build()));
    await write('Cell', rows.cells, (part) => tx.execute(s.Cell.insert(part).build()));
    await write('Village', rows.villages, (part) => tx.execute(s.Village.insert(part).build()));
    return counts;
  });
}
