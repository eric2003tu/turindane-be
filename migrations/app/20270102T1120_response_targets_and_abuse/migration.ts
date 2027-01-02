#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6c5848ea6dfea7c0d05491481ffb8cb16301d64a29fa36a2565ae94f78a3ddd4/contract';
import startContract from '../../snapshots/6c5848ea6dfea7c0d05491481ffb8cb16301d64a29fa36a2565ae94f78a3ddd4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/dd023fb10b67c96ecc975c97dbd1d73ffb77e0454fdf5cd1e9bab42e67ef32d3/contract';
import endContract from '../../snapshots/dd023fb10b67c96ecc975c97dbd1d73ffb77e0454fdf5cd1e9bab42e67ef32d3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'InstitutionCategory',
        constraint: 'InstitutionCategory_category_check_23aa1302',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_category_check_23aa1302',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Settings',
        constraint: 'Settings_disabledCategories_check_a7c65039',
      }),
      this.addColumn({
        schema: 'public',
        table: 'Settings',
        column: col('responseCritical', 'int4', {
          notNull: true,
          default: lit(30),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Settings',
        column: col('responseHigh', 'int4', {
          notNull: true,
          default: lit(240),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Settings',
        column: col('responseLow', 'int4', {
          notNull: true,
          default: lit(4320),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Settings',
        column: col('responseMedium', 'int4', {
          notNull: true,
          default: lit(1440),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.setDefault({
        schema: 'public',
        table: 'Settings',
        column: col('responseHours', 'int4', {
          default: lit(24),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'InstitutionCategory',
        constraint: 'InstitutionCategory_category_check_8a60dc31',
        expression: sql`"category" IN ('theft', 'burglary', 'assault', 'vandalism', 'suspicious', 'traffic', 'road', 'lighting', 'water', 'fire', 'medical', 'security', 'disaster', 'noise', 'other', 'abuse')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_category_check_8a60dc31',
        expression: sql`"category" IN ('theft', 'burglary', 'assault', 'vandalism', 'suspicious', 'traffic', 'road', 'lighting', 'water', 'fire', 'medical', 'security', 'disaster', 'noise', 'other', 'abuse')`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Settings',
        constraint: 'Settings_disabledCategories_check_3d1975d0',
        expression: sql`array_remove("disabledCategories", NULL) <@ '{"theft","burglary","assault","vandalism","suspicious","traffic","road","lighting","water","fire","medical","security","disaster","noise","other","abuse"}'`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Settings',
        constraint: 'settings_response_targets_positive_35528c36',
        expression: sql`"responseCritical" > 0 AND "responseHigh" > 0 AND "responseMedium" > 0 AND "responseLow" > 0`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
