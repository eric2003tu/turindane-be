#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/62ffefb093742869749121a171d6749d90b26f6b30581f8e72216e4eeef7d743/contract';
import startContract from '../../snapshots/62ffefb093742869749121a171d6749d90b26f6b30581f8e72216e4eeef7d743/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6c5848ea6dfea7c0d05491481ffb8cb16301d64a29fa36a2565ae94f78a3ddd4/contract';
import endContract from '../../snapshots/6c5848ea6dfea7c0d05491481ffb8cb16301d64a29fa36a2565ae94f78a3ddd4/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'PhoneCode',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('codeHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('usedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.dropNotNull({ schema: 'public', table: 'User', column: 'email' }),
      this.createIndex({
        schema: 'public',
        table: 'PhoneCode',
        index: 'PhoneCode_phone_idx_8db23f45',
        columns: ['phone'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'User',
        index: 'User_phone_idx_8db23f45',
        columns: ['phone'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
