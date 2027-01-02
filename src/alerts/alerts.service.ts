import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthorizationService } from '@nestjs/authorization';
import type { Scalars } from '@prisma/orm-postgres/components/runtime';
import { areaText, changesBetween, moment, yesNo, type AuditField } from '../audit/audit-changes.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { placeOf } from '../common/place.dto.js';
import type { Env } from '../config/env.js';
import { GEOGRAPHY } from '../domain/catalog.js';
import { areaMatcher, sameUnit } from '../domain/hierarchy.js';
import { normalizePhone } from '../domain/phone.js';
import { msg } from '../domain/text.js';
import type { Place } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { Models } from '../prisma/contract.d.js';
import { SettingsService } from '../settings/settings.service.js';
import { SMS, SmsService, smsText } from '../sms/sms.service.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import { AlertPolicy } from './alert.policy.js';
import type { AlertDto, AlertReachDto, AlertsQueryDto, NewAlertDto, SentAlertDto, UpdateAlertDto } from './alerts.dto.js';

type AlertRow = Scalars<Models.public_Alert>;
const HOUR = 3_600_000;
const RESTART_HOURS = 72;

/** An alert's details, as the system logs show them. */
const ALERT_FIELDS: AuditField<AlertRow>[] = [
  { field: 'Title', value: (a) => a.title, kind: 'words' },
  { field: 'Message', value: (a) => a.message, kind: 'words' },
  { field: 'Severity', value: (a) => msg('{severity}', { severity: a.severity }) },
  { field: 'Area', value: (a) => areaText(a.area) },
  { field: 'What to do', value: (a) => a.guidance.join('\n'), kind: 'words' },
  { field: 'Live', value: (a) => yesNo(a.active) },
  { field: 'Ends', value: (a) => moment(a.expiresAt) },
  { field: 'Pinned', value: (a) => yesNo(a.pinned) },
  { field: 'Cover photo', value: (a) => a.cover, kind: 'image' },
];

/** Every village of Rwanda, to check what an alert's area reaches. Built when needed: the hierarchy can be reloaded. */
function allVillages(): Place[] {
  return Object.entries(GEOGRAPHY).flatMap(([district, sectors]) =>
    sectors.flatMap((s) => Object.entries(s.cells).flatMap(([cell, names]) => names.map((village) => ({ district, sector: s.name, cell, village })))),
  );
}

const isLive = (a: AlertRow, now = Date.now()) => a.active && a.expiresAt.getTime() > now;
/** Pinned first, then newest. */
const byOrder = (a: AlertRow, b: AlertRow) => Number(b.pinned) - Number(a.pinned) || b.createdAt.getTime() - a.createdAt.getTime();

/**
 * Area alerts: a leader or an administrator warns everyone in a sector, a
 * district, a province or the whole country. There are few at a time, so
 * the list is cached whole and filtered in memory.
 */
