import { Injectable } from '@nestjs/common';
import { or } from '@prisma/orm-postgres/orm-client';
import { AlertsService } from '../alerts/alerts.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { placeOf } from '../common/place.dto.js';
import { Database } from '../database/database.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { ReportsQueryDto } from '../reports/reports.dto.js';
import { ReportsService, unitOf } from '../reports/reports.service.js';
import type { ActivityDto, BadgesDto } from './badges.dto.js';

@Injectable()
export class BadgesService {
  constructor(
    private readonly db: Database,
    private readonly notifications: NotificationsService,
    private readonly messages: MessagesService,
    private readonly alerts: AlertsService,
    private readonly reports: ReportsService,
  ) {}

  /**
   * Counted fresh on every call, so a number goes away as soon as the thing is dealt with: each is one
   * small query, and they run side by side.
   */
  async counts(actor: AuthUser): Promise<BadgesDto> {
    const orm = this.db.orm;
    const total = (answer: { count: number | bigint }) => Number(answer.count);

    const [notifications, inbox, news, alerts, roleCounts] = await Promise.all([
      this.notifications.unreadCount(actor.id),
      this.messages.counts(actor),
      this.news(actor.id),
      this.alerts.unacknowledged(actor),
      (async (): Promise<Partial<BadgesDto>> => {
        switch (actor.role) {
          case 'leader': {
            const level = actor.leaderLevel ?? 'cell';
            const awaiting = await orm.Report.where(unitOf(placeOf(actor), level))
              .where({ level, status: 'received' })
              .where((r) => r.institutionId.isNull())
              .aggregate((a) => ({ count: a.count() }));
            return { awaiting: total(awaiting) };
          }
          case 'institution':
            if (!actor.institutionId) return { assigned: 0 };
            return { assigned: total(await orm.Report.where({ institutionId: actor.institutionId, status: 'received' }).aggregate((a) => ({ count: a.count() }))) };
          case 'admin': {
            const [critical, flagged] = await Promise.all([
              orm.Report.where({ priority: 'critical' })
                .where((r) => or(r.status.eq('received'), r.status.eq('in_progress')))
                .aggregate((a) => ({ count: a.count() })),
              orm.Report.where((r) => r.flaggedAt.isNotNull()).aggregate((a) => ({ count: a.count() })),
            ]);
            return { critical: total(critical), flagged: total(flagged) };
          }
          default:
            return {};
        }
      })(),
    ]);
    return {
      notifications,
      messages: inbox.unread,
      news,
      alerts,
      ...(actor.role === 'leader' ? { openRequests: inbox.openRequests } : {}),
      ...roleCounts,
    };
  }

  /** The profile page's figures: counted by the same rules as the lists they stand for. */
  async activity(actor: AuthUser): Promise<ActivityDto> {
    const orm = this.db.orm;
    const total = (answer: { count: number | bigint }) => Number(answer.count);
    const counts = (query: Partial<ReportsQueryDto>) => this.reports.statusCounts(actor, query as ReportsQueryDto);

    switch (actor.role) {
      case 'leader': {
        const [area, stayed, sent] = await Promise.all([
          counts({ scope: 'area' }),
          counts({ scope: 'area', institutionId: 'none' }),
          orm.Alert.where({ createdById: actor.id }).aggregate((a) => ({ count: a.count() })),
        ]);
        return { reports: area.all, resolved: area.resolved, escalated: area.all - stayed.all, alertsSent: total(sent) };
      }
      case 'institution': {
        if (!actor.institutionId) return { reports: 0, resolved: 0, members: 0, categories: 0 };
        const [theirs, members, categories] = await Promise.all([
          counts({ scope: 'institution' }),
          orm.User.where({ institutionId: actor.institutionId }).aggregate((a) => ({ count: a.count() })),
          orm.InstitutionCategory.where({ institutionId: actor.institutionId }).aggregate((a) => ({ count: a.count() })),
        ]);
        return { reports: theirs.all, resolved: theirs.resolved, members: total(members), categories: total(categories) };
      }
      case 'admin': {
        const [all, members, institutions, live] = await Promise.all([
          counts({ scope: 'all' }),
          orm.User.aggregate((a) => ({ count: a.count() })),
          orm.Institution.aggregate((a) => ({ count: a.count() })),
          orm.Alert.where({ active: true })
            .where((a) => a.expiresAt.gt(new Date()))
            .aggregate((a) => ({ count: a.count() })),
        ]);
        return { reports: all.all, resolved: all.resolved, members: total(members), institutions: total(institutions), liveAlerts: total(live) };
      }
      default: {
        const [mine, upvoted, acknowledged] = await Promise.all([
          counts({ scope: 'mine' }),
          orm.ReportUpvote.where({ userId: actor.id }).aggregate((a) => ({ count: a.count() })),
          orm.AlertAcknowledgment.where({ userId: actor.id }).aggregate((a) => ({ count: a.count() })),
        ]);
        return { reports: mine.all, resolved: mine.resolved, upvoted: total(upvoted), acknowledged: total(acknowledged) };
      }
    }
  }

  /** Followed reports changed since the person last opened them, or never opened since they followed. */
  private async news(userId: string): Promise<number> {
    const follows = await this.db.orm.ReportFollower.select('reportId', 'seenAt').where({ userId }).all();
    if (follows.length === 0) return 0;
    const seen = new Map(follows.map((f) => [f.reportId, f.seenAt]));
    const reports = await this.db.orm.Report.select('id', 'updatedAt')
      .where((r) => r.id.in([...seen.keys()]))
      .all();
    return reports.filter((r) => {
      const at = seen.get(r.id);
      return !at || r.updatedAt > at;
    }).length;
  }
}
