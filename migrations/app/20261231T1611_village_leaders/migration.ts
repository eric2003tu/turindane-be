#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3fb9679a36778f84c8cfdc2e8e591b6b59b7b00c0df3e78bf4945f9474a88047/contract';
import startContract from '../../snapshots/3fb9679a36778f84c8cfdc2e8e591b6b59b7b00c0df3e78bf4945f9474a88047/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/998ed5fd1f12559678426449d23c0728effbc86115b757b13ea4b4e0b455964c/contract';
import endContract from '../../snapshots/998ed5fd1f12559678426449d23c0728effbc86115b757b13ea4b4e0b455964c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_followUpLevel_check_820c3027',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_level_check_33f26dc4',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'User',
        constraint: 'User_leaderLevel_check_4fc10f58',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_followUpLevel_check_416bbe7a',
        expression: sql`"followUpLevel" IN ('village', 'cell', 'sector', 'district', 'province', 'country')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_level_check_68b9e8ac',
        expression: sql`"level" IN ('village', 'cell', 'sector', 'district', 'province', 'country')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'User',
        constraint: 'User_leaderLevel_check_ff2a5315',
        expression: sql`"leaderLevel" IN ('village', 'cell', 'sector', 'district', 'province', 'country')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
