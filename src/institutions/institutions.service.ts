import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { AuthorizationService } from '@nestjs/authorization';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { changed, changesBetween, type AuditField } from '../audit/audit-changes.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { located } from '../common/place.dto.js';
import { asOptionalText, storeOptionalText } from '../common/text.js';
import { CATEGORY_IDS, DISTRICTS } from '../domain/catalog.js';
import { msg, type Text } from '../domain/text.js';
import type { CategoryId } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService, type NotificationInput } from '../notifications/notifications.service.js';
import type { Tx } from '../prisma/db.js';
import { toPersonDto, toUserDto } from '../users/users.mapper.js';
import { temporaryPassword } from '../users/passwords.js';
import { accountChanges } from '../users/user-changes.js';
import type { UserRow } from '../users/users.repository.js';
import type { CreatedUserDto, UserDto } from '../users/users.dto.js';
import { UsersService } from '../users/users.service.js';
import type {
  InstitutionDetailsDto,
  InstitutionDto,
  InstitutionFiguresDto,
  InstitutionInputDto,
  LeaderChoiceDto,
  NewStaffDto,
  SavedInstitutionDto,
  StaffMemberDto,
  StaffPatchDto,
} from './institutions.dto.js';
import { InstitutionPolicy } from './institution.policy.js';
import { InstitutionsRepository, type Institution, type InstitutionRow } from './institutions.repository.js';

// Every type in catalog order, the ones administrators added included (filled in place).
const CATALOG_ORDER = CATEGORY_IDS;
const pageOf = (inst: { id: string }) => `/admin/institutions/${inst.id}`;

/**
 * A job title makes someone's replies look official ("Minister", "Police commander"): only administrators set one.
 */
function assertMaySetTitle(actor: AuthUser, title: string | null | undefined) {
  if (title !== undefined && actor.role !== 'admin') throw new ForbiddenException('Only an administrator sets job titles');
}

/** An institution's details, as the system logs show them. */
const INSTITUTION_FIELDS: AuditField<InstitutionRow>[] = [
  { field: 'Name', value: (i) => i.name },
  { field: 'Short name', value: (i) => i.shortName },
  { field: 'Description', value: (i) => i.description, kind: 'words' },
  { field: 'Phone number', value: (i) => i.phone },
  { field: 'Email', value: (i) => i.email },
  { field: 'Address', value: (i) => i.address, kind: 'words' },
  { field: 'Website', value: (i) => i.website },
  { field: 'Logo', value: (i) => i.logo, kind: 'image' },
  { field: 'Cover photo', value: (i) => i.cover, kind: 'image' },
];

export function toInstitutionDto(i: Institution): InstitutionDto {
  return {
    id: i.id,
    name: i.name,
    shortName: i.shortName,
    description: i.description,
    categories: i.categories,
    phone: i.phone,
    email: i.email,
    address: i.address,
    website: i.website ?? undefined,
    coverage: [...i.coverage],
    cover: i.cover ?? undefined,
    logo: i.logo ?? undefined,
    leaderId: i.leaderId ?? undefined,
    staff: i.staff,
  };
}

/** A new leader account, prepared before the transaction: hashing a password takes a while. */
interface PreparedLeader {
  choice: LeaderChoiceDto | null | undefined;
  passwordHash?: string;
  temporaryPassword?: string;
}

/** Work done in a transaction: notifications go out with it, and the created leader is returned. */
interface Changes {
  notifications: NotificationInput[];
  createdLeader?: UserRow;
}

@Injectable()
export class InstitutionsService {
  constructor(
    private readonly db: Database,
    private readonly institutions: InstitutionsRepository,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly authorization: AuthorizationService,
    private readonly cache: CacheService,
    private readonly media: MediaService,
    private readonly people: UsersService,
  ) {}

  async list(): Promise<InstitutionDto[]> {
    return (await this.institutions.all()).map(toInstitutionDto);
  }

