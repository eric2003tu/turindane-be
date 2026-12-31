#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3fb9679a36778f84c8cfdc2e8e591b6b59b7b00c0df3e78bf4945f9474a88047/contract';
import endContract from '../../snapshots/3fb9679a36778f84c8cfdc2e8e591b6b59b7b00c0df3e78bf4945f9474a88047/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/da151f4b710db920e1bbce865c6bf9ac048642e18493b56fdd82583d25df7aa9/contract';
import startContract from '../../snapshots/da151f4b710db920e1bbce865c6bf9ac048642e18493b56fdd82583d25df7aa9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Report',
        column: col('accuracy', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Report',
        column: col('latitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Report',
        column: col('longitude', 'float8', { codecRef: { codecId: 'pg/float8@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
