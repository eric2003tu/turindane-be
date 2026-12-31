import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import type { Scalars } from '@prisma/orm-postgres/components/runtime';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { unique } from '../common/batch.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { placeOf } from '../common/place.dto.js';
import { asText, storeText } from '../common/text.js';
import { ROLE_MAP } from '../domain/catalog.js';
import { officeCode } from '../domain/hierarchy.js';
import { reportHref } from '../domain/selectors.js';
import { msg, type Text } from '../domain/text.js';
import type { Role } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { NotificationsService, type NotificationInput } from '../notifications/notifications.service.js';
import type { Models } from '../prisma/contract.d.js';
import type { Orm } from '../prisma/db.js';
import { ReportWorkflow } from '../reports/report-workflow.service.js';
import { codeOf } from '../reports/reports.types.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import type { PersonDto } from '../users/users.dto.js';
import type { ContactDto, ContactTopic, GuestSenderDto, OfficeAnswerDto, MessageDto, MessageFiguresDto, MessagesQueryDto, NewMessageDto, NewReplyDto, RecipientDto, ThreadDto, UnreadCountDto } from './messages.dto.js';

type MessageRow = Scalars<Models.public_Message>;
type ReplyRow = Scalars<Models.public_MessageReply>;
const INSTITUTION = 'institution:';
/** Most follow-up requests a leader's "not answered yet" list looks through. */
const UNANSWERED_SCAN = 500;

/** Where someone reads their messages: a resident's home page, everyone else's inbox. */
const inboxOf = (role: Role) => `${ROLE_MAP[role].home}${role === 'resident' ? '' : '/inbox'}`;
const recipientOf = (m: MessageRow) => (m.toInstitutionId ? `${INSTITUTION}${m.toInstitutionId}` : (m.toUserId ?? ''));
/** The subject a contact-form message arrives with, by its topic. */
const CONTACT_SUBJECT: Record<ContactTopic, Text> = {
  question: msg('Contact form: a question'),
  problem: msg('Contact form: a problem with the site'),
  privacy: msg('Contact form: personal data'),
  partnership: msg('Contact form: working together'),
  other: msg('Contact form: something else'),
};
const guestOf = (m: MessageRow) => (m.guest && typeof m.guest === 'object' ? (m.guest as unknown as GuestSenderDto) : undefined);

/** True once the leader asked has written back at least once. */
const answered = (m: MessageRow, replies: Pick<ReplyRow, 'fromId'>[]) => replies.some((r) => r.fromId === m.toUserId);

