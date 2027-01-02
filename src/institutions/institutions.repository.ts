import { Injectable } from '@nestjs/common';
import type { Scalars } from '@prisma/orm-postgres/components/runtime';
import { CacheService } from '../cache/cache.service.js';
import { CATEGORY_IDS } from '../domain/catalog.js';
import type { CategoryId } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { Models } from '../prisma/contract.d.js';
import type { Orm } from '../prisma/db.js';

export type InstitutionRow = Scalars<Models.public_Institution>;

/** An institution with the report types it is in charge of, in catalog order, and how many active staff it has. */
export interface Institution extends InstitutionRow {
  categories: CategoryId[];
  staff: number;
}

// Every type in catalog order, the ones administrators added included (filled in place).
const CATALOG_ORDER = CATEGORY_IDS;

/**
 * Institutions change rarely and are read on almost every request that
 * touches a report (who is in charge of this type?), so the whole list is
 * cached as one entry and every lookup is answered from it.
 */
@Injectable()
export class InstitutionsRepository {
  constructor(
    private readonly db: Database,
    private readonly cache: CacheService,
  ) {}

  /** Every institution, by name. Pass a transaction to read what it sees instead of the cache. */
  all(orm?: Orm): Promise<Institution[]> {
    if (orm) return this.load(orm);
    return this.cache.remember('institutions', ['all'], () => this.load(this.db.orm), 10 * 60_000);
  }

  async findById(id: string, orm?: Orm): Promise<Institution | null> {
    return (await this.all(orm)).find((i) => i.id === id) ?? null;
  }

  /** The institution in charge of a report type, if one is. */
  async inChargeOf(category: CategoryId, orm?: Orm): Promise<Institution | null> {
    return (await this.all(orm)).find((i) => i.categories.includes(category)) ?? null;
  }

  /** The report types an institution is in charge of. */
  async categoriesOf(institutionId: string, orm?: Orm): Promise<CategoryId[]> {
    return (await this.findById(institutionId, orm))?.categories ?? [];
  }

  /** Ids of everyone who works for an institution. */
  async staffIds(institutionId: string, orm: Orm = this.db.orm): Promise<string[]> {
    const rows = await orm.User.select('id').where({ institutionId, role: 'institution' }).all();
    return rows.map((r) => r.id);
  }

  private async load(orm: Orm): Promise<Institution[]> {
    const [rows, links, staff] = await Promise.all([
      orm.Institution.orderBy((i) => i.name.asc()).all(),
      orm.InstitutionCategory.all(),
      orm.User.select('institutionId').where({ role: 'institution', status: 'active' }).all(),
    ]);
    const team = new Map<string, number>();
    for (const { institutionId } of staff) if (institutionId) team.set(institutionId, (team.get(institutionId) ?? 0) + 1);
    const byInstitution = new Map<string, Set<CategoryId>>();
    for (const link of links) {
      const set = byInstitution.get(link.institutionId) ?? new Set<CategoryId>();
      set.add(link.category);
      byInstitution.set(link.institutionId, set);
    }
    return rows.map((row) => {
      const mine = byInstitution.get(row.id);
      return { ...row, categories: CATALOG_ORDER.filter((c) => mine?.has(c)), staff: team.get(row.id) ?? 0 };
    });
  }
}
