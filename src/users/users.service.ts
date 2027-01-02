import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { temporaryPassword } from './passwords.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { located } from '../common/place.dto.js';
import { storeOptionalText } from '../common/text.js';
import { ROLE_MAP } from '../domain/catalog.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import { ModerationService } from '../moderation/moderation.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { Orm } from '../prisma/db.js';
import { accountChanges } from './user-changes.js';
import type { CreatedUserDto, CreateUserDto, UpdateUserDto, UserDto, UserFiguresDto, UserListItemDto, UsersQueryDto, UserStatusCountsDto } from './users.dto.js';
import { toUserDto } from './users.mapper.js';
import { UsersRepository, type UserRow } from './users.repository.js';

/** Accounts, as administrators manage them. */
@Injectable()
export class UsersService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly cache: CacheService,
  ) {}

  async list(query: UsersQueryDto): Promise<Page<UserListItemDto>> {
    const filtered = () => this.matching(query);
    const { offset, limit } = pageWindow(query);
    const order = query.sort ?? 'name';
    const [rows, totals] = await Promise.all([
      filtered()
        .orderBy(
          order === 'name' || order === 'name_desc'
            ? [(u) => (order === 'name' ? u.name.asc() : u.name.desc()), (u) => u.id.asc()]
            : [(u) => (order === 'newest' ? u.joinedAt.desc() : u.joinedAt.asc()), (u) => u.id.asc()],
        )
        .offset(offset)
        .limit(limit)
        .all(),
      filtered().aggregate((a) => ({ count: a.count() })),
    ]);
    // How much each person on the page reported, in one query.
    const ids = rows.map((u) => u.id);
    const sent = ids.length
      ? await this.db.orm.Report.where((r) => r.authorId.in(ids))
          .groupBy('authorId')
          .aggregate((a) => ({ count: a.count() }))
      : [];
    const reports = new Map(sent.map((g) => [g.authorId ?? '', Number(g.count)]));
    return toPage(
      rows.map((u) => ({ ...toUserDto(u), reports: reports.get(u.id) ?? 0 })),
      totals.count,
      query,
    );
  }

  /** Accounts matching the list's filters, other than standing, by standing: for the list's tabs. */
  statusCounts(query: UsersQueryDto): Promise<UserStatusCountsDto> {
    const { status: _status, page: _page, pageSize: _size, sort: _sort, ...rest } = query;
    return this.cache.remember('users', ['status-counts', JSON.stringify(rest)], async () => {
      const counts: UserStatusCountsDto = { all: 0, active: 0, suspended: 0 };
      for (const g of await this.matching(rest).groupBy('status').aggregate((a) => ({ count: a.count() }))) counts[g.status] = Number(g.count);
      counts.all = counts.active + counts.suspended;
      return counts;
    }, 30_000);
  }

  /** The accounts page's headline figures. */
  figures(): Promise<UserFiguresDto> {
    return this.cache.remember('users', ['figures', 'v2'], async () => {
      const since = new Date(Date.now() - 30 * 86_400_000);
      const orm = this.db.orm;
      const [roles, statuses, joined, warnings, digest] = await Promise.all([
        orm.User.groupBy('role').aggregate((a) => ({ count: a.count() })),
        orm.User.groupBy('status').aggregate((a) => ({ count: a.count() })),
        orm.User.where((u) => u.joinedAt.gte(since)).aggregate((a) => ({ count: a.count() })),
        orm.ModAction.where((m) => and(m.action.eq('warned'), m.at.gte(since))).aggregate((a) => ({ count: a.count() })),
        orm.User.where({ status: 'active', prefWeeklyDigest: true }).aggregate((a) => ({ count: a.count() })),
      ]);
      const byRole = new Map(roles.map((g) => [g.role, Number(g.count)]));
      return {
        accounts: roles.reduce((sum, g) => sum + Number(g.count), 0),
        joined: Number(joined.count),
        residents: byRole.get('resident') ?? 0,
        suspended: Number(statuses.find((g) => g.status === 'suspended')?.count ?? 0),
        warnings: Number(warnings.count),
        digest: Number(digest.count),
      };
    }, 60_000);
  }

  /** Accounts matching the list's filters. */
  private matching(query: Omit<UsersQueryDto, 'page' | 'pageSize'>) {
    const { role, status, leaderLevel, institutionId, province, district, sector, cell } = query;
    const search = query.search?.trim();
    const since = query.since ? new Date(query.since) : undefined;
    const until = query.until ? new Date(query.until) : undefined;
    return this.db.orm.User.with((q) => role !== undefined && q.where({ role }))
      .with((q) => status !== undefined && q.where({ status }))
      .with((q) => leaderLevel !== undefined && q.where({ leaderLevel }))
      .with((q) => institutionId !== undefined && q.where({ institutionId }))
      .with((q) => province !== undefined && q.where({ province }))
      .with((q) => district !== undefined && q.where({ district }))
      .with((q) => sector !== undefined && q.where({ sector }))
      .with((q) => cell !== undefined && q.where({ cell }))
      .with((q) => !!since && q.where((u) => u.joinedAt.gte(since!)))
      .with((q) => !!until && q.where((u) => u.joinedAt.lt(until!)))
      .with((q) => !!search && q.where((u) => or(u.name.ilike(`%${search}%`), u.email.ilike(`%${search}%`), u.phone.ilike(`%${search}%`))));
  }

  async get(id: string): Promise<UserDto> {
    return toUserDto(await this.require(id));
  }

  async create(actor: AuthUser, input: CreateUserDto): Promise<CreatedUserDto> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.findByEmail(email)) throw new ConflictException('Another account uses this email');
    const role = await this.roleFields(input.role, input.leaderLevel, input.institutionId);
    const temporary = input.password ? undefined : temporaryPassword();
    const passwordHash = await this.hasher.hash(input.password ?? temporary!);
    const user = await this.db.transaction(async (tx) => {
      const row = await this.users.create(
        {
          name: input.name.trim(),
          email,
          phone: input.phone.trim(),
          passwordHash,
          status: 'active',
          ...located(input.place),
          title: storeOptionalText(input.title?.trim()),
          ...role,
        },
        tx.orm.public,
      );
      await this.audit.record(
        { actorId: actor.id, area: 'people', action: msg('Added an account'), target: row.name, href: '/admin/users', detail: msg('{role}', { role: row.role }), changes: await accountChanges(tx.orm.public, null, row) },
        tx.orm.public,
      );
      return row;
    });
    await this.cache.invalidate('users', 'institutions');
    return { user: toUserDto(user), temporaryPassword: temporary };
  }

  async update(actor: AuthUser, id: string, patch: UpdateUserDto): Promise<UserDto> {
    const current = await this.require(id);
    const roleId = patch.role ?? current.role;
    const role = await this.roleFields(
      roleId,
      patch.leaderLevel === undefined ? (current.leaderLevel ?? undefined) : (patch.leaderLevel ?? undefined),
      patch.institutionId === undefined ? (current.institutionId ?? undefined) : (patch.institutionId ?? undefined),
    );
    if (id === actor.id && roleId !== 'admin') throw new ForbiddenException('You cannot take away your own administrator role');
    const updated = await this.db.transaction(async (tx) => {
      const row = await this.users.update(
        id,
        {
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
          ...(patch.place ? located(patch.place) : {}),
          ...(patch.title !== undefined ? { title: storeOptionalText(patch.title?.trim()) } : {}),
          ...role,
        },
        tx.orm.public,
      );
      await this.afterMembershipChange(row!, tx.orm.public);
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'people',
          action: id === actor.id ? msg('Updated their profile') : msg('Updated an account'),
          target: row!.name,
          href: '/admin/users',
          changes: await accountChanges(tx.orm.public, current, row!),
        },
        tx.orm.public,
      );
      return row!;
    });
    await this.cache.invalidate('users', 'institutions', 'reports');
    return toUserDto(updated);
  }

  async setStatus(actor: AuthUser, id: string, status: 'active' | 'suspended', reason?: string): Promise<UserDto> {
    if (id === actor.id) throw new ForbiddenException('You cannot change the status of your own account');
    const current = await this.require(id);
    if (current.status === status) return toUserDto(current);
    const updated = await this.db.transaction(async (tx) => {
      const row = (await this.users.update(id, { status }, tx.orm.public))!;
      const suspended = status === 'suspended';
      await this.moderation.log({ actor, action: suspended ? 'suspended' : 'reinstated', targetLabel: row.name, reason }, tx.orm.public);
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'people',
          action: suspended ? msg('Suspended an account') : msg('Reinstated an account'),
          target: row.name,
          href: '/admin/users',
          detail: reason,
          changes: await accountChanges(tx.orm.public, current, row),
        },
        tx.orm.public,
      );
      return row;
    });
    await this.cache.invalidate('users', 'institutions');
    // A suspended person is signed out everywhere; their access token stops at its next request.
    if (status === 'suspended') await this.tokens.revokeAll(id);
    return toUserDto(updated);
  }

  async warn(actor: AuthUser, id: string, reason: string): Promise<void> {
    const user = await this.require(id);
    await this.db.transaction(async (tx) => {
      await this.notifications.send([{ userId: user.id, kind: 'moderation', title: msg('An administrator sent you a warning'), body: reason, href: ROLE_MAP[user.role].home }], actor.id, tx);
      await this.moderation.log({ actor, action: 'warned', targetLabel: user.name, reason }, tx.orm.public);
      await this.audit.record({ actorId: actor.id, area: 'moderation', action: msg('Warned a user'), target: user.name, href: '/admin/users', detail: reason }, tx.orm.public);
    });
    await this.cache.invalidate('users');
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    if (id === actor.id) throw new ForbiddenException('You cannot remove your own account');
    const user = await this.require(id);
    await this.db.transaction(async (tx) => {
      // Their reports, comments and messages stay, shown as by a former member; what they led or were assigned is released.
      // The system logs keep their name on what they did.
      await this.audit.keepName(id, user.name, tx.orm.public);
      const changes = await accountChanges(tx.orm.public, user, null);
      await this.users.delete(id, tx.orm.public);
      await this.audit.record({ actorId: actor.id, area: 'people', action: msg('Removed an account'), target: user.name, detail: msg('{role}', { role: user.role }), changes }, tx.orm.public);
    });
    await this.cache.invalidate('users', 'institutions', 'reports');
  }

  private async require(id: string): Promise<UserRow> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('Account not found');
    return user;
  }

  /** The role and what goes with it: a leader leads a unit at a level, institution staff work for an institution. */
  private async roleFields(role: UserRow['role'], leaderLevel?: UserRow['leaderLevel'], institutionId?: string | null) {
    if (role === 'leader' && !leaderLevel) throw new BadRequestException('A leader needs leaderLevel: the level of the unit they lead');
    if (role === 'institution') {
      if (!institutionId) throw new BadRequestException('Institution staff need institutionId');
      if (!(await this.db.orm.Institution.first({ id: institutionId }))) throw new BadRequestException('No institution has that id');
    }
    return {
      role,
      leaderLevel: role === 'leader' ? leaderLevel! : null,
      institutionId: role === 'institution' ? institutionId! : null,
    };
  }

  /**
   * Someone who leaves an institution, or stops being its staff, no longer
   * leads it, and the open reports they had there go back to the team.
   */
  private async afterMembershipChange(user: UserRow, orm: Orm) {
    const stillStaff = user.role === 'institution' ? user.institutionId : null;
    await orm.Institution.where((i) => and(i.leaderId.eq(user.id), stillStaff ? i.id.neq(stillStaff) : i.id.isNotNull())).updateAll({ leaderId: null });
    await orm.Report.where((r) =>
      and(r.assigneeId.eq(user.id), stillStaff ? r.institutionId.neq(stillStaff) : r.id.isNotNull(), or(r.status.eq('received'), r.status.eq('in_progress'))),
    ).updateAll({ assigneeId: null });
  }
}

