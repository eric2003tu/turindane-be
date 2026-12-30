import { Injectable, NotFoundException } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { chunks, newId, unique } from '../common/batch.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { asText, storeText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { NotificationKind, Role } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { Executor } from '../prisma/db.js';
import type { NotificationDto, NotificationFiguresDto, NotificationsQueryDto } from './notifications.dto.js';

/** Which preference turns each kind off. Messages, moderation and system notices always arrive. */
const PREF_FOR: Partial<Record<NotificationKind, 'prefReportUpdates' | 'prefComments' | 'prefAreaAlerts'>> = {
  report: 'prefReportUpdates',
  comment: 'prefComments',
  alert: 'prefAreaAlerts',
};

export interface NotificationInput {
  userId: string | null | undefined;
  kind?: NotificationKind;
  title: Text;
  body: Text;
  /** A path, or one per role when the page differs (a report opens in each person's workspace). */
  href: string | ((role: Role) => string);
}

@Injectable()
export class NotificationsService {
  constructor(private readonly db: Database) {}

  /**
   * Notifies people other than the one acting, unless their preferences turn
   * this kind off. Returns how many were sent. Pass a transaction to send with a change.
   */
  async send(items: NotificationInput[], actorId: string | null | undefined, ex: Executor = this.db.client): Promise<number> {
    const wanted = items.filter((i): i is NotificationInput & { userId: string } => !!i.userId && i.userId !== actorId);
    if (wanted.length === 0) return 0;
    const ids = unique(wanted.map((i) => i.userId));
    const people = new Map<string, { role: Role; status: string; prefAreaAlerts: boolean; prefReportUpdates: boolean; prefComments: boolean }>();
    for (const part of chunks(ids, 5000)) {
      const rows = await ex.orm.public.User.select('id', 'role', 'status', 'prefAreaAlerts', 'prefReportUpdates', 'prefComments')
        .where((u) => u.id.in(part))
        .all();
      for (const u of rows) people.set(u.id, u);
    }
    const now = new Date();
    const rows = wanted.flatMap((item) => {
      const person = people.get(item.userId);
      if (!person) return [];
      const kind = item.kind ?? 'report';
      const pref = PREF_FOR[kind];
      if (pref && !person[pref]) return [];
      return [
        {
          id: newId(),
          userId: item.userId,
          kind,
          title: storeText(item.title),
          body: storeText(item.body),
          href: typeof item.href === 'function' ? item.href(person.role) : item.href,
          read: false,
          createdAt: now,
        },
      ];
    });
    for (const part of chunks(rows, 500)) await ex.execute(ex.sql.public.Notification.insert(part).build());
    return rows.length;
  }

  async list(userId: string, query: NotificationsQueryDto): Promise<Page<NotificationDto>> {
    const { kind, unread } = query;
    const since = query.since ? new Date(query.since) : undefined;
    const until = query.until ? new Date(query.until) : undefined;
    const pattern = query.q ? `%${query.q}%` : undefined;
    const mine = () =>
      this.db.orm.Notification.where({ userId })
        .with((q) => kind !== undefined && q.where({ kind }))
        .with((q) => unread === true && q.where({ read: false }))
        .with((q) => !!since && q.where((n) => n.createdAt.gte(since!)))
        .with((q) => !!until && q.where((n) => n.createdAt.lt(until!)))
        // Title and text are stored as JSON (plain text or a message key), so they are searched as text.
        .with((q) => !!pattern && q.where((n, { fns }) => or(fns.ilike(fns.raw`${n.title}::text`.returns('pg/text@1'), pattern!), fns.ilike(fns.raw`${n.body}::text`.returns('pg/text@1'), pattern!))));
    const { offset, limit } = pageWindow(query);
    const oldest = query.sort === 'oldest';
    const [rows, totals] = await Promise.all([
      mine()
        .orderBy([(n) => (oldest ? n.createdAt.asc() : n.createdAt.desc()), (n) => (oldest ? n.id.asc() : n.id.desc())])
        .offset(offset)
        .limit(limit)
        .all(),
      mine().aggregate((a) => ({ count: a.count() })),
    ]);
    return toPage(rows.map(toNotificationDto), totals.count, query);
  }

  async unreadCount(userId: string): Promise<number> {
    const { count } = await this.db.orm.Notification.where({ userId, read: false }).aggregate((a) => ({ count: a.count() }));
    return count;
  }

  async figures(userId: string): Promise<NotificationFiguresDto> {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const [all, unread, week] = await Promise.all([
      this.db.orm.Notification.where({ userId }).aggregate((a) => ({ count: a.count() })),
      this.db.orm.Notification.where({ userId, read: false }).aggregate((a) => ({ count: a.count() })),
      this.db.orm.Notification.where({ userId })
        .where((n) => n.createdAt.gte(since))
        .groupBy('kind')
        .aggregate((a) => ({ count: a.count() })),
    ]);
    const byKind = new Map(week.map((g) => [g.kind, Number(g.count)]));
    return {
      all: Number(all.count),
      unread: Number(unread.count),
      week: week.reduce((sum, g) => sum + Number(g.count), 0),
      weekReports: (byKind.get('report') ?? 0) + (byKind.get('comment') ?? 0),
      weekAlerts: byKind.get('alert') ?? 0,
    };
  }

  /** Several of the person's notifications at once; ids that are not theirs are left alone. */
  async bulk(userId: string, ids: string[], action: 'read' | 'unread' | 'delete'): Promise<number> {
    const chosen = this.db.orm.Notification.where((n) => and(n.userId.eq(userId), n.id.in(ids)));
    return action === 'delete' ? chosen.deleteAndCount() : chosen.updateAndCount({ read: action === 'read' });
  }

  async setRead(userId: string, id: string, read: boolean): Promise<NotificationDto> {
    const row = await this.db.orm.Notification.where({ id, userId }).updateFirst({ read });
    if (!row) throw new NotFoundException('Notification not found');
    return toNotificationDto(row);
  }

  async readAll(userId: string): Promise<number> {
    return this.db.orm.Notification.where({ userId, read: false }).updateAndCount({ read: true });
  }

  async delete(userId: string, id: string): Promise<void> {
    const row = await this.db.orm.Notification.where({ id, userId }).deleteFirst();
    if (!row) throw new NotFoundException('Notification not found');
  }

  /** Removes the person's notifications that are already read. */
  async clearRead(userId: string): Promise<number> {
    return this.db.orm.Notification.where({ userId, read: true }).deleteAndCount();
  }
}

function toNotificationDto(n: { id: string; userId: string; kind: NotificationKind; title: unknown; body: unknown; href: string; createdAt: Date; read: boolean }): NotificationDto {
  return { id: n.id, userId: n.userId, kind: n.kind, title: asText(n.title), body: asText(n.body), href: n.href, createdAt: n.createdAt.toISOString(), read: n.read };
}
