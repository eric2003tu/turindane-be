import { Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { asOptionalText, asText, storeOptionalText, storeText, type JsonValue } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { AuditArea } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { Orm } from '../prisma/db.js';
import { toPersonDto } from '../users/users.mapper.js';
import { requestOfAction, resourceOfPath, targetOfAction } from './action-requests.js';
import type { AuditChange } from './audit-changes.js';
import type { AuditChangeDto, AuditEntryDto, AuditFiguresDto, AuditQueryDto } from './audit.dto.js';
import { currentRequest, type RequestContext } from './request-context.js';
import { areaOfPath, requestAction } from './request-entry.js';

export interface AuditInput {
  actorId: string | null | undefined;
  area: AuditArea;
  /** What happened, e.g. "Changed the status". */
  action: Text;
  /** What it happened to: a report, a person, a setting. */
  target?: Text;
  /** Path on the admin workspace, when the target has a page. */
  href?: string;
  detail?: Text;
  /** Each field it changed, before and after. */
  changes?: AuditChange[];
}

/** The request's details, as an entry keeps them. */
const requestFields = (request: RequestContext | undefined) =>
  request ? { operation: request.operation ?? null, method: request.method, path: request.path, ip: request.ip, userAgent: request.userAgent } : {};

/** The changes as the JSON column keeps them. */
function storeChanges(changes: AuditChange[] | undefined): JsonValue | null {
  if (!changes?.length) return null;
  return changes.map((c) => ({
    field: storeText(c.field),
    before: c.before === null ? null : storeText(c.before),
    after: c.after === null ? null : storeText(c.after),
    ...(c.kind ? { kind: c.kind } : {}),
  }));
}

/** Reads the changes back, leaving out empty values; anything that is not a list of changes reads as none. */
function readChanges(value: unknown): AuditChangeDto[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  return value
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => ({
      field: asText(c.field),
      ...(c.before === null || c.before === undefined ? {} : { before: asText(c.before) }),
      ...(c.after === null || c.after === undefined ? {} : { after: asText(c.after) }),
      ...(c.kind === 'words' || c.kind === 'image' ? { kind: c.kind } : {}),
    }));
}

/** The administrators' log of every change made on the platform. */
@Injectable()
export class AuditService {
  constructor(private readonly db: Database) {}

  /**
   * Records a change, with the request that made it. Pass the transaction's models so the entry commits
   * with the change; it gets the request's status code once the request is answered.
   */
  async record(input: AuditInput, orm: Orm = this.db.orm): Promise<void> {
    if (!input.actorId) return;
    const request = currentRequest();
    const row = await orm.AuditEntry.create({
      actorId: input.actorId,
      area: input.area,
      action: storeText(input.action),
      target: storeOptionalText(input.target),
      href: input.href ?? null,
      detail: storeOptionalText(input.detail),
      changes: storeChanges(input.changes),
      ...requestFields(request),
    });
    request?.entryIds.push(row.id);
  }

  /** Gives the entries a request wrote the status code it was answered with. */
  async answered(ids: string[], statusCode: number): Promise<void> {
    await this.db.orm.AuditEntry.where((e) => e.id.in(ids)).updateAll({ statusCode });
  }

  /**
   * An entry for a request that changed something without writing one, or that was refused or failed.
   * A sign-in, sign-up or reset request names the email it was for, so repeated attempts stand out.
   */
  async recordRequest(request: RequestContext, statusCode: number): Promise<void> {
    const body = request.request.body as { email?: unknown } | undefined;
    const email = request.path.startsWith('/api/auth/') && typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : null;
    // Otherwise what it acted on, by its route: a report, an alert, an account.
    const target = email ?? resourceOfPath(request.path);
    await this.db.orm.AuditEntry.create({
      actorId: request.request.user?.id ?? null,
      area: areaOfPath(request.path),
      action: storeText(requestAction(statusCode)),
      target: storeText(target),
      href: null,
      detail: storeOptionalText(request.failure),
      changes: null,
      statusCode,
      ...requestFields(request),
    });
  }

  /** Keeps a person's name on what they did, before their account is removed. */
  async keepName(actorId: string, name: string, orm: Orm = this.db.orm): Promise<void> {
    await orm.AuditEntry.where({ actorId }).updateAll({ actorName: name });
  }

