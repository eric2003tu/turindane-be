import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { calendarDay, changesBetween, moment, placeText, yesNo, type AuditChange, type AuditField } from '../audit/audit-changes.js';
import { AuditService, type AuditInput } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { newId } from '../common/batch.js';
import { storeText } from '../common/text.js';
import { reportHref } from '../domain/selectors.js';
import { msg, type Text } from '../domain/text.js';
import type { NotificationKind } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { ModerationService, type ModerationInput } from '../moderation/moderation.service.js';
import { NotificationsService, type NotificationInput } from '../notifications/notifications.service.js';
import type { Orm, Tx } from '../prisma/db.js';
import { ReportPolicy } from './report.policy.js';
import { codeOf, type ReportContext, type ReportEventRow, type ReportRow } from './reports.types.js';

type ReportPatch = Partial<Omit<ReportRow, 'id' | 'number' | 'createdAt'>>;
type EventKind = ReportEventRow['kind'];

/** Abilities checked against one report (and nothing else). */
export type ReportAbility = Exclude<keyof ReportPolicy, 'before' | 'addPhotos'>;

/** The timeline's words for a status change. */
export const STATUS_LABEL: Record<ReportRow['status'], Text> = {
  received: msg('Moved back to received'),
  in_progress: msg('Work started'),
  resolved: msg('Marked as resolved'),
  closed: msg('Closed without action'),
};

/** How a report's fields read in the system logs. People and institutions are named; `names` holds them by id. */
const reportFields = (names: ReadonlyMap<string, string>): AuditField<ReportRow>[] => {
  const named = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return [
    { field: 'Title', value: (r) => r.title, kind: 'words' },
    { field: 'Description', value: (r) => r.description, kind: 'words' },
    { field: 'Category', value: (r) => msg('{category}', { category: r.category }) },
    { field: 'Priority', value: (r) => msg('{priority}', { priority: r.priority }) },
    { field: 'Status', value: (r) => msg('{status}', { status: r.status }) },
    { field: 'Place', value: placeText },
    { field: 'Address', value: (r) => r.address },
    { field: 'Anonymous', value: (r) => yesNo(r.anonymous) },
    { field: 'When it happened', value: (r) => moment(r.occurredAt) },
    { field: 'Handled at', value: (r) => msg('{level}', { level: r.level }) },
    { field: 'Community leader', value: (r) => named(r.leaderId) },
    { field: 'Institution', value: (r) => named(r.institutionId) },
    { field: 'Assigned to', value: (r) => named(r.assigneeId) },
    { field: 'Flag', value: (r) => r.flagReason, kind: 'words' },
    { field: 'Reason for closing', value: (r) => r.closedReason, kind: 'words' },
    { field: 'Shown to the public', value: (r) => yesNo(!r.hidden) },
    { field: 'Umuganda day', value: (r) => calendarDay(r.umugandaDate) },
    { field: 'Umuganda plan', value: (r) => r.umugandaNote, kind: 'words' },
    { field: 'Done during Umuganda', value: (r) => moment(r.umugandaDoneAt) },
    { field: 'Umuganda result', value: (r) => r.umugandaDoneNote, kind: 'words' },
  ];
};

/** The fields that point at people, and the one that points at an institution. */
const PERSON_FIELDS = ['leaderId', 'assigneeId'] as const;

/** "UW-3042 · Burst pipe on KG 11 Ave", as the audit log and notifications name a report. */
export const codeTitle = (r: Pick<ReportRow, 'number' | 'title'>): Text => msg('{code} · {title}', { code: codeOf(r), title: r.title });

/**
 * One change to one report, collected while the change is made and written
 * together at the end: the report's fields, its timeline, the audit log, the
 * moderation log and the notifications. Mirrors the frontend's store actions.
 */
export class ReportWork {
  readonly at = new Date();
  readonly patch: ReportPatch = {};
  /** Moves the report's updatedAt, so followers see it as news. Off for a view, a follow, a flag. */
  touch = true;
  /** The report was just submitted: the system logs list every field it has. */
  created = false;
  /** The report was deleted: the system logs list every field it had. */
  removed = false;
  readonly events: ReportEventRow[] = [];
  readonly audits: Omit<AuditInput, 'actorId'>[] = [];
  readonly moderation: Omit<ModerationInput, 'actor'>[] = [];
  readonly notifications: NotificationInput[] = [];
  private followerIds?: string[];
  /** The report as it was before the change. */
  readonly before: Readonly<ReportContext>;

