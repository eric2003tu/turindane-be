#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b408d0e3bcf531c5360e5ff6f06713fb2c33862af8fe3dce088933740b0c21d5/contract';
import endContract from '../../snapshots/b408d0e3bcf531c5360e5ff6f06713fb2c33862af8fe3dce088933740b0c21d5/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/dd023fb10b67c96ecc975c97dbd1d73ffb77e0454fdf5cd1e9bab42e67ef32d3/contract';
import startContract from '../../snapshots/dd023fb10b67c96ecc975c97dbd1d73ffb77e0454fdf5cd1e9bab42e67ef32d3/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'InstitutionCategory',
        constraint: 'InstitutionCategory_category_check_8a60dc31',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Report',
        constraint: 'Report_category_check_8a60dc31',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Settings',
        constraint: 'Settings_disabledCategories_check_3d1975d0',
      }),
      this.createTable({
        schema: 'public',
        table: 'ReportType',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('description', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('descriptionFr', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('descriptionRw', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('group', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('icon', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('labelFr', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('labelRw', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sensitive', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('urgent', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('report_type_id_format_f6eafc9e', sql`"id" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Institution',
        column: col('website', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
