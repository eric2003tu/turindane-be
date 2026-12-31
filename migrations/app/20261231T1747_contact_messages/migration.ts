#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/62ffefb093742869749121a171d6749d90b26f6b30581f8e72216e4eeef7d743/contract';
import endContract from '../../snapshots/62ffefb093742869749121a171d6749d90b26f6b30581f8e72216e4eeef7d743/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/998ed5fd1f12559678426449d23c0728effbc86115b757b13ea4b4e0b455964c/contract';
import startContract from '../../snapshots/998ed5fd1f12559678426449d23c0728effbc86115b757b13ea4b4e0b455964c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Message',
        column: col('guest', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
