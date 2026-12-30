import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import type { Env } from '../config/env.js';
import { Database } from '../database/database.service.js';
import { msg } from '../domain/text.js';
import { createSeed, DEMO_PASSWORD } from '../seed/demo-data.js';
import { demoRows } from '../seed/demo-rows.js';
import { loadDemo } from '../seed/load-demo.js';
import { ensureSystemAdmin } from '../seed/system-admin.js';
import type { DemoResetDto } from './demo.dto.js';

/** Puts the sample data back, for a public demo that visitors change. Off unless DEMO_RESET_ENABLED is set. */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);
  private running = false;

  constructor(
    private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    private readonly hasher: PasswordHasher,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  async reset(actor: AuthUser): Promise<DemoResetDto> {
    // Answered as if the route did not exist, so a live deployment shows nothing to try.
    if (!this.config.get('DEMO_RESET_ENABLED', { infer: true })) throw new NotFoundException();
    if (this.running) throw new ConflictException('The sample data is already being reloaded');
    this.running = true;
    const started = Date.now();
    try {
      const rows = demoRows(createSeed(), await this.hasher.hash(DEMO_PASSWORD));
      const counts = await loadDemo(this.db.client, rows);
      // The system administrator is not part of the sample data: put the account back.
      const email = this.config.get('SYSTEM_ADMIN_EMAIL', { infer: true });
      const password = this.config.get('SYSTEM_ADMIN_PASSWORD', { infer: true });
      if (email && password) {
        const admin = { email: email.trim().toLowerCase(), password, name: this.config.get('SYSTEM_ADMIN_NAME', { infer: true }) };
        await ensureSystemAdmin(this.db.orm, admin, await this.hasher.hash(password));
      }
      await this.cache.invalidate('reports', 'users', 'institutions', 'settings', 'alerts', 'feedback');
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      this.logger.log('Sample data reloaded', { by: actor.id, seconds });
      // The log was replaced with the rest; the reset goes in the new one when the admin is a demo account.
      if (rows.users.some((u) => u.id === actor.id)) {
        await this.audit.record({ actorId: actor.id, area: 'settings', action: msg('Reloaded the sample data'), href: '/admin/settings' });
      }
      return { rows: counts, seconds };
    } finally {
      this.running = false;
    }
  }
}