  /**
   * Every institution's work in numbers. An institution's open reports are those of its types plus any handed
   * to it, as on its own list; its resolved ones only those its team had: a report a local leader fixed is the
   * leader's work, not the institution's. Reports are counted in groups (type × institution × status), so this is three
   * small queries whatever the number of reports; cached for a minute.
   */
  figures(): Promise<InstitutionFiguresDto> {
    return this.cache.remember('reports', ['institution-figures'], async () => {
      const orm = this.db.orm;
      const since = new Date(Date.now() - 30 * 24 * 3_600_000);
      const [all, open, resolved] = await Promise.all([
        this.institutions.all(),
        orm.Report.where((r) => or(r.status.eq('received'), r.status.eq('in_progress')))
          .groupBy('category', 'institutionId', 'status')
          .aggregate((a) => ({ count: a.count() })),
        orm.Report.where((r) => r.resolvedAt.gte(since))
          .groupBy('category', 'institutionId')
          .aggregate((a) => ({ count: a.count() })),
      ]);
      const [leaders, requests] = await Promise.all([
        orm.User.where((u) => u.id.in(all.map((i) => i.leaderId).filter((id): id is string => !!id))).all(),
        orm.Message.select('id', 'followUpInstitutionId', 'toUserId').where((m) => and(m.followUpBatch.isNotNull(), m.followUpInstitutionId.isNotNull())).all(),
      ]);
      // A request is answered once the office asked writes back.
      const replies = requests.length
        ? await orm.MessageReply.select('messageId', 'fromId')
            .where((r) => r.messageId.in(requests.map((m) => m.id)))
            .all()
        : [];
      const askedOf = new Map(requests.map((m) => [m.id, m.toUserId]));
      const answered = new Set(replies.filter((r) => askedOf.get(r.messageId) === r.fromId).map((r) => r.messageId));
      const leaderById = new Map(leaders.map((u) => [u.id, u]));
      const ofTypes = new Set(all.flatMap((i) => i.categories));
      const theirs = (inst: Institution) => (g: { category: string; institutionId: string | null }) => g.institutionId === inst.id || inst.categories.includes(g.category as CategoryId);
      const sum = <T extends { count: number | bigint }>(rows: T[]) => rows.reduce((n, g) => n + Number(g.count), 0);
      const handedOpen = open.filter((g) => g.institutionId);
      return {
        // Active staff, as each institution counts them.
        staff: all.reduce((n, inst) => n + inst.staff, 0),
        open: sum(open.filter((g) => ofTypes.has(g.category as CategoryId))),
        handed: sum(handedOpen),
        notStarted: sum(handedOpen.filter((g) => g.status === 'received')),
        institutions: all.map((inst) => {
          const mine = open.filter(theirs(inst));
          const leader = inst.leaderId ? leaderById.get(inst.leaderId) : undefined;
          return {
            id: inst.id,
            open: sum(mine),
            handed: sum(mine.filter((g) => g.institutionId === inst.id)),
            resolved: sum(resolved.filter((g) => g.institutionId === inst.id)),
            team: inst.staff,
            asked: requests.filter((m) => m.followUpInstitutionId === inst.id).length,
            waiting: requests.filter((m) => m.followUpInstitutionId === inst.id && !answered.has(m.id)).length,
            leader: leader ? toPersonDto(leader) : undefined,
          };
        }),
      };
    }, 60_000);
  }

  async get(id: string): Promise<InstitutionDto> {
    return toInstitutionDto(await this.require(id));
  }

