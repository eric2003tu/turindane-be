#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/da151f4b710db920e1bbce865c6bf9ac048642e18493b56fdd82583d25df7aa9/contract';
import endContract from '../../snapshots/da151f4b710db920e1bbce865c6bf9ac048642e18493b56fdd82583d25df7aa9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e0b6c4b61ab6c36e97e72e6293dc308a1cca4a78de8316f35ff9f6b0fbf7d525/contract';
import startContract from '../../snapshots/e0b6c4b61ab6c36e97e72e6293dc308a1cca4a78de8316f35ff9f6b0fbf7d525/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'AuditEntry',
        constraint: 'AuditEntry_area_check_1105e341',
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('actorName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('changes', 'json', { codecRef: { codecId: 'pg/json@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('ip', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('method', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('operation', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('path', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('statusCode', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'AuditEntry',
        column: col('userAgent', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'AuditEntry',
        constraint: 'AuditEntry_area_check_b71a6775',
        expression: sql`"area" IN ('auth', 'reports', 'people', 'alerts', 'settings', 'moderation', 'messages', 'feedback', 'system')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
