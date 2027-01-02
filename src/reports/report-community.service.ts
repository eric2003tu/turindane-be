import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { and } from '@prisma/orm-postgres/orm-client';
import { changed, onlyChanged, yesNo } from '../audit/audit-changes.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { newId } from '../common/batch.js';
import { reportHref } from '../domain/selectors.js';
import { msg } from '../domain/text.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { MediaService } from '../media/media.service.js';
import { UsersRepository } from '../users/users.repository.js';
import { ReportPolicy } from './report.policy.js';
import { ReportWorkflow } from './report-workflow.service.js';
import type { AddPhotosDto, FlagReportDto, ModerationReasonDto, NewCommentDto, OptionalReasonDto, ReportDetailDto, ReportVerdictDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** Most photos one report keeps, from the reporter and the people handling it together. */
const MAX_PHOTOS_PER_REPORT = 30;

/** The same comment again within this time is a double send, not something new to say. */
const REPEAT_WINDOW_MS = 10 * 60_000;

/** What neighbours and administrators do around a report: talk, confirm, follow, flag, add photos, rate. */
@Injectable()
export class ReportCommunityService {
  constructor(
    private readonly workflow: ReportWorkflow,
    private readonly reports: ReportsService,
    private readonly institutions: InstitutionsRepository,
    private readonly users: UsersRepository,
    private readonly media: MediaService,
    private readonly authorization: AuthorizationService,
    private readonly cache: CacheService,
  ) {}

  /** A comment; from anyone but a resident it is an official update. */
  async addComment(actor: AuthUser, id: string, { body }: NewCommentDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'comment', async (w) => {
      // Posting it twice would also notify the reporter and every follower twice.
      const repeated = await w.orm.ReportComment.select('id')
        .where((c) => and(c.reportId.eq(id), c.authorId.eq(actor.id), c.body.eq(body), c.createdAt.gte(new Date(w.at.getTime() - REPEAT_WINDOW_MS))))
        .first();
      if (repeated) throw new ConflictException('You already posted this comment.');
      const official = actor.role !== 'resident';
      await w.orm.ReportComment.create({ reportId: id, authorId: actor.id, body, official, createdAt: w.at });
      if (official) w.event('note', msg('Official update from {name}', { name: actor.name }));
      w.audit(official ? msg('Posted an official update') : msg('Commented on a report'), body.slice(0, 140), [changed(official ? 'Official update' : 'Comment', null, body, 'words')]);
      const title = official ? msg('Official update on {code}', { code: w.code }) : msg('New comment on {code}', { code: w.code });
      const kind = official ? 'report' : 'comment';
      w.notify(w.report.authorId, title, body.slice(0, 90), kind);
      await w.notifyFollowers(title, body.slice(0, 90), kind);
    });
    return this.reports.detail(actor, id);
  }

  async removeComment(actor: AuthUser, id: string, commentId: string, { reason }: ModerationReasonDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'moderate', async (w) => {
      w.touch = false;
      const comment = await w.orm.ReportComment.where({ id: commentId, reportId: id }).first();
      if (!comment) throw new NotFoundException('Comment not found');
      await w.orm.ReportComment.where({ id: commentId }).deleteFirst();
      const label = msg('Comment on {code}', { code: w.code });
      w.logModeration({ action: 'comment_removed', targetLabel: label, reason });
      w.auditAs({
        area: 'moderation',
        action: msg('Removed a comment'),
        target: label,
        href: `/admin/reports/${id}`,
        detail: reason,
        changes: [changed(comment.official ? 'Official update' : 'Comment', comment.body, null, 'words')],
      });
    });
    return this.reports.detail(actor, id);
  }

  /** A neighbour confirms the problem (on), or takes it back (off). Not news to followers. */
  async setUpvote(actor: AuthUser, id: string, on: boolean): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, on ? 'upvote' : null, async (w) => {
      w.touch = false;
      const mine = w.orm.ReportUpvote.where({ reportId: id, userId: actor.id });
      // Logged only when it changes something, so a second tap adds nothing.
      const had = !!(await mine.first());
      if (had === on) return;
      if (on) await w.orm.ReportUpvote.create({ reportId: id, userId: actor.id });
      else await mine.deleteAll();
      w.audit(on ? msg('Confirmed a report') : msg('Took back their confirmation'), undefined, [changed('Confirmed', yesNo(had), yesNo(on))]);
    });
    return this.reports.detail(actor, id);
  }

  /** Follows a report (on) to hear about every change, or stops (off). */
  async setFollow(actor: AuthUser, id: string, on: boolean): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, on ? 'follow' : null, async (w) => {
      w.touch = false;
      const mine = w.orm.ReportFollower.where({ reportId: id, userId: actor.id });
      const had = !!(await mine.first());
      if (!on) {
        if (!had) return;
        await mine.deleteAll();
        w.audit(msg('Stopped following a report'), undefined, [changed('Following', yesNo(true), yesNo(false))]);
        return;
      }
      if (had) await mine.updateAll({ seenAt: w.at });
      else {
        await w.orm.ReportFollower.create({ reportId: id, userId: actor.id, seenAt: w.at });
        w.audit(msg('Followed a report'), undefined, [changed('Following', yesNo(false), yesNo(true))]);
      }
    });
    return this.reports.detail(actor, id);
  }

  /** Tells the administrators something is wrong with a post. */
  async flag(actor: AuthUser, id: string, { reason }: FlagReportDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'flag', async (w) => {
      w.touch = false;
      w.set({ flagReason: reason, flaggedById: actor.id, flaggedAt: w.at });
      w.audit(msg('Flagged a report'), reason);
      for (const admin of await this.users.admins(w.orm)) {
        w.notifications.push({ userId: admin.id, kind: 'moderation', title: msg('{code} was flagged', { code: w.code }), body: reason, href: `/admin/flagged?focus=${id}` });
      }
    });
    return this.reports.detail(actor, id);
  }

  async clearFlag(actor: AuthUser, id: string, { reason }: OptionalReasonDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'moderate', (w) => {
      w.touch = false;
      if (!w.report.flaggedAt) return;
      w.set({ flagReason: null, flaggedById: null, flaggedAt: null });
      w.logModeration({ action: 'flag_cleared', targetLabel: w.codeTitle, reason });
      w.auditAs({ area: 'moderation', action: msg('Cleared a flag'), target: w.codeTitle, href: `/admin/reports/${id}`, detail: reason });
    });
    return this.reports.detail(actor, id);
  }

  /** Takes a report off the public list; its reporter still sees it, and why. */
  async unpublish(actor: AuthUser, id: string, { reason }: ModerationReasonDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'moderate', (w) => {
      w.set({ status: 'closed', closedReason: reason, hidden: true, flagReason: null, flaggedById: null, flaggedAt: null });
      w.event('status', msg('Taken off the public list'), reason);
      w.logModeration({ action: 'unpublished', targetLabel: w.codeTitle, reason });
      w.auditAs({ area: 'moderation', action: msg('Unpublished a report'), target: w.codeTitle, href: `/admin/reports/${id}`, detail: reason });
      w.notify(w.report.authorId, msg('{code} was taken off the public list', { code: w.code }), reason);
    });
    return this.reports.detail(actor, id);
  }

  /** Adds photos to a report. The people handling it can mark them as showing the finished fix. */
  async addPhotos(actor: AuthUser, id: string, { photos, stage }: AddPhotosDto): Promise<ReportDetailDto> {
    await this.media.assertUsable(actor, photos);
    await this.workflow.run(actor, id, null, async (w) => {
      await this.authorization.authorize(ReportPolicy, 'addPhotos', actor, w.report, stage);
      const existing = await w.orm.ReportPhoto.where({ reportId: id }).aggregate((a) => ({ count: a.count() }));
      if (Number(existing.count) + photos.length > MAX_PHOTOS_PER_REPORT) throw new BadRequestException(`A report keeps up to ${MAX_PHOTOS_PER_REPORT} photos`);
      await w.tx.execute(
        w.tx.sql.public.ReportPhoto.insert(photos.map((src, i) => ({ id: newId(), reportId: id, src, stage, byId: actor.id, at: new Date(w.at.getTime() + i) }))).build(),
      );
      const fix = stage === 'after';
      const had = Number(existing.count);
      w.event('photos', fix ? msg('Photos of the fix added') : msg('Photos added'));
      w.audit(fix ? msg('Added photos of the fix') : msg('Added photos'), msg('{count} photos', { count: String(photos.length) }), [
        changed('Photos', msg('{count} photos', { count: String(had) }), msg('{count} photos', { count: String(had + photos.length) })),
        ...photos.map((src) => changed(fix ? 'Photo of the fix' : 'Photo', null, src, 'image')),
      ]);
      const title = fix ? msg('Photos of the fix on {code}', { code: w.code }) : msg('New photos on {code}', { code: w.code });
      if (actor.id !== w.report.authorId) w.notify(w.report.authorId, title, w.codeTitle);
      await w.notifyFollowers(title, w.codeTitle);
    });
    return this.reports.detail(actor, id);
  }

  /** Its uploader takes a photo off a report; administrators can, for privacy or safety. */
  async removePhoto(actor: AuthUser, id: string, photoId: string, { reason }: OptionalReasonDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, null, async (w) => {
      const photo = await w.orm.ReportPhoto.where({ id: photoId, reportId: id }).first();
      if (!photo) throw new NotFoundException('Photo not found');
      const own = photo.byId === actor.id;
      if (!own && actor.role !== 'admin') throw new ForbiddenException('Only the person who added a photo, or an administrator, can remove it');
      await w.orm.ReportPhoto.where({ id: photoId }).deleteFirst();
      w.event('photos', own ? msg('Photo removed') : msg('Photo removed by an administrator'), reason);
      w.audit(own ? msg('Removed their photo') : msg('Removed a photo'), reason, [changed(photo.stage === 'after' ? 'Photo of the fix' : 'Photo', photo.src, null, 'image')]);
      if (!own) {
        w.logModeration({ action: 'photo_removed', targetLabel: msg('Photo on {code}', { code: w.code }), reason, targetHref: reportHref('admin', id) });
        w.notify(photo.byId, msg('A photo you added to {code} was removed', { code: w.code }), reason || w.codeTitle);
      }
    });
    return this.reports.detail(actor, id);
  }

  /**
   * The reporter rates how the report was handled. Saying a resolved report
   * is not fixed sends it back to the office. One verdict per person and
   * report: a new one replaces the old.
   */
  async giveFeedback(actor: AuthUser, id: string, { rating, fixed, comment }: ReportVerdictDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'giveFeedback', async (w) => {
      const r = w.report;
      const reopen = fixed === false && r.status === 'resolved';
      const earlier = await w.orm.Feedback.where({ reportId: id, userId: actor.id }).first();
      await w.orm.Feedback.where({ reportId: id, userId: actor.id }).deleteAll();
      await w.orm.Feedback.create({ userId: actor.id, reportId: id, rating, fixed: fixed ?? null, comment: comment || null, reopened: reopen, at: w.at });
      w.event('feedback', msg('The reporter rated the response {rating} out of 5', { rating: String(rating) }), comment);
      const teamId = r.institutionId ?? r.inChargeId;
      const staff = [r.leaderId, ...(teamId ? await this.institutions.staffIds(teamId, w.orm) : [])];
      const score = msg('{rating} out of 5', { rating: String(rating) });
      if (reopen) {
        w.set({ status: 'received' });
        w.event('status', msg('Reopened: the reporter says it is not fixed'));
        w.notifyAll(staff, msg('{code} was reopened', { code: w.code }), comment || msg('The reporter says the problem is still there.'));
      } else {
        w.notifyAll(staff, msg('New feedback on {code}', { code: w.code }), score);
      }
      const fixedText = (value: boolean | null | undefined) => (value === null || value === undefined ? null : yesNo(value));
      w.audit(reopen ? msg('Reopened a report: not fixed') : msg('Rated how a report was handled'), score, onlyChanged([
        changed('Rating', earlier ? msg('{rating} out of 5', { rating: String(earlier.rating) }) : null, score),
        changed('Fixed', fixedText(earlier?.fixed), fixedText(fixed)),
        changed('Their comment', earlier?.comment, comment || null, 'words'),
      ]));
    });
    await this.cache.invalidate('feedback');
    return this.reports.detail(actor, id);
  }
}
