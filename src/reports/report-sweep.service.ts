import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { placeOf } from '../common/place.dto.js';
import type { Env } from '../config/env.js';
import { levelRank, PRIVATE_CATEGORIES } from '../domain/catalog.js';
import { officeCode } from '../domain/hierarchy.js';
import { msg } from '../domain/text.js';
import type { AdminLevel, Place } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { SettingsService } from '../settings/settings.service.js';
import { OfficesService, type Office } from '../users/offices.service.js';
import { ReportWorkflow } from './report-workflow.service.js';

/** Most reports one pass moves, so a backlog is worked through over a few passes rather than in one long one. */
const BATCH = 100;

/** The highest office a critical report climbs to on its own: village, cell, sector, then district. */
const CLIMBS_TO: AdminLevel = 'district';

const OPEN = ['received', 'in_progress'] as const;

/**
 * Work Umusanzu Wanjye does on its own, every few minutes:
 * - an open report nobody has (its office has no active leader, and no institution with staff took it) goes to
 *   the nearest office that has one, so a report is never left with nobody;
 * - a critical report still waiting for a first response after the critical target moves up to the next leader,
 *   up to the district.
 * On by default in production only: a development server on the same database would otherwise do it too.
 */
@Injectable()
export class ReportSweepService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReportSweepService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: Database,
    private readonly workflow: ReportWorkflow,
    private readonly offices: OfficesService,
    private readonly institutions: InstitutionsRepository,
    private readonly settings: SettingsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap() {
    const enabled = this.config.get('REPORT_SWEEP', { infer: true }) ?? this.config.get('NODE_ENV', { infer: true }) === 'production';
    if (!enabled) return;
    const every = this.config.get('REPORT_SWEEP_SECONDS', { infer: true }) * 1000;
    this.timer = setInterval(() => void this.sweep(), every);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** One pass. Never throws: a failure is logged and the next pass tries again. */
  async sweep(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const rehomed = await this.rehome();
      const escalated = await this.escalateCritical();
      if (rehomed || escalated) this.logger.log('Moved reports', { rehomed, escalated });
    } catch (error) {
      this.logger.error('Report sweep failed', { error: error instanceof Error ? error.message : String(error) });
    } finally {
      this.running = false;
    }
  }

  /** Open reports with nobody to act on them, each given to the nearest office with a leader. */
  async rehome(): Promise<number> {
    const orm = this.db.orm;
    // Leaders who can no longer act: suspended, or no longer leaders. Only those holding an open report are asked about.
    const held = [...new Set((await orm.Report.select('leaderId').where((r) => and(r.status.in([...OPEN]), r.leaderId.isNotNull())).all()).map((r) => r.leaderId!))];
    const gone = held.length
      ? (await orm.User.select('id').where((u) => and(u.id.in(held), or(u.role.neq('leader'), u.status.neq('active')))).all()).map((u) => u.id)
      : [];
    const rows = await orm.Report.select('id', 'level', 'leaderId', 'institutionId', 'category', 'district', 'sector', 'cell', 'village')
      .where((r) => and(r.status.in([...OPEN]), gone.length ? or(r.leaderId.isNull(), r.leaderId.in(gone)) : r.leaderId.isNull()))
      .orderBy((r) => r.createdAt.asc())
      .limit(BATCH)
      .all();
    if (rows.length === 0) return 0;
    const staffed = new Set((await this.institutions.all()).filter((i) => i.staff > 0).map((i) => i.id));
    let moved = 0;
    for (const row of rows) {
      // An institution with people on Umusanzu Wanjye has it: someone is acting on it.
      if (row.institutionId && staffed.has(row.institutionId)) continue;
      const place = placeOf(row);
      const target = PRIVATE_CATEGORIES.includes(row.category) ? await this.offices.privateOffice(place) : await this.nearestLeader(place, row.level);
      if (!target?.leader) continue;
      const leader = target.leader;
      const done = await this.workflow.runAsSystem(row.id, (w) => {
        const r = w.report;
        // Someone acted on it since it was read.
        if (!OPEN.includes(r.status as (typeof OPEN)[number]) || r.leaderId !== row.leaderId || r.institutionId !== row.institutionId) return false;
        const office = officeCode(place, target.level);
        // The same office, when it has a leader again; else the nearest one that has.
        const same = target.level === r.level;
        w.set({ level: target.level, leaderId: leader.id });
        w.event('escalated', same ? msg('Given to the new leader of {office}', { office }) : msg('Moved to {office}: the office it was with has nobody on Umusanzu Wanjye', { office }));
        w.audit(msg('Moved a report nobody had'), msg('Escalated to {office}', { office }));
        w.notify(leader.id, same ? msg('{code} is now yours: it had no leader', { code: w.code }) : msg('{code} came to you: the office it was with has nobody on Umusanzu Wanjye', { code: w.code }), w.codeTitle);
        return true;
      });
      if (done) moved++;
    }
    return moved;
  }

  /** Critical reports nobody has answered within the critical target, each passed to the next leader up. */
  async escalateCritical(now = Date.now()): Promise<number> {
    const rules = await this.settings.get();
    const wait = rules.responseCritical * 60_000;
    const orm = this.db.orm;
    const below = (['village', 'cell', 'sector', 'district'] as const).filter((l) => levelRank(l) < levelRank(CLIMBS_TO));
    const rows = await orm.Report.select('id', 'level', 'createdAt', 'district', 'sector', 'cell', 'village')
      .where((r) =>
        and(
          r.priority.eq('critical'),
          r.status.eq('received'),
          r.firstResponseAt.isNull(),
          r.institutionId.isNull(),
          r.category.notIn(PRIVATE_CATEGORIES),
          r.level.in(below),
          r.createdAt.lt(new Date(now - wait)),
        ),
      )
      .orderBy((r) => r.createdAt.asc())
      .limit(BATCH)
      .all();
    if (rows.length === 0) return 0;
    // The wait starts again each time it moves.
    const moves = await orm.ReportEvent.select('reportId', 'at')
      .where((e) => and(e.reportId.in(rows.map((r) => r.id)), e.kind.eq('escalated')))
      .all();
    const lastMove = new Map<string, number>();
    for (const e of moves) lastMove.set(e.reportId, Math.max(lastMove.get(e.reportId) ?? 0, e.at.getTime()));
    const minutes = String(rules.responseCritical);
    let moved = 0;
    for (const row of rows) {
      if (now - Math.max(row.createdAt.getTime(), lastMove.get(row.id) ?? 0) < wait) continue;
      const place = placeOf(row);
      const next = (await this.offices.above(place, row.level)).find((o) => o.leader && levelRank(o.level) <= levelRank(CLIMBS_TO));
      if (!next?.leader) continue;
      const leader = next.leader;
      const done = await this.workflow.runAsSystem(row.id, (w) => {
        const r = w.report;
        if (r.status !== 'received' || r.firstResponseAt || r.institutionId || r.level !== row.level) return false;
        const office = officeCode(place, next.level);
        const previous = r.leaderId;
        w.set({ level: next.level, leaderId: leader.id });
        w.event('escalated', msg('No response in {minutes} minutes: passed to {office}', { minutes, office }));
        w.audit(msg('Passed a critical report up: no response in time'), msg('Escalated to {office}', { office }));
        w.notify(leader.id, msg('Critical: {code} was escalated to you', { code: w.code }), msg('Nobody responded within {minutes} minutes.', { minutes }));
        w.notify(previous, msg('{code} moved up to {office}', { code: w.code, office }), msg('Nobody responded within {minutes} minutes.', { minutes }));
        w.notify(r.authorId, msg('{code} moved up to {office}', { code: w.code, office }), msg('A higher office is now handling your report.'));
        return true;
      });
      if (done) moved++;
    }
    return moved;
  }

  /** The nearest office with a leader at or above a level; with none above, the lowest one that has a leader. */
  private async nearestLeader(place: Place, level: AdminLevel): Promise<Office | undefined> {
    const chain = await this.offices.chainFor(place);
    return chain.find((o) => o.leader && levelRank(o.level) >= levelRank(level)) ?? chain.find((o) => o.leader);
  }
}
