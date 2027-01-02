import { Injectable } from '@nestjs/common';
import { switched, type AuditChange } from '../audit/audit-changes.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { CATEGORIES } from '../domain/catalog.js';
import { msg } from '../domain/text.js';
import type { Settings } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { UpdateSettingsDto } from './settings.dto.js';

const ROW_ID = 'platform';

export const DEFAULT_SETTINGS: Settings = {
  allowAnonymous: true,
  requirePhoto: true,
  autoRouteToInstitutions: false,
  smsAlerts: true,
  emailDigest: true,
  disabledCategories: [],
  responseCritical: 30,
  responseHigh: 4 * 60,
  responseMedium: 24 * 60,
  responseLow: 3 * 24 * 60,
  resolveDays: 14,
};

/** Settings as the audit log names them: the same words as the settings page. */
const SETTING_LABEL: Record<keyof Settings, string> = {
  allowAnonymous: 'Allow anonymous reports',
  requirePhoto: 'Require a photo with every report',
  autoRouteToInstitutions: 'Route reports to institutions automatically',
  smsAlerts: 'SMS for critical alerts',
  emailDigest: 'Weekly email digest',
  disabledCategories: 'Categories',
  responseCritical: 'First response within, critical',
  responseHigh: 'First response within, high',
  responseMedium: 'First response within, medium',
  responseLow: 'First response within, low',
  resolveDays: 'Resolved within',
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly db: Database,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  /** The platform's settings, cached; the defaults until an administrator changes one. */
  get(): Promise<Settings> {
    return this.cache.remember('settings', ['platform'], async () => {
      const row = await this.db.orm.Settings.first({ id: ROW_ID });
      if (!row) return DEFAULT_SETTINGS;
      return {
        allowAnonymous: row.allowAnonymous,
        requirePhoto: row.requirePhoto,
        autoRouteToInstitutions: row.autoRouteToInstitutions,
        smsAlerts: row.smsAlerts,
        emailDigest: row.emailDigest,
        disabledCategories: [...row.disabledCategories],
        responseCritical: row.responseCritical,
        responseHigh: row.responseHigh,
        responseMedium: row.responseMedium,
        responseLow: row.responseLow,
        resolveDays: row.resolveDays,
      };
    });
  }

  async update(actor: AuthUser, body: UpdateSettingsDto): Promise<Settings> {
    // Only what was sent: the request object has every field, and those left out are undefined.
    const patch = Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as Partial<Settings>;
    const before = await this.get();
    const after: Settings = { ...before, ...patch };
    if (patch.disabledCategories) {
      // Catalog order, so lists of types read the same everywhere.
      after.disabledCategories = CATEGORIES.map((c) => c.id).filter((c) => patch.disabledCategories!.includes(c));
    }
    await this.db.transaction(async (tx) => {
      await tx.orm.public.Settings.upsert({ create: { id: ROW_ID, ...after }, update: after });
      for (const key of Object.keys(patch) as (keyof Settings)[]) {
        const record = (action: string, target: ReturnType<typeof msg>, change: AuditChange, detail?: string) =>
          this.audit.record({ actorId: actor.id, area: 'settings', action: msg(action), target, href: '/admin/settings', detail, changes: [change] }, tx.orm.public);
        if (key === 'disabledCategories') {
          for (const off of after.disabledCategories.filter((c) => !before.disabledCategories.includes(c))) {
            const category = msg('{category}', { category: off });
            await record('Turned a category off', category, { field: category, before: switched(true), after: switched(false) });
          }
          for (const on of before.disabledCategories.filter((c) => !after.disabledCategories.includes(c))) {
            const category = msg('{category}', { category: on });
            await record('Turned a category on', category, { field: category, before: switched(false), after: switched(true) });
          }
        } else if (typeof after[key] === 'number') {
          const label = msg(SETTING_LABEL[key]);
          if (after[key] !== before[key]) await record('Changed a response target', label, { field: label, before: String(before[key]), after: String(after[key]) }, String(after[key]));
        } else if (after[key] !== before[key]) {
          const label = msg(SETTING_LABEL[key]);
          await record(after[key] ? 'Turned a setting on' : 'Turned a setting off', label, { field: label, before: switched(!!before[key]), after: switched(!!after[key]) });
        }
      }
    });
    await this.cache.invalidate('settings');
    return after;
  }
}