  async list(query: AuditQueryDto): Promise<Page<AuditEntryDto>> {
    const { area, actorId, since, until, role, outcome } = query;
    const pattern = query.q ? `%${query.q}%` : undefined;
    // Action, target and details are stored as JSON (plain text or a message key), so they are searched as text.
    const filtered = () =>
      this.db.orm.AuditEntry.with((q) => area !== undefined && q.where({ area }))
        .with((q) => actorId !== undefined && q.where({ actorId }))
        .with((q) => since !== undefined && q.where((e) => e.at.gte(since)))
        .with((q) => until !== undefined && q.where((e) => e.at.lt(until)))
        .with((q) => role !== undefined && q.where((e) => e.actor.some((u) => u.role.eq(role!))))
        .with((q) => outcome === 'failed' && q.where((e) => e.statusCode.gte(400)))
        // Entries from before status codes were kept were only written when their action succeeded.
        .with((q) => outcome === 'succeeded' && q.where((e) => or(e.statusCode.lt(400), e.statusCode.isNull())))
        .with(
          (q) =>
            !!pattern &&
            q.where((e, { fns }) =>
              or(
                e.actor.some((u) => or(u.name.ilike(pattern!), u.email.ilike(pattern!))),
                fns.ilike(fns.raw`${e.action}::text`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.target}::text, '')`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.detail}::text, '')`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.actorName}, '')`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.operation}, '') || ' ' || coalesce(${e.method}, '') || ' ' || coalesce(${e.path}, '')`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.ip}, '')`.returns('pg/text@1'), pattern!),
              ),
            ),
        );
    const { offset, limit } = pageWindow(query);
    const oldest = query.sort === 'oldest';
    const [rows, totals] = await Promise.all([
      filtered()
        .orderBy([(e) => (oldest ? e.at.asc() : e.at.desc()), (e) => (oldest ? e.id.asc() : e.id.desc())])
        .offset(offset)
        .limit(limit)
        .all(),
      filtered().aggregate((a) => ({ count: a.count() })),
    ]);
    const ids = [...new Set(rows.flatMap((e) => (e.actorId ? [e.actorId] : [])))];
    const people = ids.length ? await this.db.orm.User.where((u) => u.id.in(ids)).all() : [];
    const person = new Map(people.map((u) => [u.id, toPersonDto(u)]));
    const emailOf = new Map(people.map((u) => [u.id, u.email]));
    return toPage(
      rows.map((e) => {
        const action = asText(e.action);
        // Entries from before requests were logged: the operation, route and status come from the action.
        const known = e.method ? undefined : requestOfAction(action, e.href);
        // An entry with no target acted on the person's own account (sign-ins), or on a part of the platform.
        const own = e.area === 'auth' && e.actorId ? emailOf.get(e.actorId) : undefined;
        return {
          id: e.id,
          actorId: e.actorId ?? '',
          actor: e.actorId ? person.get(e.actorId) : undefined,
          area: e.area,
          action,
          target: asOptionalText(e.target) ?? own ?? targetOfAction(action, e.area),
          href: e.href ?? undefined,
          detail: asOptionalText(e.detail),
          actorName: e.actorName ?? undefined,
          operation: e.operation ?? known?.operation,
          method: e.method ?? known?.method,
          path: e.path ?? known?.path,
          ip: e.ip ?? undefined,
          userAgent: e.userAgent ?? undefined,
          statusCode: e.statusCode ?? known?.statusCode,
          reconstructed: known ? true : undefined,
          changes: readChanges(e.changes),
          at: e.at.toISOString(),
        };
      }),
      totals.count,
      query,
    );
  }

  async figures(): Promise<AuditFiguresDto> {
    const orm = this.db.orm;
    const day = 86_400_000;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const week = new Date(Date.now() - 7 * day);
    const month = new Date(Date.now() - 30 * day);
    const [today, events, actors, signIns, sensitive] = await Promise.all([
      orm.AuditEntry.where((e) => e.at.gte(midnight)).aggregate((a) => ({ count: a.count() })),
      orm.AuditEntry.where((e) => e.at.gte(week)).aggregate((a) => ({ count: a.count() })),
      orm.AuditEntry.where((e) => and(e.at.gte(week), e.actorId.isNotNull())).groupBy('actorId').aggregate((a) => ({ count: a.count() })),
      orm.AuditEntry.where((e) => e.at.gte(week))
        .where({ area: 'auth' })
        .where((e, { fns }) => fns.ilike(fns.raw`${e.action}::text`.returns('pg/text@1'), '%Signed in%'))
        .aggregate((a) => ({ count: a.count() })),
      orm.AuditEntry.where((e) => and(e.at.gte(month), e.area.in(['settings', 'people']))).aggregate((a) => ({ count: a.count() })),
    ]);
    return { today: Number(today.count), week: Number(events.count), actors: actors.length, signIns: Number(signIns.count), sensitive: Number(sensitive.count) };
  }
}
