import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import type { Env } from '../config/env.js';

/** Groups of cached answers that are thrown away together when their data changes. */
export type CacheNamespace = 'reports' | 'users' | 'institutions' | 'settings' | 'alerts' | 'feedback';

/**
 * Cached values are stored as text that keeps Dates and binary data, so an
 * answer read back from Redis has the same types as one built just now, and
 * an answer kept in memory can't be changed by whoever read it.
 */
export function encodeCached(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, current: unknown) {
    const raw = this[key];
    if (raw instanceof Date) return { $date: raw.toISOString() };
    if (raw instanceof Uint8Array) return { $bytes: Buffer.from(raw).toString('base64') };
    return current;
  });
}

export function decodeCached<T>(text: string): T {
  return JSON.parse(text, (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === '$date') return new Date((value as { $date: string }).$date);
      if (keys.length === 1 && keys[0] === '$bytes') return Buffer.from((value as { $bytes: string }).$bytes, 'base64');
    }
    return value;
  }) as T;
}

/**
 * Read-through cache on Redis (or memory without REDIS_URL).
 *
 * Answers are stored under versioned keys, `reports:v12:overview:…`. Changing
 * the data bumps the namespace's version, so every answer built from the old
 * data is skipped at once and expires on its own; no key scans.
 *
 * The cache never takes the app down: a slow or failing Redis is logged and
 * the loader runs as if nothing was cached.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly defaultTtlMs: number;
  private readonly timeoutMs: number;
  private failing = false;
  /** Loads still running, by key, so callers who miss together share one. */
  private readonly loading = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    config: ConfigService<Env, true>,
  ) {
    this.defaultTtlMs = config.get('CACHE_TTL_SECONDS', { infer: true }) * 1000;
    this.timeoutMs = config.get('CACHE_TIMEOUT_MS', { infer: true });
  }

  /**
   * The cached answer for `parts` in `namespace`, or `load()`'s, stored for next time.
   * Parts are joined into the key, so put every input that changes the answer in them.
   */
  async remember<T>(namespace: CacheNamespace, parts: (string | number | boolean | null | undefined)[], load: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<T> {
    const version = await this.version(namespace);
    const key = `${namespace}:v${version}:${parts.map((p) => (p === undefined || p === null ? '-' : String(p))).join(':')}`;
    const hit = await this.safely(() => this.cache.get<string>(key));
    if (typeof hit === 'string') return decodeCached<{ v: T }>(hit).v;
    // Asked again while the first load runs (a dashboard asks for two periods at once): wait for that one.
    // Each gets a copy of its own, as from the cache, so one caller changing its answer can't change another's.
    const running = this.loading.get(key) as Promise<T> | undefined;
    if (running) return decodeCached<{ v: T }>(encodeCached({ v: await running })).v;
    const loaded = load().finally(() => this.loading.delete(key));
    this.loading.set(key, loaded);
    const value = await loaded;
    // Wrapped so a cached null or 0 is still a hit.
    void this.safely(() => this.cache.set(key, encodeCached({ v: value }), ttlMs));
    return value;
  }

  /** Throws away every cached answer in these namespaces. Call it after the data changes. */
  async invalidate(...namespaces: CacheNamespace[]): Promise<void> {
    await Promise.all(
      namespaces.map((ns) => this.safely(() => this.cache.set(this.versionKey(ns), Date.now(), 0))),
    );
  }

  /** A single value under a plain key, for things that are not built from a namespace's data. */
  async get<T>(key: string): Promise<T | undefined> {
    const hit = await this.safely(() => this.cache.get<string>(key));
    return typeof hit === 'string' ? decodeCached<{ v: T }>(hit).v : undefined;
  }

  async set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): Promise<void> {
    await this.safely(() => this.cache.set(key, encodeCached({ v: value }), ttlMs));
  }

  async delete(key: string): Promise<void> {
    await this.safely(() => this.cache.del(key));
  }

  private versionKey(namespace: CacheNamespace) {
    return `version:${namespace}`;
  }

  private async version(namespace: CacheNamespace): Promise<number> {
    return (await this.safely(() => this.cache.get<number>(this.versionKey(namespace)))) ?? 0;
  }

  /** Runs a cache call with a time limit; a failure counts as a miss. */
  private async safely<T>(call: () => Promise<T>): Promise<T | undefined> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        call(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`cache did not answer within ${this.timeoutMs} ms`)), this.timeoutMs);
        }),
      ]);
      if (this.failing) {
        this.failing = false;
        this.logger.log('Cache is answering again');
      }
      return result;
    } catch (error) {
      if (!this.failing) {
        this.failing = true;
        this.logger.warn('Cache unavailable, reading from the database', { error: (error as Error).message });
      }
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }
}
