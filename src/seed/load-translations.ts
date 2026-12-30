import { chunks } from '../common/batch.js';
import type { Db } from '../prisma/db.js';
import { translationKey } from '../translation/translation-key.js';
import { SAMPLE_TRANSLATIONS } from './sample-translations.js';

/** The demo's own translations as rows of the Translation table: one per text and language. */
export function sampleTranslationRows(at = new Date()) {
  return (['fr', 'rw'] as const).flatMap((to) =>
    Object.entries(SAMPLE_TRANSLATIONS[to]).map(([english, text]) => ({ id: translationKey(to, english), target: to, source: 'en', text, createdAt: at })),
  );
}

/**
 * Stores the demo's own translations in one transaction, in place of any older translation of the same
 * texts (a machine one, say). Touches no other row, so it is safe on a database in use.
 */
export async function loadSampleTranslations(db: Db): Promise<number> {
  const rows = sampleTranslationRows();
  await db.transaction(async (tx) => {
    for (const part of chunks(rows, 500)) {
      await tx.orm.public.Translation.where((r) => r.id.in(part.map((row) => row.id))).deleteAll();
      await tx.execute(tx.sql.public.Translation.insert(part).build());
    }
  });
  return rows.length;
}