@Injectable()
export class AlertsService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly authorization: AuthorizationService,
    private readonly cache: CacheService,
    private readonly sms: SmsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private readonly logger = new Logger(AlertsService.name);

  async list(viewer: AuthUser | null, query: AlertsQueryDto): Promise<Page<AlertDto>> {
    if ((query.scope === 'mine' || query.scope === 'area') && !viewer) throw new ForbiddenException('Sign in to see alerts for you');
    const now = Date.now();
    const words = query.q?.toLowerCase();
    const home = viewer ? placeOf(viewer) : undefined;
    const picked = (await this.all())
      .filter((a) => {
        switch (query.scope) {
          case 'live':
            return isLive(a, now);
          case 'past':
            return !isLive(a, now);
          case 'mine':
            return a.createdById === viewer!.id;
          case 'area':
            return isLive(a, now) && areaMatcher(a.area)(home!);
          default:
            return true;
        }
      })
      .filter((a) => !query.severity || a.severity === query.severity)
      .filter((a) => !words || `${a.title} ${a.message} ${a.area}`.toLowerCase().includes(words))
      .sort(byOrder);
    const { offset, limit } = pageWindow(query);
    return toPage(await this.toDtos(viewer, picked.slice(offset, offset + limit)), picked.length, query);
  }

  /** Live alerts for the person's area that they have not acknowledged yet. */
  async unacknowledged(viewer: AuthUser): Promise<number> {
    const now = Date.now();
    const home = placeOf(viewer);
    const live = (await this.all()).filter((a) => isLive(a, now) && areaMatcher(a.area)(home));
    if (live.length === 0) return 0;
    const seen = await this.db.orm.AlertAcknowledgment.select('alertId')
      .where((k) => k.alertId.in(live.map((a) => a.id)))
      .where({ userId: viewer.id })
      .all();
    return live.length - seen.length;
  }

  async get(viewer: AuthUser | null, id: string): Promise<AlertDto> {
    const alert = (await this.all()).find((a) => a.id === id);
    if (!alert) throw new NotFoundException('Alert not found');
    return (await this.toDtos(viewer, [alert]))[0];
  }

  /**
   * Who an alert to an area would reach, for the form as the sender types. Residents are counted per sector
   * (an area never names anything smaller), and the counts are kept for a minute.
   */
  async reach(actor: AuthUser, area: string): Promise<AlertReachDto> {
    const inArea = areaMatcher(area);
    const villages = allVillages().filter(inArea);
    if (villages.length === 0) return { known: false, allowed: false, residents: 0 };
    const home = placeOf(actor);
    const allowed = actor.role !== 'leader' || villages.every((p) => sameUnit(home, p, actor.leaderLevel ?? 'cell'));
    const sectors = await this.cache.remember('alerts', ['residents-by-sector'], async () =>
      (await this.db.orm.User.where({ role: 'resident', status: 'active' }).groupBy('district', 'sector').aggregate((a) => ({ count: a.count() }))).map((g) => ({
        district: g.district,
        sector: g.sector,
        count: Number(g.count),
      })),
    60_000);
    const residents = sectors.filter((s) => inArea({ district: s.district, sector: s.sector, cell: '', village: '' } as Place)).reduce((sum, s) => sum + s.count, 0);
    return { known: true, allowed, residents };
  }

  /** Sends an alert to every active resident in its area; critical ones also go out by SMS to those who asked. */
  async create(actor: AuthUser, input: NewAlertDto): Promise<SentAlertDto> {
    if (input.pinned && actor.role !== 'admin') throw new ForbiddenException('Only administrators pin alerts');
    this.checkArea(actor, input.area);
    await this.media.assertUsable(actor, [input.cover]);
    const rules = await this.settings.get();
    const inArea = areaMatcher(input.area);
    const residents = (await this.db.orm.User.select('id', 'phone', 'district', 'sector', 'cell', 'village', 'prefSms').where({ role: 'resident', status: 'active' }).all()).filter((u) =>
      inArea(placeOf(u)),
    );
    // A critical alert also goes out by SMS, when the platform settings allow it and Pindo is set up, to the
    // residents who asked for texts and whose number can take one.
    const textTo = input.severity === 'critical' && rules.smsAlerts && this.sms.available ? residents.filter((u) => u.prefSms && normalizePhone(u.phone)) : [];
    const { id, notified, texted } = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const now = new Date();
      const alert = await orm.Alert.create({
        title: input.title,
        message: input.message,
        severity: input.severity,
        area: input.area,
        createdById: actor.id,
        expiresAt: new Date(now.getTime() + input.expiresInHours * HOUR),
        active: true,
        pinned: input.pinned ?? false,
        guidance: input.guidance ?? [],
        cover: input.cover ?? null,
        createdAt: now,
      });
      const critical = input.severity === 'critical';
      const notified = await this.notifications.send(
        residents.map((u) => ({
          userId: u.id,
          kind: 'alert' as const,
          title: critical ? msg('Critical alert in your area') : msg('New alert in your area'),
          body: input.title,
          href: `/alerts/${alert.id}`,
        })),
        actor.id,
        tx,
      );
      const texted = textTo.length;
      await this.audit.record(
        {
          actorId: actor.id,
          area: 'alerts',
          action: msg('Sent an alert'),
          target: input.title,
          href: '/admin/alerts',
          detail: msg('{severity} · {area}', { severity: input.severity, area: input.area }),
          changes: changesBetween(ALERT_FIELDS, null, alert),
        },
        orm,
      );
      if (texted) await this.audit.record({ actorId: actor.id, area: 'alerts', action: msg('Texted residents about an alert'), target: input.title, href: '/admin/alerts', detail: msg('{count} SMS', { count: String(texted) }) }, orm);
      return { id: alert.id, notified, texted };
    });
    await this.cache.invalidate('alerts');
    if (textTo.length) {
      // Sent after the answer, a few at a time: the leader does not wait for hundreds of texts. Texts still
      // queued when the server restarts are lost; the count sent is in the log.
      const link = `${this.config.get('APP_URL', { infer: true }).replace(/\/$/, '')}/alerts/${id}`;
      const text = smsText(SMS.alert, 'rw', { title: input.title, link });
      void this.sms
        .sendMany(textTo.map((u) => ({ phone: u.phone, text })))
        .then(({ sent, failed }) => this.logger.log('Alert texted', { alertId: id, sent, failed }))
        .catch((error: unknown) => this.logger.error('Alert texts stopped', { alertId: id, error: (error as Error).message }));
    }
    return { alert: await this.get(actor, id), notified, texted };
  }

  /** Edits, pins, ends or restarts an alert. */
  async update(actor: AuthUser, id: string, patch: UpdateAlertDto): Promise<AlertDto> {
    const alert = await this.require(id);
    await this.authorization.authorize(AlertPolicy, 'manage', actor, alert);
    if (patch.pinned !== undefined && patch.pinned !== alert.pinned) await this.authorization.authorize(AlertPolicy, 'pin', actor, alert);
    if (patch.area !== undefined && patch.area !== alert.area) this.checkArea(actor, patch.area);
    await this.media.assertUsable(actor, [patch.cover]);
    const changes: Partial<AlertRow> = {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.message !== undefined ? { message: patch.message } : {}),
      ...(patch.severity !== undefined ? { severity: patch.severity } : {}),
      ...(patch.area !== undefined ? { area: patch.area } : {}),
      ...(patch.guidance !== undefined ? { guidance: patch.guidance } : {}),
      ...(patch.cover !== undefined ? { cover: patch.cover } : {}),
      ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
    };
    if (patch.active === false) changes.active = false;
    if (patch.active === true) Object.assign(changes, { active: true, expiresAt: new Date(Date.now() + (patch.expiresInHours ?? RESTART_HOURS) * HOUR) });
    else if (patch.expiresInHours !== undefined) changes.expiresAt = new Date(Date.now() + patch.expiresInHours * HOUR);
    if (Object.keys(changes).length === 0) return this.get(actor, id);
    const action =
      patch.active === false
        ? msg('Ended an alert')
        : patch.active === true
          ? msg('Restarted an alert')
          : patch.pinned !== undefined && Object.keys(changes).length === 1
            ? patch.pinned
              ? msg('Pinned an alert')
              : msg('Unpinned an alert')
            : msg('Edited an alert');
    await this.db.transaction(async (tx) => {
      await tx.orm.public.Alert.where({ id }).updateFirst(changes);
      await this.audit.record(
        { actorId: actor.id, area: 'alerts', action, target: changes.title ?? alert.title, href: '/admin/alerts', changes: changesBetween(ALERT_FIELDS, alert, { ...alert, ...changes }) },
        tx.orm.public,
      );
    });
    await this.cache.invalidate('alerts');
    return this.get(actor, id);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const alert = await this.require(id);
    await this.authorization.authorize(AlertPolicy, 'manage', actor, alert);
    await this.db.transaction(async (tx) => {
      await tx.orm.public.Alert.where({ id }).deleteFirst();
      await this.audit.record(
        { actorId: actor.id, area: 'alerts', action: msg('Deleted an alert'), target: alert.title, href: '/admin/alerts', changes: changesBetween(ALERT_FIELDS, alert, null) },
        tx.orm.public,
      );
    });
    await this.cache.invalidate('alerts');
  }

  /** Marks an alert as seen. Saying it twice changes nothing. */
  async acknowledge(actor: AuthUser, id: string): Promise<AlertDto> {
    const alert = await this.require(id);
    const mine = this.db.orm.AlertAcknowledgment.where({ alertId: id, userId: actor.id });
    if (!(await mine.first())) {
      try {
        await this.db.orm.AlertAcknowledgment.create({ alertId: id, userId: actor.id });
        await this.audit.record({ actorId: actor.id, area: 'alerts', action: msg('Acknowledged an alert'), target: alert.title, href: '/admin/alerts' });
      } catch (error) {
        // Two taps at once: the other one recorded it.
        if ((error as { sqlState?: string }).sqlState !== '23505') throw error;
      }
      await this.cache.invalidate('alerts');
    }
    return this.get(actor, id);
  }

  /** Every alert, newest first, cached until one changes. */
  private all(): Promise<AlertRow[]> {
    return this.cache.remember('alerts', ['all'], async () => await this.db.orm.Alert.orderBy([(a) => a.createdAt.desc(), (a) => a.id.desc()]).all(), 5 * 60_000);
  }

  private async require(id: string): Promise<AlertRow> {
    const alert = await this.db.orm.Alert.first({ id });
    if (!alert) throw new NotFoundException('Alert not found');
    return alert;
  }

  /** The area must name somewhere in Rwanda, and a leader's must be inside the unit they lead. */
  private checkArea(actor: AuthUser, area: string) {
    const inArea = areaMatcher(area);
    const reached = allVillages().filter(inArea);
    if (reached.length === 0) throw new BadRequestException('Choose a sector, a district, a province or Rwanda, for example "Kimironko, Gasabo" or "Gasabo district"');
    if (actor.role === 'leader') {
      const home = placeOf(actor);
      const level = actor.leaderLevel ?? 'cell';
      if (reached.some((p) => !sameUnit(home, p, level))) throw new ForbiddenException('Leaders send alerts to their own area, or part of it');
    }
  }

  private async toDtos(viewer: AuthUser | null, alerts: AlertRow[]): Promise<AlertDto[]> {
    if (alerts.length === 0) return [];
    const ids = alerts.map((a) => a.id);
    const [counts, mine, senders] = await Promise.all([
      // Counts for every alert at once: there are few, and acknowledging drops the entry.
      this.cache.remember('alerts', ['ack-counts'], async (): Promise<Record<string, number>> =>
        Object.fromEntries((await this.db.orm.AlertAcknowledgment.groupBy('alertId').aggregate((a) => ({ count: a.count() }))).map((c) => [c.alertId, Number(c.count)])),
      ),
      viewer
        ? this.db.orm.AlertAcknowledgment.select('alertId')
            .where((k) => k.alertId.in(ids))
            .where({ userId: viewer.id })
            .all()
        : Promise.resolve([]),
      this.users.findMany(alerts.flatMap((a) => (a.createdById ? [a.createdById] : []))),
    ]);
    const acknowledged = new Set(mine.map((m) => m.alertId));
    const people = new Map(senders.map((u) => [u.id, u]));
    const now = Date.now();
    return alerts.map((a) => {
      const sender = a.createdById ? people.get(a.createdById) : undefined;
      return {
        id: a.id,
        title: a.title,
        message: a.message,
        severity: a.severity,
        area: a.area,
        createdById: a.createdById ?? undefined,
        createdBy: sender ? toPersonDto(sender) : undefined,
        createdAt: a.createdAt.toISOString(),
        expiresAt: a.expiresAt.toISOString(),
        active: a.active,
        live: isLive(a, now),
        pinned: a.pinned,
        guidance: [...a.guidance],
        cover: a.cover ?? undefined,
        acknowledgedCount: counts[a.id] ?? 0,
        acknowledged: acknowledged.has(a.id),
      };
    });
  }
}
