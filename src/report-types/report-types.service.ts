import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { changesBetween, type AuditField } from '../audit/audit-changes.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { CATEGORIES, CATEGORY_MAP, isBuiltInCategory, setCustomTypes, type CategoryInfo, type CustomTypeRow } from '../domain/catalog.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import { InstitutionsService } from '../institutions/institutions.service.js';
import type { NewReportTypeDto, ReportTypeDto, ReportTypeInputDto } from './report-types.dto.js';

const RETRY_MS = 15_000;
/** Another server may have changed the types: each one reads them again at most this often when asked for them. */
const FRESH_MS = 60_000;
const PAGE = '/admin/report-types';

/** A type's id made from its English name: "Illegal dumping" → "illegal-dumping". */
export const idFromLabel = (label: string) =>
  label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');

/** A type an administrator added, as the system logs show it. */
const TYPE_FIELDS: AuditField<CustomTypeRow>[] = [
  { field: 'Name', value: (t) => t.label },
  { field: 'Name in French', value: (t) => t.labelFr },
  { field: 'Name in Kinyarwanda', value: (t) => t.labelRw },
  { field: 'Description', value: (t) => t.description, kind: 'words' },
  { field: 'Description in French', value: (t) => t.descriptionFr, kind: 'words' },
  { field: 'Description in Kinyarwanda', value: (t) => t.descriptionRw, kind: 'words' },
  { field: 'Group', value: (t) => t.group },
  { field: 'Picture', value: (t) => t.icon },
  { field: 'Emergency', value: (t) => msg(t.urgent ? 'Yes' : 'No') },
  { field: 'Sensitive', value: (t) => msg(t.sensitive ? 'Yes' : 'No') },
];

function toDto(c: CategoryInfo, institutionId: string | undefined): ReportTypeDto {
  return {
    id: c.id,
    label: c.label,
    description: c.description,
    group: c.group,
    urgent: !!c.urgent,
    sensitive: !!c.sensitive,
    private: !!c.private,
    custom: !!c.custom,
    ...(c.custom ?? {}),
    ...(institutionId ? { institutionId } : {}),
  };
}

/**
 * Report types: the app's own (catalog.ts) and those administrators add (ReportType rows). The added ones are
 * read at startup and after every change, and put in the catalog's lists (setCustomTypes), which validators
 * and queries read.
 */
