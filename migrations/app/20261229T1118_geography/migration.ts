#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/54fd60585ca19dfe9da50ec49229719f3f0d3a3f234f76ca56dfaab515ad7387/contract';
import startContract from '../../snapshots/54fd60585ca19dfe9da50ec49229719f3f0d3a3f234f76ca56dfaab515ad7387/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5ad095ab90be18d283a9deba9704434fe2f501f0de3e2c2fb59de6df29164c40/contract';
import endContract from '../../snapshots/5ad095ab90be18d283a9deba9704434fe2f501f0de3e2c2fb59de6df29164c40/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Cell',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sectorId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'District',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('provinceId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Province',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('position', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Sector',
        columns: [
          col('districtId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('mapRadius', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('mapX', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('mapY', 'float8', { notNull: true, codecRef: { codecId: 'pg/float8@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Village',
        columns: [
          col('cellId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Cell',
        constraint: 'Cell_sectorId_name_key',
        columns: ['sectorId', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'District',
        constraint: 'District_name_key',
        columns: ['name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Province',
        constraint: 'Province_name_key',
        columns: ['name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Sector',
        constraint: 'Sector_districtId_name_key',
        columns: ['districtId', 'name'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Village',
        constraint: 'Village_cellId_name_key',
        columns: ['cellId', 'name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Cell',
        index: 'Cell_sectorId_idx_3f4d4c96',
        columns: ['sectorId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'District',
        index: 'District_provinceId_idx_a419a0e2',
        columns: ['provinceId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Sector',
        index: 'Sector_districtId_idx_a3818dd3',
        columns: ['districtId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Village',
        index: 'Village_cellId_idx_8206299f',
        columns: ['cellId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Cell',
        foreignKey: {
          name: 'Cell_sectorId_fkey',
          columns: ['sectorId'],
          references: { schema: 'public', table: 'Sector', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'District',
        foreignKey: {
          name: 'District_provinceId_fkey',
          columns: ['provinceId'],
          references: { schema: 'public', table: 'Province', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Sector',
        foreignKey: {
          name: 'Sector_districtId_fkey',
          columns: ['districtId'],
          references: { schema: 'public', table: 'District', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Village',
        foreignKey: {
          name: 'Village_cellId_fkey',
          columns: ['cellId'],
          references: { schema: 'public', table: 'Cell', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