  constructor(
    readonly report: ReportContext,
    /** Null when Umusanzu Wanjye makes the change on its own (a scheduled job): no one is named as doing it. */
    readonly actor: AuthUser | null,
    readonly tx: Tx,
  ) {
    this.before = { ...report };
  }

  get orm(): Orm {
    return this.tx.orm.public;
  }

  get code() {
    return codeOf(this.report);
  }

  get codeTitle(): Text {
    return codeTitle(this.report);
  }

  /** Changes fields; `report` shows the new values at once. */
  set(fields: ReportPatch) {
    Object.assign(this.patch, fields);
    Object.assign(this.report, fields);
  }

  /** A step on the report's timeline, by the person acting. */
  event(kind: EventKind, label: Text, note?: string | null) {
    this.events.push({ id: newId(), reportId: this.report.id, kind, label: storeText(label), byId: this.actor?.id ?? null, note: note?.trim() || null, at: new Date(this.at.getTime() + this.events.length) });
  }

  /**
   * An entry in the system logs about this report. The report's changed fields are added when it is saved;
   * `changes` adds what is not a field of the report, such as a comment.
   */
  audit(action: Text, detail?: Text, changes?: AuditChange[]) {
    this.audits.push({ area: 'reports', action, target: this.codeTitle, href: `/admin/reports/${this.report.id}`, detail, changes });
  }

  /** An entry in another area of the audit log (moderation). */
  auditAs(entry: Omit<AuditInput, 'actorId'>) {
    this.audits.push(entry);
  }

  /** Recorded only when the person acting is an administrator, as in the frontend. */
  logModeration(entry: Omit<ModerationInput, 'actor'>) {
    this.moderation.push(entry);
  }

  /** Tells someone about the report; the link opens it in their own workspace. */
  notify(userId: string | null | undefined, title: Text, body: Text, kind: NotificationKind = 'report') {
    this.notifications.push({ userId, title, body, kind, href: (role) => reportHref(role, this.report.id) });
  }

  notifyAll(userIds: (string | null | undefined)[], title: Text, body: Text, kind: NotificationKind = 'report') {
    for (const id of userIds) this.notify(id, title, body, kind);
  }

  /** Tells everyone following the report, except the reporter, who is told separately. */
  async notifyFollowers(title: Text, body: Text, kind: NotificationKind = 'report') {
    for (const id of await this.followers()) if (id !== this.report.authorId) this.notify(id, title, body, kind);
  }

  async followers(): Promise<string[]> {
    this.followerIds ??= (await this.orm.ReportFollower.select('userId').where({ reportId: this.report.id }).all()).map((f) => f.userId);
    return this.followerIds;
  }
}

/**
 * Runs changes to reports. Each change happens in one transaction that holds
 * the report's row, so two people acting on the same report at once take
 * turns instead of overwriting each other.
 */
@Injectable()
export class ReportWorkflow {
  constructor(
    private readonly db: Database,
    private readonly institutions: InstitutionsRepository,
    private readonly authorization: AuthorizationService,
    private readonly audit: AuditService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly cache: CacheService,
  ) {}

  /** A report with the institution in charge of its type. */
  async withContext(row: ReportRow): Promise<ReportContext> {
    return { ...row, inChargeId: (await this.institutions.inChargeOf(row.category))?.id ?? null };
  }

  /** The report, or a 404 when it doesn't exist or the person may not see it (a hidden one). */
  async load(actor: AuthUser, id: string, orm: Orm = this.db.orm, lock = false): Promise<ReportContext> {
    const query = orm.Report.where({ id });
    const row = await (lock ? query.forNoKeyUpdate().first() : query.first());
    if (!row) throw new NotFoundException('Report not found');
    const report = await this.withContext(row);
    if (!(await this.authorization.can(ReportPolicy, 'view', actor, report))) throw new NotFoundException('Report not found');
    return report;
  }

