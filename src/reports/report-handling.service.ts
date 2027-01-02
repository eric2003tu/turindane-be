import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { newId } from '../common/batch.js';
import { placeOf } from '../common/place.dto.js';
import { storeText } from '../common/text.js';
import { officeCode } from '../domain/hierarchy.js';
import { reportHref } from '../domain/selectors.js';
import { msg } from '../domain/text.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { OfficesService } from '../users/offices.service.js';
import { ReportWorkflow, STATUS_LABEL } from './report-workflow.service.js';
import type { AssignDto, EscalateDto, NoteDto, ReportDetailDto, RequiredNoteDto, UpdateRequestDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** Moving a report between the offices of local government and the institutions. */
@Injectable()
export class ReportHandlingService {
  constructor(
    private readonly workflow: ReportWorkflow,
    private readonly reports: ReportsService,
    private readonly offices: OfficesService,
    private readonly institutions: InstitutionsRepository,
  ) {}

  /** Hands a report to an institution, with a message to its shared inbox. */
  async escalate(actor: AuthUser, id: string, { institutionId, note }: EscalateDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'escalate', async (w) => {
      const inst = await this.institutions.findById(institutionId, w.orm);
      if (!inst) throw new BadRequestException('No institution has that id');
      // Nobody would see it there: the report stays with the leader rather than go to an empty inbox.
      if (inst.staff === 0) throw new BadRequestException('This institution has nobody on Umusanzu Wanjye yet. Keep the report, or hand it to another institution.');
      const r = w.report;
      // Another institution's team takes over, so whoever had it before no longer does.
      if (r.institutionId !== institutionId) w.set({ assigneeId: null });
      w.set({ institutionId });
      w.event('escalated', msg('Escalated to {name}', { name: inst.name }), note);
      w.audit(msg('Handed a report to an institution'), inst.name);
      await w.orm.Message.create({
        toInstitutionId: institutionId,
        fromId: actor.id,
        reportId: r.id,
        subject: storeText(msg('Escalation: {title}', { title: r.title })),
        body: storeText(note || msg('Please take over {code}. Details are on the report page.', { code: w.code })),
        read: false,
        createdAt: w.at,
        lastActivityAt: w.at,
      });
      w.notifyAll(await this.institutions.staffIds(institutionId, w.orm), msg('New escalation from {name}', { name: actor.name }), w.codeTitle);
      const title = msg('{code} was sent to {name}', { code: w.code, name: inst.shortName });
      w.notify(r.authorId, title, msg('{name} will handle your report.', { name: inst.name }));
      await w.notifyFollowers(title, msg('{name} will handle the report.', { name: inst.name }));
    });
    return this.reports.detail(actor, id);
  }

  /** Passes a report from the office handling it to the next office up. */
  async escalateUp(actor: AuthUser, id: string, { note }: RequiredNoteDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'escalateUp', async (w) => {
      const r = w.report;
      // An office with nobody on Umusanzu Wanjye is skipped: the report goes to the nearest leader above.
      const next = (await this.offices.above(placeOf(r), r.level, w.orm)).find((o) => o.leader);
      if (!next?.leader) throw new BadRequestException('No office above yours has a leader on Umusanzu Wanjye yet.');
      const leader = next.leader;
      const office = officeCode(placeOf(r), next.level);
      w.set({ level: next.level, leaderId: leader.id });
      w.event('escalated', msg('Escalated to {office}', { office }), note);
      w.audit(msg('Escalated a report'), msg('Escalated to {office}', { office }));
      w.notify(leader.id, msg('{code} was escalated to you', { code: w.code }), w.codeTitle);
      w.notify(r.authorId, msg('{code} moved up to {office}', { code: w.code, office }), msg('A higher office is now handling your report.'));
    });
    return this.reports.detail(actor, id);
  }

  /** A leader above the office handling a report takes it on themselves. */
  async takeOver(actor: AuthUser, id: string, { note }: NoteDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'takeOver', (w) => {
      const previous = w.report.leaderId;
      const office = officeCode(placeOf(actor), actor.leaderLevel!);
      w.set({ level: actor.leaderLevel!, leaderId: actor.id });
      w.event('escalated', msg('Taken over by {office}', { office }), note);
      w.audit(msg('Took over a report'), msg('Taken over by {office}', { office }));
      w.notify(previous, msg('{office} took over {code}', { office, code: w.code }), w.codeTitle);
    });
    return this.reports.detail(actor, id);
  }

  /** The institution in charge of a report's type takes it on without waiting for a leader to hand it over. */
  async takeCharge(actor: AuthUser, id: string): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'takeCharge', async (w) => {
      const inst = (await this.institutions.findById(actor.institutionId!, w.orm))!;
      const r = w.report;
      w.set({ institutionId: inst.id, assigneeId: actor.id });
      w.event('assigned', msg('{name} took charge of the report', { name: inst.name }));
      // Work starts with it: the timeline says so, and the progress bar dates the step from it.
      if (r.status === 'received') {
        w.set({ status: 'in_progress' });
        w.event('status', STATUS_LABEL.in_progress);
      }
      w.audit(msg('Took charge of a report'), inst.name);
      w.notify(r.leaderId, msg('{name} took charge of {code}', { name: inst.shortName, code: w.code }), w.codeTitle);
      w.notify(r.authorId, msg('{code} was sent to {name}', { code: w.code, name: inst.shortName }), msg('{name} will handle your report.', { name: inst.name }));
    });
    return this.reports.detail(actor, id);
  }

  /** Gives a report to one member of the institution handling it, or to nobody in particular. */
  async assign(actor: AuthUser, id: string, { userId }: AssignDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'assign', async (w) => {
      const r = w.report;
      if (!r.institutionId) throw new BadRequestException('Hand the report to an institution first');
      if ((r.assigneeId ?? null) === userId) return;
      const user = userId ? await w.orm.User.where({ id: userId, institutionId: r.institutionId, role: 'institution', status: 'active' }).first() : null;
      if (userId && !user) throw new BadRequestException('Choose an active member of the institution handling the report');
      w.set({ assigneeId: user?.id ?? null });
      w.event('assigned', user ? msg('Assigned to {name}', { name: user.name }) : msg('No longer assigned to anyone'));
      w.audit(msg('Assigned a report'), user?.name ?? msg('Nobody'));
      if (user) w.notify(user.id, msg('{code} was assigned to you', { code: w.code }), w.codeTitle);
    });
    return this.reports.detail(actor, id);
  }

  /** The institution gives the report back to the community leader. */
  async returnToLeader(actor: AuthUser, id: string, { note }: RequiredNoteDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'returnToLeader', async (w) => {
      const r = w.report;
      const inst = r.institutionId ? await this.institutions.findById(r.institutionId, w.orm) : null;
      w.set({ institutionId: null, assigneeId: null, status: 'received' });
      w.event('assigned', msg('Returned to the community leader by {name}', { name: inst?.shortName ?? '' }), note);
      w.audit(msg('Returned a report to the leader'), note);
      w.notify(r.leaderId, msg('{code} was returned to you', { code: w.code }), note || r.title);
    });
    return this.reports.detail(actor, id);
  }

  /**
   * An institution asks one or more offices, from the cell up to the
   * province, how far a report has got. Each office gets its own message;
   * their replies show up on the report.
   */
  async requestUpdate(actor: AuthUser, id: string, { levels, body }: UpdateRequestDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'requestUpdate', async (w) => {
      const r = w.report;
      const inst = await this.institutions.findById(actor.institutionId!, w.orm);
      const chain = await this.offices.chainFor(placeOf(r), w.orm);
      const batch = newId();
      const asked = levels.flatMap((level) => {
        const leader = chain.find((o) => o.level === level)?.leader;
        return leader ? [{ level, leader }] : [];
      });
      if (asked.length === 0) throw new BadRequestException('None of these offices has a leader on the platform yet');
      for (const { level, leader } of asked) {
        await w.orm.Message.create({
          toUserId: leader.id,
          fromId: actor.id,
          reportId: r.id,
          followUpBatch: batch,
          followUpInstitutionId: actor.institutionId!,
          followUpLevel: level,
          subject: storeText(msg('Update request: {code}', { code: w.code })),
          body: storeText(body),
          read: false,
          createdAt: w.at,
          lastActivityAt: w.at,
        });
        w.notifications.push({
          userId: leader.id,
          kind: 'message',
          title: msg('Update requested on {code}', { code: w.code }),
          body: msg('{name} would like to know how far it is.', { name: inst?.name ?? actor.name }),
          href: reportHref('leader', r.id),
        });
      }
      w.event('followup', msg('{name} asked for an update', { name: inst?.name ?? actor.name }), body);
      w.audit(msg('Asked offices for an update'), asked.map(({ level }) => officeCode(placeOf(r), level)).join(', '));
    });
    return this.reports.detail(actor, id);
  }
}
