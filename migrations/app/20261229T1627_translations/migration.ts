#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/5ad095ab90be18d283a9deba9704434fe2f501f0de3e2c2fb59de6df29164c40/contract';
import startContract from '../../snapshots/5ad095ab90be18d283a9deba9704434fe2f501f0de3e2c2fb59de6df29164c40/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e0b6c4b61ab6c36e97e72e6293dc308a1cca4a78de8316f35ff9f6b0fbf7d525/contract';
import endContract from '../../snapshots/e0b6c4b61ab6c36e97e72e6293dc308a1cca4a78de8316f35ff9f6b0fbf7d525/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Translation',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('source', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('target', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('text', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
