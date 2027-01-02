import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and } from '@prisma/orm-postgres/orm-client';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { located } from '../common/place.dto.js';
import type { Env } from '../config/env.js';
import { normalizePhone } from '../domain/phone.js';
import { SMS, SmsService, smsText } from '../sms/sms.service.js';
import { newId } from '../common/batch.js';
import { levelRank, PHOTO_OPTIONAL, PRIVATE_CATEGORIES, PRIVATE_FROM_LEVEL } from '../domain/catalog.js';
import { officeCode } from '../domain/hierarchy.js';
import { pinFor } from '../domain/pins.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { MediaService } from '../media/media.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { OfficesService } from '../users/offices.service.js';
import { ReportWork, ReportWorkflow, STATUS_LABEL } from './report-workflow.service.js';
import type { CategoryChangeDto, CreateReportDto, EditReportDto, PriorityChangeDto, ReportDetailDto, StatusChangeDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** A few minutes of slack for clocks that run fast. */
const CLOCK_SLACK_MS = 5 * 60_000;

/** The same report sent again within this time is a double send, not a new report. */
const RESEND_WINDOW_MS = 10 * 60_000;

/** Sending, correcting and withdrawing reports, and the main changes the people handling them make. */
@Injectable()
export class ReportLifecycleService {
  constructor(
    private readonly db: Database,
    private readonly workflow: ReportWorkflow,
    private readonly reports: ReportsService,
    private readonly settings: SettingsService,
    private readonly offices: OfficesService,
    private readonly institutions: InstitutionsRepository,
    private readonly media: MediaService,
    private readonly cache: CacheService,
    private readonly sms: SmsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private readonly logger = new Logger(ReportLifecycleService.name);

  /**
   * No one approves a report: it is public, and with the office and the
   * institution in charge, as soon as it is sent. The lowest office with a
   * leader handles it; every office above it and the institution in charge
   * of its type are told at once, and told which office has it.
   */
  async create(actor: AuthUser, input: CreateReportDto): Promise<ReportDetailDto> {
    const rules = await this.settings.get();
    if (rules.disabledCategories.includes(input.category)) throw new BadRequestException('Reports of this type are turned off for now');
    if (input.anonymous && !rules.allowAnonymous) throw new BadRequestException('Anonymous reports are turned off: send it under your name');
    // An emergency must never wait for a photo, and nobody should risk themselves to take one.
    if (rules.requirePhoto && input.photos.length === 0 && !PHOTO_OPTIONAL.includes(input.category)) throw new BadRequestException('Add at least one photo');
    if (new Date(input.occurredAt).getTime() > Date.now() + CLOCK_SLACK_MS) throw new BadRequestException('occurredAt cannot be in the future');
    await this.media.assertUsable(actor, input.photos);
    // A second press, or a retry after the answer was lost, would publish it twice. Nobody else's report is
    // compared: a neighbor reporting the same thing is told of similar reports in the form, never stopped.
    const resent = await this.db.orm.Report.select('id')
      .where((r) =>
        and(r.authorId.eq(actor.id), r.category.eq(input.category), r.title.eq(input.title), r.createdAt.gte(new Date(Date.now() - RESEND_WINDOW_MS))),
      )
      .first();
    if (resent) throw new ConflictException('You sent this report a few minutes ago. You will find it under My reports.');

    const [first, chain, inCharge] = await Promise.all([
      this.offices.firstOffice(input.place),
      this.offices.chainFor(input.place),
      this.institutions.inChargeOf(input.category),
    ]);
    // Abuse skips the local leaders: it goes to the trained team when it is on Umusanzu Wanjye, else to the nearest
    // leader from the sector up, and nobody else in the chain is told.
    const isPrivate = PRIVATE_CATEGORIES.includes(input.category);
    const trained = isPrivate && inCharge?.staff ? inCharge : null;
    const privateOffice = isPrivate ? await this.offices.privateOffice(input.place) : undefined;
    const { level, leader } = isPrivate ? { level: privateOffice?.level ?? PRIVATE_FROM_LEVEL, leader: trained ? null : (privateOffice?.leader ?? null) } : first;
    // Only to an institution with someone on Umusanzu Wanjye: otherwise nobody there would see it.
    const routedTo = trained ?? (!isPrivate && rules.autoRouteToInstitutions && inCharge?.staff ? inCharge : null);
    const pin = input.pin ?? pinFor(input.place, newId());

    const id = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const created = new Date();
      const row = await orm.Report.create({
        title: input.title,
        description: input.description,
        category: input.category,
        priority: input.priority,
        status: 'received',
        ...located(input.place),
        address: input.address,
        pinX: pin.x,
        pinY: pin.y,
        latitude: input.location?.latitude ?? null,
        longitude: input.location?.longitude ?? null,
        accuracy: input.location?.accuracy ?? null,
        authorId: actor.id,
        anonymous: input.anonymous,
        occurredAt: new Date(input.occurredAt),
        views: 1,
        level,
        leaderId: leader?.id ?? null,
        institutionId: routedTo?.id ?? null,
        createdAt: created,
        updatedAt: created,
      });
      if (input.photos.length) {
        await tx.execute(
          tx.sql.public.ReportPhoto.insert(
            input.photos.map((src, i) => ({ id: newId(), reportId: row.id, src, stage: 'report' as const, byId: actor.id, at: new Date(created.getTime() + i) })),
          ).build(),
        );
      }
      await orm.ReportFollower.create({ reportId: row.id, userId: actor.id, seenAt: created });

      const work = new ReportWork(await this.workflow.withContext(row), actor, tx);
      work.touch = false;
      work.created = true;
      work.event('created', msg('Report submitted'));
      if (routedTo) work.event('escalated', msg('Automatically routed to {name}', { name: routedTo.name }));
      work.audit(msg('Submitted a report'), msg('{category} · {priority}', { category: input.category, priority: input.priority }));
      const where = { category: input.category, place: `${input.place.sector}, ${input.place.district}` };
      if (isPrivate) {
        // Only whoever holds it hears of it; with nobody, the administrators, who can see it and find someone.
        if (routedTo) work.notifyAll(await this.institutions.staffIds(routedTo.id, orm), msg('Private report routed to your team'), work.codeTitle);
        else if (leader) work.notify(leader.id, msg('Private report in {place}: it came to you, not the local leaders', where), work.codeTitle);
        else work.notifyAll((await orm.User.select('id').where({ role: 'admin', status: 'active' }).all()).map((u) => u.id), msg('Private report with nobody to handle it'), work.codeTitle);
        await this.workflow.save(work);
        return row.id;
      }
      // Everyone in charge hears of it now, and which office has it: the leader handling it, the leaders
      // of every office above (who can take it over), and the institution in charge of its type.
      work.notify(leader?.id, msg('{category} report in {place}: your office is handling it', where), work.codeTitle);
      const handledBy = msg('{category} report in {place}: {office} is handling it', { ...where, office: officeCode(input.place, level) });
      work.notifyAll(
        chain.filter((o) => levelRank(o.level) > levelRank(level)).map((o) => o.leader?.id),
        handledBy,
        work.codeTitle,
      );
      if (routedTo) work.notifyAll(await this.institutions.staffIds(routedTo.id, orm), msg('New report routed to you'), work.codeTitle);
      else if (inCharge) work.notifyAll(await this.institutions.staffIds(inCharge.id, orm), handledBy, work.codeTitle);
      await this.workflow.save(work);
      return row.id;
    });
    await this.cache.invalidate('reports');
    return this.reports.detail(actor, id);
  }

  /** The reporter corrects their report while nobody has acted on it. */
  async edit(actor: AuthUser, id: string, patch: EditReportDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'edit', (w) => {
      const r = w.report;
      if (patch.title === r.title && patch.description === r.description && patch.address === r.address) return;
      w.set({ title: patch.title, description: patch.description, address: patch.address });
      w.event('note', msg('The reporter edited the report'));
      w.audit(msg('Edited a report'));
    });
    return this.reports.detail(actor, id);
  }

  /** The reporter withdraws it while nobody has acted on it; administrators delete any report. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    await this.workflow.run(actor, id, 'delete', async (w) => {
      await w.orm.Report.where({ id }).deleteFirst();
      w.removed = true;
      w.logModeration({ action: 'report_deleted', targetLabel: w.codeTitle });
      w.auditAs({ area: 'moderation', action: msg('Deleted a report'), target: w.codeTitle });
    });
  }

  async setStatus(actor: AuthUser, id: string, { status, note }: StatusChangeDto): Promise<ReportDetailDto> {
    const changed = await this.workflow.run(actor, id, 'setStatus', async (w) => {
      const r = w.report;
      if (r.status === status) return null;
      if (status === 'closed' && !note) throw new BadRequestException('Say why the report is closed: the reporter is shown the reason');
      w.set({ status });
      // Starting work on a report handed to your institution makes it yours, unless someone already has it.
      if (status === 'in_progress' && !r.assigneeId && actor.role === 'institution' && actor.institutionId === r.institutionId) w.set({ assigneeId: actor.id });
      if (status === 'closed') w.set({ closedReason: note! });
      w.event('status', STATUS_LABEL[status], note);
      w.audit(msg('Changed the status'), STATUS_LABEL[status]);
      const title = msg('{code} status: {status}', { code: w.code, status });
      w.notify(r.authorId, title, note || r.title);
      await w.notifyFollowers(title, note || r.title);
      if (status === 'resolved') this.askIfFixed(w);
      return { authorId: r.authorId, code: w.code };
    });
    if (changed?.authorId && changed.authorId !== actor.id) void this.textReporter(changed.authorId, id, changed.code, status);
    return this.reports.detail(actor, id);
  }

  /**
   * Tells the reporter by SMS that work started, or that the report was resolved or closed, when they chose SMS
   * and Umusanzu Wanjye can send texts. Sent after the answer; a text that does not go out is logged, never thrown.
   */
  private async textReporter(authorId: string, reportId: string, code: string, status: StatusChangeDto['status']) {
    const text = status === 'in_progress' ? SMS.started : status === 'resolved' ? SMS.resolved : status === 'closed' ? SMS.closed : undefined;
    if (!text || !this.sms.available) return;
    try {
      const author = await this.db.orm.User.select('phone', 'prefSms', 'status').where({ id: authorId }).first();
      if (!author?.prefSms || author.status !== 'active' || !author.phone || !normalizePhone(author.phone)) return;
      const link = `${this.config.get('APP_URL', { infer: true }).replace(/\/$/, '')}/reports/${reportId}`;
      await this.sms.send(author.phone, smsText(text, 'rw', { code, link }));
    } catch (error) {
      this.logger.error('Status text not sent', { reportId, error: error instanceof Error ? error.message : String(error) });
    }
  }

  /** Files a report under another type. The institution in charge follows the type. */
  async setCategory(actor: AuthUser, id: string, { category }: CategoryChangeDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'classify', (w) => {
      const from = w.report.category;
      if (from === category) return;
      w.set({ category });
      const moved = msg('Moved from {fromCategory} to {category}', { fromCategory: from, category });
      w.event('note', moved);
      w.audit(msg('Changed the category'), moved);
      w.notify(w.report.authorId, msg('{code} was filed under {category}', { code: w.code, category }), msg('It now goes to the institution in charge of that kind of report.'));
    });
    return this.reports.detail(actor, id);
  }

  async setPriority(actor: AuthUser, id: string, { priority }: PriorityChangeDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'classify', (w) => {
      if (w.report.priority === priority) return;
      w.set({ priority });
      const label = msg('Priority changed to {priority}', { priority });
      w.event('priority', label);
      w.audit(msg('Changed the priority'), label);
    });
    return this.reports.detail(actor, id);
  }

  /** After a fix, the reporter is asked whether the problem is really gone. */
  askIfFixed(w: ReportWork) {
    w.notify(
      w.report.authorId,
      msg('Is {code} really fixed?', { code: w.code }),
      msg('Tell us how it went. If the problem is still there, the report goes back to the office.'),
    );
  }
}