@Injectable()
export class ReportTypesService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ReportTypesService.name);
  private retry?: NodeJS.Timeout;
  private loadedAt = 0;

  constructor(
    private readonly db: Database,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly institutions: InstitutionsService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.reload().catch((error: unknown) => this.tryAgainLater(error));
  }

  onApplicationShutdown(): void {
    clearTimeout(this.retry);
  }

  /** Reads the types administrators added again. */
  async reload(): Promise<void> {
    const rows = await this.db.orm.ReportType.orderBy([(t) => t.createdAt.asc(), (t) => t.id.asc()]).all();
    setCustomTypes(rows);
    this.loadedAt = Date.now();
  }

  private tryAgainLater(error: unknown) {
    this.logger.error(`Could not read the report types administrators added; trying again in ${RETRY_MS / 1000} s`, { error: (error as Error)?.message });
    this.retry = setTimeout(() => void this.reload().catch((e: unknown) => this.tryAgainLater(e)), RETRY_MS);
    this.retry.unref();
  }

  /** Every type, the app's own first, with the institution in charge of each. */
  async list(): Promise<ReportTypeDto[]> {
    if (Date.now() - this.loadedAt > FRESH_MS) await this.reload().catch((error: unknown) => this.logger.warn('Could not refresh the report types', { error: (error as Error)?.message }));
    const links = await this.db.orm.InstitutionCategory.all();
    const inCharge = new Map(links.map((l) => [l.category, l.institutionId]));
    return CATEGORIES.map((c) => toDto(c, inCharge.get(c.id)));
  }

  async get(id: string): Promise<ReportTypeDto> {
    const found = (await this.list()).find((t) => t.id === id);
    if (!found) throw new NotFoundException('Report type not found');
    return found;
  }

  async create(actor: AuthUser, input: NewReportTypeDto): Promise<ReportTypeDto> {
    const id = input.id ?? idFromLabel(input.label);
    if (id.length < 2) throw new BadRequestException('Give the type an id: its English name has too few letters to make one from');
    if (isBuiltInCategory(id) || (await this.db.orm.ReportType.where({ id }).first())) throw new ConflictException('A report type already uses this id');
    await this.requireInstitution(input.institutionId);
    const row = { id, ...this.fields(input) };
    await this.db.transaction(async (tx) => {
      await tx.orm.public.ReportType.create(row);
      await this.audit.record(
        { actorId: actor.id, area: 'settings', action: msg('Added a report type'), target: row.label, href: PAGE, changes: changesBetween(TYPE_FIELDS, null, row) },
        tx.orm.public,
      );
    });
    await this.reload();
    if (input.institutionId) await this.institutions.setInCharge(actor, id, input.institutionId);
    await this.cache.invalidate('institutions', 'settings');
    return this.get(id);
  }

  async update(actor: AuthUser, id: string, input: ReportTypeInputDto): Promise<ReportTypeDto> {
    if (isBuiltInCategory(id)) throw new BadRequestException('The app’s own types keep their words: only the institution in charge of one can change');
    const current = await this.db.orm.ReportType.where({ id }).first();
    if (!current) throw new NotFoundException('Report type not found');
    await this.requireInstitution(input.institutionId);
    const next = { id, ...this.fields(input) };
    const changes = changesBetween(TYPE_FIELDS, current, next);
    if (changes.length) {
      await this.db.transaction(async (tx) => {
        const { id: _, ...fields } = next;
        await tx.orm.public.ReportType.where({ id }).updateFirst(fields);
        await this.audit.record({ actorId: actor.id, area: 'settings', action: msg('Edited a report type'), target: next.label, href: PAGE, changes }, tx.orm.public);
      });
      await this.reload();
    }
    if (input.institutionId !== undefined) await this.institutions.setInCharge(actor, id, input.institutionId);
    await this.cache.invalidate('institutions', 'settings');
    return this.get(id);
  }

  /** Who handles a type, the app's own included: an institution, or local leaders (null). */
  async setInstitution(actor: AuthUser, id: string, institutionId: string | null): Promise<ReportTypeDto> {
    if (!CATEGORY_MAP[id]) throw new NotFoundException('Report type not found');
    await this.requireInstitution(institutionId);
    await this.institutions.setInCharge(actor, id, institutionId);
    return this.get(id);
  }

  /** Removes a type an administrator added, once no report uses it. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    if (isBuiltInCategory(id)) throw new BadRequestException('The app’s own types cannot be removed; turn one off in the settings instead');
    const current = await this.db.orm.ReportType.where({ id }).first();
    if (!current) throw new NotFoundException('Report type not found');
    const used = Number((await this.db.orm.Report.where({ category: id }).aggregate((a) => ({ count: a.count() }))).count);
    if (used > 0) throw new ConflictException(`${used} report(s) use this type: it can be turned off in the settings, not removed`);
    await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      await orm.InstitutionCategory.where({ category: id }).deleteAll();
      const settings = await orm.Settings.where({ id: 'platform' }).first();
      if (settings?.disabledCategories.includes(id)) {
        await orm.Settings.where({ id: 'platform' }).updateFirst({ disabledCategories: settings.disabledCategories.filter((c) => c !== id) });
      }
      await orm.ReportType.where({ id }).deleteFirst();
      await this.audit.record(
        { actorId: actor.id, area: 'settings', action: msg('Removed a report type'), target: current.label, href: PAGE, changes: changesBetween(TYPE_FIELDS, current, null) },
        orm,
      );
    });
    await this.reload();
    await this.cache.invalidate('institutions', 'settings');
  }

  private fields(input: ReportTypeInputDto) {
    return {
      label: input.label.trim(),
      labelFr: input.labelFr.trim(),
      labelRw: input.labelRw.trim(),
      description: input.description.trim(),
      descriptionFr: input.descriptionFr.trim(),
      descriptionRw: input.descriptionRw.trim(),
      icon: input.icon,
      group: input.group,
      urgent: input.urgent,
      sensitive: input.sensitive,
    };
  }

  private async requireInstitution(institutionId: string | null | undefined) {
    if (institutionId && !(await this.db.orm.Institution.where({ id: institutionId }).first())) throw new NotFoundException('Institution not found');
  }
}
