import { Injectable } from '@nestjs/common';
import type { Scalars } from '@prisma/orm-postgres/components/runtime';
import { CacheService } from '../cache/cache.service.js';
import { Database } from '../database/database.service.js';
import { phoneVariants } from '../domain/phone.js';
import type { Models } from '../prisma/contract.d.js';
import type { Orm } from '../prisma/db.js';

export type UserRow = Scalars<Models.public_User>;
type UserCreate = Parameters<Orm['User']['create']>[0];
type UserUpdate = Parameters<ReturnType<Orm['User']['where']>['updateFirst']>[0];

/** Queries on accounts. Every write goes through here so cached accounts are dropped at once. */
@Injectable()
export class UsersRepository {
  constructor(
    private readonly db: Database,
    private readonly cache: CacheService,
  ) {}

  findById(id: string, orm: Orm = this.db.orm): Promise<UserRow | null> {
    return orm.User.first({ id });
  }

  findByEmail(email: string, orm: Orm = this.db.orm): Promise<UserRow | null> {
    return orm.User.where({ email: email.trim().toLowerCase() }).first();
  }

  /** Accounts whose phone is this number (+2507XXXXXXXX), in any of the forms numbers were saved in. */
  async findByPhone(phone: string, orm: Orm = this.db.orm): Promise<UserRow[]> {
    return await orm.User.where((u) => u.phone.in(phoneVariants(phone))).all();
  }

  async findMany(ids: string[], orm: Orm = this.db.orm): Promise<UserRow[]> {
    if (ids.length === 0) return [];
    return await orm.User.where((u) => u.id.in(ids)).all();
  }

  /** The account a request's token names, cached briefly; any change to accounts drops it. */
  findForRequest(id: string): Promise<UserRow | null> {
    return this.cache.remember('users', ['auth', id], () => this.findById(id), 30_000);
  }

  async staffOf(institutionId: string, orm: Orm = this.db.orm): Promise<UserRow[]> {
    return await orm.User.where({ institutionId, role: 'institution' }).orderBy((u) => u.name.asc()).all();
  }

  async admins(orm: Orm = this.db.orm): Promise<UserRow[]> {
    return await orm.User.where({ role: 'admin', status: 'active' }).all();
  }

  async create(data: UserCreate, orm: Orm = this.db.orm): Promise<UserRow> {
    const row = await orm.User.create(data);
    // Institutions carry how many staff they have.
    await this.cache.invalidate('users', 'institutions');
    return row;
  }

  async update(id: string, data: UserUpdate, orm: Orm = this.db.orm): Promise<UserRow | null> {
    const row = await orm.User.where({ id }).updateFirst(data);
    await this.cache.invalidate('users', 'institutions');
    return row;
  }

  async delete(id: string, orm: Orm = this.db.orm): Promise<void> {
    await orm.User.where({ id }).deleteFirst();
    await this.cache.invalidate('users', 'institutions');
  }
}
