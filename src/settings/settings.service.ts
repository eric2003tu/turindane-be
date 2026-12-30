import { Injectable } from '@nestjs/common';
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
  responseHours: 24,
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
  responseHours: 'First response within',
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
        responseHours: row.responseHours,
        resolveDays: row.resolveDays,
      };
    });
  }

  async update(actor: AuthUser, patch: UpdateSettingsDto): Promise<Settings> {
    const before = await this.get();
    const after: Settings = { ...before, ...patch };
    if (patch.disabledCategories) {
      // Catalog order, so lists of types read the same everywhere.
      after.disabledCategories = CATEGORIES.map((c) => c.id).filter((c) => patch.disabledCategories!.includes(c));
    }
    await this.db.transaction(async (tx) => {
      await tx.orm.public.Settings.upsert({ create: { id: ROW_ID, ...after }, update: after });
      for (const key of Object.keys(patch) as (keyof Settings)[]) {
        const record = (action: string, target: ReturnType<typeof msg>, detail?: string) =>
          this.audit.record({ actorId: actor.id, area: 'settings', action: msg(action), target, href: '/admin/settings', detail }, tx.orm.public);
        if (key === 'disabledCategories') {
          for (const off of after.disabledCategories.filter((c) => !before.disabledCategories.includes(c))) await record('Turned a category off', msg('{category}', { category: off }));
          for (const on of before.disabledCategories.filter((c) => !after.disabledCategories.includes(c))) await record('Turned a category on', msg('{category}', { category: on }));
        } else if (typeof after[key] === 'number') {
          if (after[key] !== before[key]) await record('Changed a response target', msg(SETTING_LABEL[key]), String(after[key]));
        } else if (after[key] !== before[key]) {
          await record(after[key] ? 'Turned a setting on' : 'Turned a setting off', msg(SETTING_LABEL[key]));
        }
      }
    });
    await this.cache.invalidate('settings');
    return after;
  }
}