  async staff(actor: AuthUser, id: string): Promise<StaffMemberDto[]> {
    const inst = await this.require(id);
    await this.authorization.authorize(InstitutionPolicy, 'viewStaff', actor, inst);
    const orm = this.db.orm;
    const rows = await orm.User.where({ institutionId: id, role: 'institution' }).orderBy([(u) => u.name.asc(), (u) => u.id.asc()]).all();
    const ids = rows.map((u) => u.id);
    const now = Date.now();
    const recent = new Date(now - 30 * 24 * 3_600_000);
    const earlier = new Date(now - 60 * 24 * 3_600_000);
    // What each member did on reports, counted per person: all time, the last 30 days and the 30 before.
    const steps = (from?: Date, to?: Date) =>
      ids.length === 0
        ? Promise.resolve(new Map<string, number>())
        : orm.ReportEvent.where((e) => and(e.byId.in(ids), e.kind.notIn(['created'])))
            .with((q) => !!from && q.where((e) => e.at.gte(from!)))
            .with((q) => !!to && q.where((e) => e.at.lt(to!)))
            .groupBy('byId')
            .aggregate((a) => ({ count: a.count() }))
            .then((groups) => new Map(groups.map((g) => [g.byId ?? '', Number(g.count)])));
    const [all, last30, before30, assigned] = await Promise.all([
      steps(),
      steps(recent),
      steps(earlier, recent),
      ids.length === 0
        ? new Map<string, number>()
        : orm.Report.where((r) => r.assigneeId.in(ids))
            .groupBy('assigneeId')
            .aggregate((a) => ({ count: a.count() }))
            .then((groups) => new Map(groups.map((g) => [g.assigneeId ?? '', Number(g.count)]))),
    ]);
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      title: asOptionalText(u.title),
      phone: u.phone,
      email: u.email ?? '',
      status: u.status,
      isLeader: inst.leaderId === u.id,
      joinedAt: u.joinedAt.toISOString(),
      actions: all.get(u.id) ?? 0,
      recentActions: last30.get(u.id) ?? 0,
      earlierActions: before30.get(u.id) ?? 0,
      assigned: assigned.get(u.id) ?? 0,
    }));
  }

  /** Its leader adds someone to the team: an institution account, with a one-time password returned once. */
  async addStaff(actor: AuthUser, id: string, input: NewStaffDto): Promise<CreatedUserDto> {
    const inst = await this.require(id);
    await this.authorization.authorize(InstitutionPolicy, 'manageStaff', actor, inst);
    assertMaySetTitle(actor, input.title);
    const created = await this.people.create(actor, { ...input, role: 'institution', institutionId: id });
    await this.cache.invalidate('institutions', 'reports');
    return created;
  }

  /**
   * Its leader corrects a team member's name or phone, or suspends and reinstates them; administrators also set
   * their job title. The leader's own account is changed by an administrator.
   */
  async editStaff(actor: AuthUser, id: string, userId: string, patch: StaffPatchDto): Promise<UserDto> {
    const inst = await this.require(id);
    await this.authorization.authorize(InstitutionPolicy, 'manageStaff', actor, inst);
    await this.requireMember(id, userId);
    assertMaySetTitle(actor, patch.title);
    if (patch.status && inst.leaderId === userId) throw new BadRequestException('An administrator changes who leads the institution');
    let updated: UserDto | undefined;
    if (patch.name !== undefined || patch.phone !== undefined || patch.title !== undefined) {
      updated = await this.people.update(actor, userId, { name: patch.name, phone: patch.phone, title: patch.title });
    }
    if (patch.status) updated = await this.people.setStatus(actor, userId, patch.status);
    return updated ?? this.people.get(userId);
  }

  /**
   * Its leader takes someone off the team. The account stays, as a resident's: their reports and comments
   * keep their name, and they lose the institution's reports and inbox. The leader is changed by an
   * administrator, never removed here.
   */
  async removeStaff(actor: AuthUser, id: string, userId: string): Promise<void> {
    const inst = await this.require(id);
    await this.authorization.authorize(InstitutionPolicy, 'manageStaff', actor, inst);
    await this.requireMember(id, userId);
    if (inst.leaderId === userId) throw new BadRequestException('An administrator changes who leads the institution');
    await this.people.update(actor, userId, { role: 'resident', institutionId: null });
  }

  private async requireMember(institutionId: string, userId: string) {
    const member = await this.db.orm.User.first({ id: userId, institutionId, role: 'institution' });
    if (!member) throw new NotFoundException('No one on this team has that id');
    return member;
  }

  /** Adds an institution with its report types and leader. */
  async create(actor: AuthUser, input: InstitutionInputDto): Promise<SavedInstitutionDto> {
    await this.media.assertUsable(actor, [input.cover, input.logo]);
    const leader = await this.prepareLeader(input.leader);
    const { id, changes } = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const changes: Changes = { notifications: [] };
      const row = await orm.Institution.create({
        name: input.name.trim(),
        shortName: input.shortName.trim(),
        description: input.description.trim(),
        phone: input.phone.trim(),
        email: input.email.trim().toLowerCase(),
        address: input.address.trim(),
        website: input.website?.trim() || null,
        coverage: DISTRICTS,
        cover: input.cover ?? null,
        logo: input.logo ?? null,
      });
      await this.audit.record(
        { actorId: actor.id, area: 'settings', action: msg('Added an institution'), target: row.name, href: pageOf(row), changes: changesBetween(INSTITUTION_FIELDS, null, row) },
        orm,
      );
      await this.applyLeader(tx, actor, row, leader, changes);
      // Its leader hears once, from the leader change, rather than once per report type.
      await this.assignTypes(tx, actor, row, [], input.categories, false, changes);
      await this.notifications.send(changes.notifications, actor.id, tx);
      return { id: row.id, changes };
    });
    return this.saved(id, changes, leader);
  }

  /** Changes an institution's details, report types and leader. */
  async edit(actor: AuthUser, id: string, input: InstitutionInputDto): Promise<SavedInstitutionDto> {
    await this.require(id);
    await this.media.assertUsable(actor, [input.cover, input.logo]);
    const leader = await this.prepareLeader(input.leader);
    const changes = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const changes: Changes = { notifications: [] };
      const current = await this.institutions.findById(id, orm);
      if (!current) throw new NotFoundException('Institution not found');
      const details = {
        name: input.name.trim(),
        shortName: input.shortName.trim(),
        description: input.description.trim(),
        phone: input.phone.trim(),
        email: input.email.trim().toLowerCase(),
        address: input.address.trim(),
        // Left out when editing: kept.
        website: input.website === undefined ? current.website : input.website?.trim() || null,
        cover: input.cover ?? null,
        logo: input.logo ?? null,
      };
      if ((Object.keys(details) as (keyof typeof details)[]).some((k) => details[k] !== current[k])) {
        await orm.Institution.where({ id }).updateFirst(details);
        await this.audit.record(
          {
            actorId: actor.id,
            area: 'settings',
            action: msg("Updated an institution's details"),
            target: details.name,
            href: pageOf(current),
            changes: changesBetween(INSTITUTION_FIELDS, current, { ...current, ...details }),
          },
          orm,
        );
      }
      await this.assignTypes(tx, actor, current, current.categories, input.categories, true, changes);
      await this.applyLeader(tx, actor, { ...current, ...details }, leader, changes);
      await this.notifications.send(changes.notifications, actor.id, tx);
      return changes;
    });
    return this.saved(id, changes, leader);
  }

  /** An institution's staff keep its contact details and description up to date. */
  async updateDetails(actor: AuthUser, id: string, patch: InstitutionDetailsDto): Promise<InstitutionDto> {
    const inst = await this.require(id);
    await this.authorization.authorize(InstitutionPolicy, 'editDetails', actor, inst);
    const details = {
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
      ...(patch.email !== undefined ? { email: patch.email.trim().toLowerCase() } : {}),
      ...(patch.address !== undefined ? { address: patch.address.trim() } : {}),
      ...(patch.website !== undefined ? { website: patch.website?.trim() || null } : {}),
    };
    if (Object.keys(details).length === 0) return toInstitutionDto(inst);
    await this.db.transaction(async (tx) => {
      await tx.orm.public.Institution.where({ id }).updateFirst(details);
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'settings',
          action: msg("Updated an institution's details"),
          target: inst.name,
          href: pageOf(inst),
          changes: changesBetween(INSTITUTION_FIELDS, inst, { ...inst, ...details }),
        },
        tx.orm.public,
      );
    });
    await this.cache.invalidate('institutions');
    return this.get(id);
  }

  /**
   * Puts one report type in an institution's charge, or back with local leaders (null), as editing the
   * institution's types would: staff on both sides are told, and reports already handed over stay where they are.
   */
  async setInCharge(actor: AuthUser, category: CategoryId, institutionId: string | null): Promise<void> {
    const owner = await this.institutions.inChargeOf(category);
    if ((owner?.id ?? null) === institutionId) return;
    await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const changes: Changes = { notifications: [] };
      if (institutionId) {
        const inst = await this.institutions.findById(institutionId, orm);
        if (!inst) throw new NotFoundException('Institution not found');
        await this.assignTypes(tx, actor, inst, inst.categories, [...inst.categories, category], true, changes);
      } else if (owner) {
        const inst = await this.institutions.findById(owner.id, orm);
        if (inst) await this.assignTypes(tx, actor, inst, inst.categories, inst.categories.filter((c) => c !== category), true, changes);
      }
      await this.notifications.send(changes.notifications, actor.id, tx);
    });
    await this.cache.invalidate('institutions', 'reports');
  }

  private async require(id: string): Promise<Institution> {
    const inst = await this.institutions.findById(id);
    if (!inst) throw new NotFoundException('Institution not found');
    return inst;
  }

  private async saved(id: string, changes: Changes, leader: PreparedLeader): Promise<SavedInstitutionDto> {
    // Report types and leaders decide who sees which reports, and accounts changed institution.
    await this.cache.invalidate('institutions', 'users', 'reports');
    return {
      institution: await this.get(id),
      createdLeader: changes.createdLeader ? toUserDto(changes.createdLeader) : undefined,
      temporaryPassword: changes.createdLeader ? leader.temporaryPassword : undefined,
    };
  }

  private async prepareLeader(choice: LeaderChoiceDto | null | undefined): Promise<PreparedLeader> {
    if (!choice?.newUser) return { choice };
    if (choice.userId) throw new BadRequestException('Give leader.userId or leader.newUser, not both');
    const email = choice.newUser.email.trim().toLowerCase();
    if (await this.db.orm.User.where({ email }).first()) throw new ConflictException('An account already uses this email');
    const password = temporaryPassword();
    return { choice, temporaryPassword: password, passwordHash: await this.hasher.hash(password) };
  }

  /**
   * Puts an institution in charge of exactly these report types. A type has
   * one institution in charge, so a type taken from another institution
   * leaves it, and a type dropped goes back to local leaders. Staff on both
   * sides are told; tellOwn: false skips the institution's own staff (a new
   * one). Reports already handed to an institution stay with it.
   */
  private async assignTypes(tx: Tx, actor: AuthUser, inst: InstitutionRow, current: CategoryId[], next: CategoryId[], tellOwn: boolean, changes: Changes) {
    const orm = tx.orm.public;
    const gained = CATALOG_ORDER.filter((c) => next.includes(c) && !current.includes(c));
    const dropped = CATALOG_ORDER.filter((c) => current.includes(c) && !next.includes(c));
    if (gained.length === 0 && dropped.length === 0) return;
    const owners = gained.length ? await orm.InstitutionCategory.where((c) => c.category.in(gained)).all() : [];
    const others = new Map<string, InstitutionRow>();
    for (const o of owners) {
      if (o.institutionId !== inst.id && !others.has(o.institutionId)) {
        const row = await orm.Institution.first({ id: o.institutionId });
        if (row) others.set(row.id, row);
      }
    }
    const staffCache = new Map<string, string[]>();
    const tell = async (institutionId: string, title: Text, body: Text, href: string) => {
      if (!staffCache.has(institutionId)) staffCache.set(institutionId, await this.institutions.staffIds(institutionId, orm));
      for (const userId of staffCache.get(institutionId)!) changes.notifications.push({ userId, kind: 'system', title, body, href });
    };
    const kept = msg('Reports of this type already handed to you stay with you.');
    for (const category of gained) {
      const from = others.get(owners.find((o) => o.category === category)?.institutionId ?? '');
      if (from) await tell(from.id, msg('{category} reports now go to {name}', { category, name: inst.shortName }), kept, '/institution');
      if (tellOwn) {
        await tell(inst.id, msg('{category} reports now come to you', { category }), msg('You follow every report of this type, from the cell office up to the national level.'), '/institution/reports');
      }
      await orm.InstitutionCategory.upsert({ create: { category, institutionId: inst.id }, update: { institutionId: inst.id } });
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'settings',
          action: msg('Changed who handles a report type'),
          target: msg('{category}', { category }),
          href: pageOf(inst),
          detail: from ? msg('From {from} to {to}', { from: from.shortName, to: inst.shortName }) : msg('From local leaders to {to}', { to: inst.shortName }),
          changes: [changed('Handled by', from ? from.shortName : msg('Local leaders'), inst.shortName)],
        },
        orm,
      );
    }
    for (const category of dropped) {
      if (tellOwn) await tell(inst.id, msg('{category} reports now stay with local leaders', { category }), kept, '/institution');
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'settings',
          action: msg('Changed who handles a report type'),
          target: msg('{category}', { category }),
          href: pageOf(inst),
          detail: msg('From {from} to local leaders', { from: inst.shortName }),
          changes: [changed('Handled by', inst.shortName, msg('Local leaders'))],
        },
        orm,
      );
    }
    if (dropped.length) await orm.InstitutionCategory.where((c) => and(c.institutionId.eq(inst.id), c.category.in(dropped))).deleteAll();
  }

  /** Leaves the leader as is (undefined), removes them (null), names an account, or creates one. */
  private async applyLeader(tx: Tx, actor: AuthUser, inst: InstitutionRow, leader: PreparedLeader, changes: Changes) {
    const { choice } = leader;
    if (choice === undefined) return;
    if (choice === null) return this.setLeader(tx, actor, inst, null, changes);
    if (choice.userId) return this.setLeader(tx, actor, inst, choice.userId, changes);
    const input = choice.newUser!;
    const orm = tx.orm.public;
    const user = await orm.User.create({
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      passwordHash: leader.passwordHash!,
      role: 'institution',
      status: 'active',
      institutionId: inst.id,
      leaderLevel: null,
      title: storeOptionalText(input.title?.trim()),
      ...located(input.place),
    });
    changes.createdLeader = user;
    await this.audit.record(
      { actorId: actor.id, area: 'people', action: msg('Added an account'), target: user.name, href: '/admin/users', detail: msg('{role}', { role: 'institution' }), changes: await accountChanges(orm, null, user) },
      orm,
    );
    await this.setLeader(tx, actor, inst, user.id, changes);
  }

  /** Names an institution's leader, moving them to it if they work for another institution. null: no leader. */
  private async setLeader(tx: Tx, actor: AuthUser, inst: InstitutionRow, userId: string | null, changes: Changes) {
    const orm = tx.orm.public;
    const current = await orm.Institution.select('leaderId').where({ id: inst.id }).first();
    if ((current?.leaderId ?? null) === userId) return;
    const previous = current?.leaderId ? ((await orm.User.select('name').where({ id: current.leaderId }).first())?.name ?? null) : null;
    if (!userId) {
      await orm.Institution.where({ id: inst.id }).updateFirst({ leaderId: null });
      await this.audit.record(
        { actorId: actor.id, area: 'people', action: msg("Removed an institution's leader"), target: inst.name, href: pageOf(inst), changes: [changed('Leader', previous, null)] },
        orm,
      );
      return;
    }
    const user = await orm.User.where({ id: userId, role: 'institution' }).first();
    if (!user) throw new BadRequestException('The leader must be an institution account (role "institution")');
    const from = user.institutionId && user.institutionId !== inst.id ? await orm.Institution.first({ id: user.institutionId }) : null;
    // One person leads one institution.
    await orm.Institution.where((i) => and(i.leaderId.eq(user.id), i.id.neq(inst.id))).updateAll({ leaderId: null });
    if (user.institutionId !== inst.id) {
      await orm.User.where({ id: user.id }).updateFirst({ institutionId: inst.id });
      // Open reports they had at the institution they left go back to that team.
      await orm.Report.where((r) => and(r.assigneeId.eq(user.id), r.institutionId.neq(inst.id), or(r.status.eq('received'), r.status.eq('in_progress')))).updateAll({ assigneeId: null });
    }
    await orm.Institution.where({ id: inst.id }).updateFirst({ leaderId: user.id });
    changes.notifications.push({
      userId: user.id,
      kind: 'system',
      title: msg('You now lead {name} on the platform', { name: inst.name }),
      body: msg('Leaders and administrators reach {name} through you.', { name: inst.shortName }),
      href: '/institution',
    });
    await this.audit.record(
      {
        actorId: actor.id,
        area: 'people',
        action: msg("Named an institution's leader"),
        target: user.name,
        href: pageOf(inst),
        detail: from ? msg('{to}, moved from {from}', { to: inst.shortName, from: from.shortName }) : inst.name,
        changes: [changed('Leader', previous, user.name), ...(from ? [changed('Institution', from.name, inst.name)] : [])],
      },
      orm,
    );
  }
}