  /**
   * Loads and locks the report, checks the ability (403 when denied), runs
   * the change, then writes everything it collected. `ability: null` when
   * the change checks its own rule.
   */
  async run<T>(actor: AuthUser, id: string, ability: ReportAbility | null, change: (work: ReportWork) => T | Promise<T>): Promise<T> {
    const result = await this.db.transaction((tx) => this.within(tx, actor, id, ability, change));
    // Lists, maps and figures are built from reports.
    await this.cache.invalidate('reports');
    return result;
  }

  /**
   * A change Umusanzu Wanjye makes on its own, from a scheduled job: no one to check, and no one named as doing it.
   * The report is locked while the change runs, so it reads what people did meanwhile.
   */
  async runAsSystem<T>(id: string, change: (work: ReportWork) => T | Promise<T>): Promise<T> {
    const result = await this.db.transaction(async (tx) => {
      const row = await tx.orm.public.Report.where({ id }).forNoKeyUpdate().first();
      if (!row) throw new NotFoundException('Report not found');
      const work = new ReportWork(await this.withContext(row), null, tx);
      const value = await change(work);
      await this.save(work);
      return value;
    });
    await this.cache.invalidate('reports');
    return result;
  }

  /**
   * Like run(), inside a transaction another feature opened, so its change
   * and the report's commit together. The caller drops the reports cache
   * after the commit.
   */
  async within<T>(tx: Tx, actor: AuthUser, id: string, ability: ReportAbility | null, change: (work: ReportWork) => T | Promise<T>): Promise<T> {
    const report = await this.load(actor, id, tx.orm.public, true);
    if (ability) await this.authorization.authorize(ReportPolicy, ability, actor, report);
    const work = new ReportWork(report, actor, tx);
    const value = await change(work);
    await this.save(work);
    return value;
  }

  /** Writes what a change collected. `run()` calls it; creating a report calls it with the new row. */
  async save(work: ReportWork) {
    const { report, before, tx, actor } = work;
    const orm = tx.orm.public;
    const patch: ReportPatch = { ...work.patch };
    // The first thing anyone other than the reporter did with it. What Umusanzu Wanjye does on its own is no response.
    if (!before.firstResponseAt && work.events.some((e) => e.byId && e.byId !== report.authorId)) patch.firstResponseAt = work.at;
    // resolvedAt follows the status: set when it is marked resolved, cleared when it leaves that status.
    if (patch.status && patch.status !== before.status) patch.resolvedAt = patch.status === 'resolved' ? work.at : null;
    if (work.touch && (Object.keys(patch).length > 0 || work.events.length > 0)) patch.updatedAt = work.at;
    if (Object.keys(patch).length > 0) await orm.Report.where({ id: report.id }).updateFirst(patch);
    if (work.events.length > 0) await tx.execute(tx.sql.public.ReportEvent.insert(work.events).build());
    if (work.audits.length > 0) {
      const fields = await this.fieldChanges(work);
      for (const entry of work.audits) {
        await this.audit.record({ ...entry, changes: [...fields, ...(entry.changes ?? [])], actorId: actor?.id ?? null }, orm);
      }
    }
    if (actor) for (const entry of work.moderation) await this.moderation.log({ ...entry, actor }, orm);
    await this.notifications.send(work.notifications, actor?.id ?? null, tx);
  }

  /** The report's fields before and after the change, with the people and institutions they point at named. */
  private async fieldChanges(work: ReportWork): Promise<AuditChange[]> {
    const older = work.created ? null : work.before;
    const newer = work.removed ? null : work.report;
    const pointed = (key: 'leaderId' | 'assigneeId' | 'institutionId') =>
      older?.[key] === newer?.[key] ? [] : [older?.[key], newer?.[key]].filter((id): id is string => !!id);
    const userIds = PERSON_FIELDS.flatMap(pointed);
    const institutionIds = pointed('institutionId');
    const [users, institutions] = await Promise.all([
      userIds.length ? work.orm.User.select('id', 'name').where((u) => u.id.in(userIds)).all() : Promise.resolve([]),
      institutionIds.length ? work.orm.Institution.select('id', 'name').where((i) => i.id.in(institutionIds)).all() : Promise.resolve([]),
    ]);
    const names = new Map<string, string>([...users, ...institutions].map((row) => [row.id, row.name]));
    return changesBetween(reportFields(names), older, newer);
  }
}
