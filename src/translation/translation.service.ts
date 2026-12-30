import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { Database } from '../database/database.service.js';
import { MyMemoryClient, QuotaReached, type Language } from './mymemory.client.js';
import type { TranslationDto } from './translation.dto.js';

/** Translations kept in memory, on top of the table: the most read ones never touch the database. */
const MEMORY_LIMIT = 5000;
/** MyMemory requests in flight at once, across every request this instance serves. */
const CONCURRENCY = 3;

type Stored = { text: string; source: string | null };

const keyOf = (to: Language, text: string) => createHash('sha256').update(`${to}:${text}`).digest('hex');

/** Worth translating: some letters (not a code, a number or a name of two letters), and not too long. */
const worthTranslating = (text: string) => (text.match(/\p{L}/gu)?.length ?? 0) >= 3;

/**
 * Translates what people write into the reader's language with MyMemory. Each text is translated once:
 * the answer is stored in the Translation table and kept in memory. When MyMemory's daily allowance runs
 * out, texts stay as written until it comes back.
 */
@Injectable()
export class TranslationService {
  private readonly logger = new Logger(TranslationService.name);
  private readonly enabled: boolean;
  private readonly memory = new Map<string, Stored>();
  /** The same text asked for twice at once is translated once. */
  private readonly inFlight = new Map<string, Promise<Stored | null>>();
  private pausedUntil = 0;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly db: Database,
    private readonly mymemory: MyMemoryClient,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('TRANSLATION_ENABLED', { infer: true });
  }

  /**
   * Each text in `to`. Texts not translated yet are sent to MyMemory when `fetch` is true (signed-in
   * readers); otherwise only stored translations are given, so anonymous visitors cannot spend the allowance.
   */
  async translate(texts: string[], to: Language, { fetch }: { fetch: boolean }): Promise<TranslationDto[]> {
    const unique = [...new Set(texts)];
    const found = new Map<string, Stored>();
    const wanted = unique.filter(worthTranslating);
    const keys = new Map(wanted.map((t) => [t, keyOf(to, t)]));

    // Memory, then the table.
    const missing: string[] = [];
    for (const text of wanted) {
      const hit = this.memory.get(keys.get(text)!);
      if (hit) found.set(text, hit);
      else missing.push(text);
    }
    if (missing.length) {
      const rows = await this.db.orm.Translation.where((r) => r.id.in(missing.map((t) => keys.get(t)!))).all();
      const byKey = new Map(rows.map((r) => [r.id, { text: r.text, source: r.source }]));
      for (const text of missing) {
        const row = byKey.get(keys.get(text)!);
        if (row) {
          found.set(text, row);
          this.remember(keys.get(text)!, row);
        }
      }
    }

    // MyMemory, for the rest.
    const fresh = wanted.filter((t) => !found.has(t));
    if (fresh.length && fetch && this.enabled) {
      const answers = await Promise.all(fresh.map((text) => this.fetchOnce(text, to, keys.get(text)!)));
      fresh.forEach((text, i) => answers[i] && found.set(text, answers[i]));
    }

    return texts.map((text) => {
      if (!worthTranslating(text)) return { text, translation: text, source: null };
      const hit = found.get(text);
      return { text, translation: hit?.text ?? null, source: hit?.source ?? null };
    });
  }

  /** Translates one text through MyMemory and stores it. Null when it cannot be done now. */
  private fetchOnce(text: string, to: Language, key: string): Promise<Stored | null> {
    const running = this.inFlight.get(key);
    if (running) return running;
    const job = this.limited(async () => {
      if (Date.now() < this.pausedUntil) return null;
      try {
        const answer = await this.mymemory.translate(text, to);
        const stored = { text: answer.text, source: answer.source };
        this.remember(key, stored);
        await this.db.orm.Translation.upsert({
          create: { id: key, target: to, source: answer.source, text: answer.text },
          update: { source: answer.source, text: answer.text },
        });
        return stored;
      } catch (error) {
        if (error instanceof QuotaReached) {
          this.pausedUntil = error.until;
          this.logger.warn('MyMemory allowance used up: texts stay as written for now', { until: new Date(error.until).toISOString() });
        } else {
          this.logger.warn('A text could not be translated', { error: (error as Error).message });
        }
        return null;
      }
    }).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, job);
    return job;
  }

  private async limited<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= CONCURRENCY) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await work();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }

  private remember(key: string, value: Stored) {
    // Oldest first out: a Map keeps insertion order.
    if (this.memory.size >= MEMORY_LIMIT) this.memory.delete(this.memory.keys().next().value!);
    this.memory.set(key, value);
  }
}
