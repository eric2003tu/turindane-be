import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { createDb, type Db, type Orm, type Tx } from '../prisma/db.js';

/** Connections opened at startup, so the first requests don't wait for them. */
const WARM_CONNECTIONS = 3;
const WARM_ATTEMPTS = 3;

/** The app's one database client. Repositories read `orm`; services open transactions. */
@Injectable()
export class Database implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(Database.name);
  readonly client: Db;

  constructor(config: ConfigService<Env, true>) {
    this.client = createDb(config.get('DATABASE_URL', { infer: true }), {
      max: config.get('DB_POOL_MAX', { infer: true }),
      connectionTimeoutMillis: config.get('DB_CONNECT_TIMEOUT_MS', { infer: true }),
      idleTimeoutMillis: config.get('DB_IDLE_TIMEOUT_MS', { infer: true }),
    });
  }

  get orm(): Orm {
    return this.client.orm.public;
  }

  get sql() {
    return this.client.sql.public;
  }

  /** Runs work in one transaction: it commits when `fn` returns and rolls back when it throws. */
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.client.transaction(fn);
  }

  async ping(): Promise<void> {
    await this.client.orm.public.Settings.select('id').first();
  }

  /**
   * Opens a few connections and checks the database matches the contract
   * before traffic arrives. A database that is asleep (serverless Postgres)
   * or far away can take seconds to answer the first time. Failing here is
   * logged, not fatal: GET /ready reports it, and requests retry on their own.
   */
  async onModuleInit(): Promise<void> {
    for (let attempt = 1; attempt <= WARM_ATTEMPTS; attempt++) {
      const started = Date.now();
      const results = await Promise.allSettled(Array.from({ length: WARM_CONNECTIONS }, () => this.ping()));
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (!failed) {
        this.logger.log(`Database ready (${Date.now() - started} ms)`);
        return;
      }
      const message = describeError(failed.reason);
      if (attempt === WARM_ATTEMPTS) {
        this.logger.error('Database is not reachable yet; requests will try again', { error: message });
        return;
      }
      this.logger.warn(`Database did not answer (attempt ${attempt} of ${WARM_ATTEMPTS}), trying again`, { error: message });
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
    this.logger.log('Database connections closed');
  }
}

/** What went wrong, from the error and its causes: a dropped connection often has an empty message of its own. */
function describeError(error: unknown): string {
  const parts: string[] = [];
  for (let e = error as { message?: string; code?: string; kind?: string; cause?: unknown } | undefined, depth = 0; e && depth < 5; e = e.cause as typeof e, depth++) {
    const text = [e.kind, e.code, e.message].filter(Boolean).join(' ');
    if (text && !parts.includes(text)) parts.push(text);
  }
  return parts.join(' <- ') || String(error);
}
