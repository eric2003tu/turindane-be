import type { Db } from '../prisma/db.js';
import type { StartingRows } from './starting-rows.js';

/**
 * Adds what the platform starts with and keeps everything already there, in one transaction: the settings
 * when there are none, each institution that is missing (by id), and an institution in charge of each type
 * of report that has none. Of an institution already there it only fills a phone number or website left empty.
 * It never deletes a row or changes anything else, so it is safe on a database in use; an institution an
 * administrator removed comes back, without staff. Returns how many rows it added to each table, and how many
 * institutions had contacts filled in (Contacts).
 */
export async function loadStarting(db: Db, rows: StartingRows): Promise<Record<'Settings' | 'Institution' | 'InstitutionCategory' | 'Contacts', number>> {
  return db.transaction(async (tx) => {
    const orm = tx.orm.public;
    const s = tx.sql.public;
    const added = { Settings: 0, Institution: 0, InstitutionCategory: 0, Contacts: 0 };
    if (!(await orm.Settings.where({ id: rows.settings.id }).first())) {
      await tx.execute(s.Settings.insert([rows.settings]).build());
      added.Settings++;
    }
    // Institutions before the types they are in charge of.
    for (const row of rows.institutions) {
      const found = await orm.Institution.where({ id: row.id }).first();
      if (found) {
        const fill = { ...(found.phone === '' && row.phone ? { phone: row.phone } : {}), ...(!found.website && row.website ? { website: row.website } : {}) };
        if (Object.keys(fill).length) {
          await orm.Institution.where({ id: row.id }).updateFirst(fill);
          added.Contacts++;
        }
        continue;
      }
      await tx.execute(s.Institution.insert([row]).build());
      added.Institution++;
    }
    for (const row of rows.institutionCategories) {
      if (await orm.InstitutionCategory.where({ category: row.category }).first()) continue;
      await tx.execute(s.InstitutionCategory.insert([row]).build());
      added.InstitutionCategory++;
    }
    return added;
  });
}