/**
 * Messages between leaders, institutions and administrators. An institution
 * has one shared inbox, `institution:<id>`, that all its staff read.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly institutions: InstitutionsRepository,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly reports: ReportWorkflow,
    private readonly cache: CacheService,
  ) {}

  async list(actor: AuthUser, query: MessagesQueryDto): Promise<Page<MessageDto>> {
    const scoped = () =>
      (query.box === 'sent' ? this.db.orm.Message.where({ fromId: actor.id }) : this.inboxOf(actor))
        .with((q) => query.unread === true && q.where({ read: false }))
        .with((q) => (query.followUps === true || query.unanswered === true) && q.where((m) => m.followUpBatch.isNotNull()))
        .with((q) => query.followUps === false && query.unanswered !== true && q.where((m) => m.followUpBatch.isNull()))
        .with((q) => !!query.reportId && q.where({ reportId: query.reportId! }))
        // Subject and body are stored as JSON (plain text or a message key), so they are searched as text.
        .with((q) => !!query.q && q.where((m, { fns }) => or(fns.ilike(fns.raw`${m.subject}::text`.returns('pg/text@1'), `%${query.q}%`), fns.ilike(fns.raw`${m.body}::text`.returns('pg/text@1'), `%${query.q}%`))));
    const newestFirst = () => scoped().orderBy([(m) => m.lastActivityAt.desc(), (m) => m.id.desc()]);
    const { offset, limit } = pageWindow(query);

    if (query.unanswered === true) {
      // "Answered" is about replies, so it is worked out here; a leader has few open requests.
      const candidates = await newestFirst().limit(UNANSWERED_SCAN).all();
      const replies = await this.repliesOf(candidates.map((m) => m.id));
      const open = candidates.filter((m) => !answered(m, replies.get(m.id) ?? []));
      return toPage(await this.withRefs(this.toDtos(open.slice(offset, offset + limit), replies)), open.length, query);
    }
    const [rows, totals] = await Promise.all([newestFirst().offset(offset).limit(limit).all(), scoped().aggregate((a) => ({ count: a.count() }))]);
    return toPage(await this.withRefs(this.toDtos(rows, await this.repliesOf(rows.map((m) => m.id)))), Number(totals.count), query);
  }

  /** Puts names and the report on a page of messages, two queries for the whole page. */
  private async withRefs(dtos: MessageDto[]): Promise<MessageDto[]> {
    const ids = unique(dtos.flatMap((m) => [m.fromId || null, m.to.startsWith('institution:') ? null : m.to]));
    const reportIds = unique(dtos.map((m) => m.reportId));
    const [users, reports] = await Promise.all([
      ids.length ? this.users.findMany(ids) : Promise.resolve([]),
      reportIds.length ? this.db.orm.Report.select('id', 'number', 'title').where((r) => r.id.in(reportIds)).all() : Promise.resolve([]),
    ]);
    const person = new Map(users.map((u) => [u.id, toPersonDto(u)]));
    const report = new Map(reports.map((r) => [r.id, { id: r.id, code: codeOf(r), title: r.title }]));
    return dtos.map((m) => ({ ...m, from: person.get(m.fromId), recipient: person.get(m.to), report: m.reportId ? report.get(m.reportId) : undefined }));
  }

  async counts(actor: AuthUser): Promise<UnreadCountDto> {
    const [unread, requests] = await Promise.all([
      this.inboxOf(actor).where({ read: false }).aggregate((a) => ({ count: a.count() })),
      actor.role === 'leader' ? this.db.orm.Message.where((m) => and(m.toUserId.eq(actor.id), m.followUpBatch.isNotNull())).limit(UNANSWERED_SCAN).all() : Promise.resolve([]),
    ]);
    const replies = await this.repliesOf(requests.map((m) => m.id));
    return { unread: Number(unread.count), openRequests: requests.filter((m) => !answered(m, replies.get(m.id) ?? [])).length };
  }

  /** The inbox in numbers. "Ours" counts a teammate's reply in an institution's shared inbox. */
  async figures(actor: AuthUser): Promise<MessageFiguresDto> {
    const [inbox, unread, sent, recent, team] = await Promise.all([
      this.inboxOf(actor).aggregate((a) => ({ count: a.count() })),
      this.inboxOf(actor).where({ read: false }).aggregate((a) => ({ count: a.count() })),
      this.db.orm.Message.where({ fromId: actor.id }).aggregate((a) => ({ count: a.count() })),
      this.inboxOf(actor).orderBy([(m) => m.lastActivityAt.desc(), (m) => m.id.desc()]).limit(UNANSWERED_SCAN).all(),
      actor.institutionId ? this.institutions.staffIds(actor.institutionId) : Promise.resolve([]),
    ]);
    const ours = new Set([actor.id, ...team]);
    const replies = await this.repliesOf(recent.map((m) => m.id));
    let waiting = 0;
    const hours: number[] = [];
    for (const m of recent) {
      // A contact-form message is answered by email or phone, so it never waits on a reply here.
      if (m.guest) continue;
      const list = replies.get(m.id) ?? [];
      const last = list.length ? list[list.length - 1].fromId : m.fromId;
      if (!last || !ours.has(last)) waiting++;
      if (m.fromId && ours.has(m.fromId)) continue;
      const first = list.find((r) => r.fromId && ours.has(r.fromId));
      if (first) hours.push((first.createdAt.getTime() - m.createdAt.getTime()) / 3_600_000);
    }
    return {
      inbox: Number(inbox.count),
      unread: Number(unread.count),
      sent: Number(sent.count),
      waiting,
      replyHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : undefined,
    };
  }

  /** The latest answers offices gave to the requests for news the actor's institution sent, newest first. */
  async answers(actor: AuthUser, limit: number): Promise<OfficeAnswerDto[]> {
    const institutionId = actor.institutionId;
    if (!institutionId) throw new ForbiddenException('Only institution staff ask offices for news');
    const asked = await this.db.orm.Message.where((m) => and(m.followUpInstitutionId.eq(institutionId), m.followUpBatch.isNotNull()))
      .orderBy([(m) => m.lastActivityAt.desc(), (m) => m.id.desc()])
      .limit(UNANSWERED_SCAN)
      .all();
    const replies = await this.repliesOf(asked.map((m) => m.id));
    const found = asked
      .flatMap((m) => (replies.get(m.id) ?? []).filter((r) => !!r.fromId && r.fromId === m.toUserId).map((reply) => ({ m, reply })))
      .sort((a, b) => b.reply.createdAt.getTime() - a.reply.createdAt.getTime())
      .slice(0, limit);
    const reportIds = unique(found.map((x) => x.m.reportId));
    const leaderIds = unique(found.map((x) => x.reply.fromId));
    const [reports, users] = await Promise.all([
      reportIds.length ? this.db.orm.Report.where((r) => r.id.in(reportIds)).all() : Promise.resolve([]),
      leaderIds.length ? this.users.findMany(leaderIds) : Promise.resolve([]),
    ]);
    const report = new Map(reports.map((r) => [r.id, r]));
    const person = new Map(users.map((u) => [u.id, toPersonDto(u)]));
    return found.flatMap(({ m, reply }) => {
      const r = m.reportId ? report.get(m.reportId) : undefined;
      if (!r || !m.followUpLevel) return [];
      return [
        {
          id: reply.id,
          messageId: m.id,
          report: { id: r.id, code: codeOf(r), title: r.title },
          office: officeCode(placeOf(r), m.followUpLevel),
          leader: person.get(reply.fromId!),
          body: reply.body,
          createdAt: reply.createdAt.toISOString(),
        },
      ];
    });
  }

  /** Leaders and institutions to write to. Nothing typed: the institutions. */
  async recipients(actor: AuthUser, q?: string): Promise<RecipientDto[]> {
    const LIMIT = 8;
    const text = q?.trim().toLowerCase() ?? '';
    const institutions = (await this.institutions.all())
      .filter((i) => i.id !== actor.institutionId && (!text || `${i.name} ${i.shortName}`.toLowerCase().includes(text)))
      .slice(0, LIMIT)
      .map((i): RecipientDto => ({ to: `${INSTITUTION}${i.id}`, name: i.name, kind: 'institution', shortName: i.shortName }));
    if (!text) return institutions.slice(0, 6);
    const pattern = `%${text}%`;
    const leaders = await this.db.orm.User.where({ role: 'leader', status: 'active' })
      .where((u) => and(u.id.neq(actor.id), or(u.name.ilike(pattern), u.district.ilike(pattern), u.sector.ilike(pattern), u.cell.ilike(pattern))))
      .orderBy([(u) => u.name.asc(), (u) => u.id.asc()])
      .limit(LIMIT)
      .all();
    const offices = leaders.map((u): RecipientDto => ({ to: u.id, name: u.name, kind: 'office', office: officeCode(placeOf(u), u.leaderLevel ?? 'cell') }));
    return [...institutions, ...offices].slice(0, LIMIT);
  }

  async thread(actor: AuthUser, id: string): Promise<ThreadDto> {
    const message = await this.require(actor, id);
    const replies = (await this.repliesOf([id])).get(id) ?? [];
    const report = message.reportId ? await this.db.orm.Report.select('id', 'number', 'title').where({ id: message.reportId }).first() : null;
    const people: Record<string, PersonDto> = {};
    for (const u of await this.users.findMany(unique([message.fromId, message.toUserId, ...replies.map((r) => r.fromId)]))) people[u.id] = toPersonDto(u);
    const dto = this.toDtos([message], new Map([[id, replies]]))[0];
    return {
      ...dto,
      from: people[dto.fromId],
      recipient: people[dto.to],
      replies: replies.map((r) => ({ id: r.id, fromId: r.fromId ?? '', body: r.body, createdAt: r.createdAt.toISOString() })),
      people,
      report: report ? { id: report.id, code: codeOf(report), title: report.title } : undefined,
      incoming: this.isRecipient(message, actor),
    };
  }

  /** Starts a conversation with an active leader, or with an institution's shared inbox. */
  async send(actor: AuthUser, input: NewMessageDto): Promise<ThreadDto> {
    const institutionId = input.to.startsWith(INSTITUTION) ? input.to.slice(INSTITUTION.length) : undefined;
    let recipients: string[];
    let name: string;
    if (institutionId) {
      if (institutionId === actor.institutionId) throw new BadRequestException('You cannot write to your own institution’s inbox');
      const inst = await this.institutions.findById(institutionId);
      if (!inst) throw new BadRequestException('No institution has that id');
      recipients = await this.institutions.staffIds(institutionId);
      name = inst.name;
    } else {
      if (input.to === actor.id) throw new BadRequestException('You cannot write to yourself');
      const leader = await this.db.orm.User.where({ id: input.to, role: 'leader', status: 'active' }).first();
      if (!leader) throw new BadRequestException('Write to an active leader, or to an institution (institution:<id>)');
      recipients = [leader.id];
      name = leader.name;
    }
    if (input.reportId && !(await this.db.orm.Report.select('id').where({ id: input.reportId }).first())) throw new BadRequestException('No report has that id');
    const id = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const now = new Date();
      const row = await orm.Message.create({
        toUserId: institutionId ? null : input.to,
        toInstitutionId: institutionId ?? null,
        fromId: actor.id,
        subject: input.subject,
        body: input.body,
        reportId: input.reportId ?? null,
        read: false,
        createdAt: now,
        lastActivityAt: now,
      });
      await this.notifications.send(
        recipients.map((userId) => ({ userId, kind: 'message' as const, title: msg('New message from {name}', { name: actor.name }), body: input.subject, href: (role: Role) => `${ROLE_MAP[role].home}/inbox` })),
        actor.id,
        tx,
      );
      await this.audit.record({ actorId: actor.id, area: 'messages', action: msg('Sent a message'), target: input.subject, detail: name }, orm);
      return row.id;
    });
    return this.thread(actor, id);
  }

  /**
   * Replies in a thread. A recipient's reply tells the sender; a sender
   * writing again marks it unread for the recipient. A leader's answer to an
   * institution's request for news is also a progress update on the report.
   */
  async reply(actor: AuthUser, id: string, { body }: NewReplyDto): Promise<ThreadDto> {
    const message = await this.require(actor, id);
    if (message.guest) throw new BadRequestException('This message came from the contact form: answer it by email or phone.');
    const incoming = this.isRecipient(message, actor);
    const touchesReport = incoming && !!message.followUpBatch && !!message.reportId;
    await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const at = new Date();
      await orm.MessageReply.create({ messageId: id, fromId: actor.id, body, createdAt: at });
      await orm.Message.where({ id }).updateFirst({ lastActivityAt: at, ...(incoming ? {} : { read: false }) });
      await this.audit.record({ actorId: actor.id, area: 'messages', action: msg('Replied to a message'), target: asText(message.subject) }, orm);
      const notes: NotificationInput[] = [];
      if (!incoming) {
        // The sender wrote again: whoever it was sent to sees it as unread.
        const ids = message.toInstitutionId ? await this.institutions.staffIds(message.toInstitutionId, orm) : [message.toUserId];
        for (const userId of ids) {
          notes.push({
            userId,
            kind: 'message',
            title: msg('{name} replied', { name: actor.name }),
            body: asText(message.subject),
            href: (role) => (message.reportId ? reportHref(role, message.reportId) : inboxOf(role)),
          });
        }
      } else if (touchesReport) {
        await this.reports.within(tx, actor, message.reportId!, null, async (w) => {
          const office = officeCode(placeOf(w.report), message.followUpLevel!);
          w.event('followup', msg('Progress update from {office}', { office }), body);
          for (const userId of await this.institutions.staffIds(message.followUpInstitutionId!, orm)) {
            w.notifications.push({
              userId,
              kind: 'message',
              title: msg('{office} replied about {code}', { office, code: w.code }),
              body: body.slice(0, 90),
              href: (role) => reportHref(role, w.report.id),
            });
          }
        });
      } else {
        notes.push({ userId: message.fromId, kind: 'message', title: msg('{name} replied', { name: actor.name }), body: asText(message.subject), href: inboxOf });
      }
      await this.notifications.send(notes, actor.id, tx);
    });
    if (touchesReport) await this.cache.invalidate('reports');
    return this.thread(actor, id);
  }

  /** The recipient marks a thread read or unread. */
  async setRead(actor: AuthUser, id: string, read: boolean): Promise<void> {
    const message = await this.require(actor, id);
    if (!this.isRecipient(message, actor)) throw new ForbiddenException('Only its recipient marks a message read');
    await this.db.orm.Message.where({ id }).updateFirst({ read });
  }

  /** Messages sent to the person, or to the shared inbox of the institution they work for. */
  private inboxOf(actor: AuthUser, orm: Orm = this.db.orm) {
    const institutionId = actor.institutionId;
    return institutionId ? orm.Message.where((m) => or(m.toUserId.eq(actor.id), m.toInstitutionId.eq(institutionId))) : orm.Message.where({ toUserId: actor.id });
  }

  private isRecipient(m: MessageRow, actor: AuthUser) {
    return m.toUserId === actor.id || (!!actor.institutionId && m.toInstitutionId === actor.institutionId);
  }

  /** The message, if the person wrote it or it was sent to them; a 404 otherwise, so ids reveal nothing. */
  private async require(actor: AuthUser, id: string): Promise<MessageRow> {
    const message = await this.db.orm.Message.first({ id });
    if (!message || !(this.isRecipient(message, actor) || message.fromId === actor.id)) throw new NotFoundException('Message not found');
    return message;
  }

  private async repliesOf(ids: string[]): Promise<Map<string, ReplyRow[]>> {
    const out = new Map<string, ReplyRow[]>();
    if (ids.length === 0) return out;
    const rows = await this.db.orm.MessageReply.where((r) => r.messageId.in(ids)).orderBy([(r) => r.createdAt.asc(), (r) => r.id.asc()]).all();
    for (const r of rows) out.set(r.messageId, [...(out.get(r.messageId) ?? []), r]);
    return out;
  }

  private toDtos(rows: MessageRow[], replies: Map<string, ReplyRow[]>): MessageDto[] {
    return rows.map((m) => {
      const own = replies.get(m.id) ?? [];
      const last = own.at(-1);
      return {
        id: m.id,
        to: recipientOf(m),
        fromId: m.fromId ?? '',
        subject: asText(m.subject),
        body: asText(m.body),
        reportId: m.reportId ?? undefined,
        followUp: m.followUpBatch ? { batch: m.followUpBatch, institutionId: m.followUpInstitutionId ?? '', level: m.followUpLevel! } : undefined,
        createdAt: m.createdAt.toISOString(),
        lastActivityAt: m.lastActivityAt.toISOString(),
        read: m.read,
        replyCount: own.length,
        lastReply: last ? { id: last.id, fromId: last.fromId ?? '', body: last.body, createdAt: last.createdAt.toISOString() } : undefined,
        guest: guestOf(m),
      };
    });
  }

  /**
   * A message from the public contact form: one copy in each administrator's inbox, and a notification.
   * The hidden "website" field is only ever filled in by automated senders: those are dropped quietly.
   */
  async contact(input: ContactDto): Promise<void> {
    if (input.website) return;
    const guest: GuestSenderDto = { name: input.name, contact: input.contact, topic: input.topic };
    await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const admins = await this.users.admins(orm);
      const at = new Date();
      for (const admin of admins) {
        await orm.Message.create({
          toUserId: admin.id,
          fromId: null,
          subject: storeText(CONTACT_SUBJECT[input.topic]),
          body: input.message,
          guest: { name: guest.name, contact: guest.contact, topic: guest.topic },
          read: false,
          createdAt: at,
          lastActivityAt: at,
        });
      }
      await this.notifications.send(
        admins.map((admin) => ({ userId: admin.id, kind: 'message' as const, title: msg('New message from the contact form'), body: input.name, href: inboxOf('admin') })),
        null,
        tx,
      );
    });
  }
}

