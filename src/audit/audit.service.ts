import { Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { asOptionalText, asText, storeOptionalText, storeText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { AuditArea } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { Orm } from '../prisma/db.js';
import { toPersonDto } from '../users/users.mapper.js';
import type { AuditEntryDto, AuditFiguresDto, AuditQueryDto } from './audit.dto.js';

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
}

/** The administrators' log of every change made on the platform. */
@Injectable()
export class AuditService {
  constructor(private readonly db: Database) {}

  /** Records a change. Pass the transaction's models so the entry commits with the change. */
  async record(input: AuditInput, orm: Orm = this.db.orm): Promise<void> {
    if (!input.actorId) return;
    await orm.AuditEntry.create({
      actorId: input.actorId,
      area: input.area,
      action: storeText(input.action),
      target: storeOptionalText(input.target),
      href: input.href ?? null,
      detail: storeOptionalText(input.detail),
    });
  }

  async list(query: AuditQueryDto): Promise<Page<AuditEntryDto>> {
    const { area, actorId, since, until, role } = query;
    const pattern = query.q ? `%${query.q}%` : undefined;
    // Action, target and details are stored as JSON (plain text or a message key), so they are searched as text.
    const filtered = () =>
      this.db.orm.AuditEntry.with((q) => area !== undefined && q.where({ area }))
        .with((q) => actorId !== undefined && q.where({ actorId }))
        .with((q) => since !== undefined && q.where((e) => e.at.gte(since)))
        .with((q) => until !== undefined && q.where((e) => e.at.lt(until)))
        .with((q) => role !== undefined && q.where((e) => e.actor.some((u) => u.role.eq(role!))))
        .with(
          (q) =>
            !!pattern &&
            q.where((e, { fns }) =>
              or(
                e.actor.some((u) => or(u.name.ilike(pattern!), u.email.ilike(pattern!))),
                fns.ilike(fns.raw`${e.action}::text`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.target}::text, '')`.returns('pg/text@1'), pattern!),
                fns.ilike(fns.raw`coalesce(${e.detail}::text, '')`.returns('pg/text@1'), pattern!),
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
    return toPage(
      rows.map((e) => ({
        id: e.id,
        actorId: e.actorId ?? '',
        actor: e.actorId ? person.get(e.actorId) : undefined,
        area: e.area,
        action: asText(e.action),
        target: asOptionalText(e.target),
        href: e.href ?? undefined,
        detail: asOptionalText(e.detail),
        at: e.at.toISOString(),
      })),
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
