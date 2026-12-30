import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** The languages the app is shown in, and that texts are translated into. */
export const LANGUAGES = ['en', 'fr', 'rw'] as const;
export type Language = (typeof LANGUAGES)[number];

/** MyMemory takes at most 500 bytes per request; a little less leaves room for the encoding. */
const MAX_CHUNK_BYTES = 450;
const TIMEOUT_MS = 10_000;

/** MyMemory's daily allowance is used up; nothing more can be translated until `until`. */
export class QuotaReached extends Error {
  constructor(readonly until: number) {
    super('The MyMemory allowance for today is used up');
  }
}

export interface MachineTranslation {
  text: string;
  /** The language MyMemory found the text was in; the target when it needed no translation. */
  source: string;
}

type Answer = {
  responseData?: { translatedText?: string; detectedLanguage?: string };
  responseStatus?: number | string;
  responseDetails?: string;
  quotaFinished?: boolean | null;
};

/**
 * Talks to MyMemory (https://mymemory.translated.net), a free translation API. Anonymous use allows
 * about 5,000 characters a day; with MYMEMORY_EMAIL set, 50,000. The source language is detected.
 */
@Injectable()
export class MyMemoryClient {
  private readonly url: string;
  private readonly email?: string;
  private readonly key?: string;

  constructor(config: ConfigService<Env, true>) {
    this.url = config.get('MYMEMORY_URL', { infer: true });
    this.email = config.get('MYMEMORY_EMAIL', { infer: true });
    this.key = config.get('MYMEMORY_KEY', { infer: true });
  }

  /** Translates a text of any length into `to`, a piece at a time. Throws QuotaReached or an Error. */
  async translate(text: string, to: Language): Promise<MachineTranslation> {
    const parts: string[] = [];
    const sources = new Set<string>();
    for (const piece of chunks(text)) {
      // Spaces and line breaks between pieces are kept as they are.
      if (!/\p{L}/u.test(piece)) {
        parts.push(piece);
        continue;
      }
      const lead = piece.match(/^\s*/)![0];
      const tail = piece.match(/\s*$/)![0];
      const answer = await this.one(piece.trim(), to);
      parts.push(lead + answer.text + tail);
      sources.add(answer.source);
    }
    // Detected per piece: the one that is not the target, if any, names the text's language.
    const source = [...sources].find((s) => s !== to) ?? to;
    return { text: parts.join(''), source };
  }

  private async one(q: string, to: Language): Promise<MachineTranslation> {
    const params = new URLSearchParams({ q, langpair: `autodetect|${to}` });
    if (this.email) params.set('de', this.email);
    if (this.key) params.set('key', this.key);
    const response = await fetch(`${this.url}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (response.status === 429) throw new QuotaReached(nextDay());
    if (!response.ok) throw new Error(`MyMemory answered ${response.status}`);
    const answer = (await response.json()) as Answer;
    const status = Number(answer.responseStatus);
    const details = answer.responseDetails ?? '';
    const translated = answer.responseData?.translatedText ?? '';
    // Already in the target language: MyMemory refuses to translate a text into its own language.
    if (/DISTINCT LANGUAGES/i.test(details) || /DISTINCT LANGUAGES/i.test(translated)) return { text: q, source: to };
    if (answer.quotaFinished || status === 429 || /MYMEMORY WARNING/i.test(translated)) throw new QuotaReached(untilFrom(details || translated));
    if (status !== 200 || !translated) throw new Error(`MyMemory: ${details || `status ${String(answer.responseStatus)}`}`);
    const source = (answer.responseData?.detectedLanguage ?? '').slice(0, 2).toLowerCase() || 'und';
    return { text: decodeEntities(translated), source: source === to ? to : source };
  }
}

/**
 * Splits a text into pieces MyMemory accepts: whole sentences and lines where possible, words otherwise,
 * each at most MAX_CHUNK_BYTES. Joined back together, the pieces are the text.
 */
export function chunks(text: string): string[] {
  const bytes = (s: string) => Buffer.byteLength(s, 'utf8');
  // Sentences with what follows them (spaces, line breaks), so nothing is lost.
  const sentences = text.match(/[^.!?\n]+(?:[.!?]+|\n+|$)\s*|\s+/g) ?? [text];
  const out: string[] = [];
  let current = '';
  const push = () => {
    if (current) out.push(current);
    current = '';
  };
  for (const sentence of sentences) {
    if (bytes(current + sentence) <= MAX_CHUNK_BYTES) {
      current += sentence;
      continue;
    }
    push();
    if (bytes(sentence) <= MAX_CHUNK_BYTES) {
      current = sentence;
      continue;
    }
    // A very long sentence: by words.
    for (const word of sentence.match(/\S+\s*/g) ?? [sentence]) {
      if (bytes(current + word) > MAX_CHUNK_BYTES) push();
      current += word;
    }
  }
  push();
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** MyMemory sometimes answers with HTML entities (&#39;, &quot;). */
export function decodeEntities(text: string) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** "NEXT AVAILABLE IN 10 HOURS 20 MINUTES 05 SECONDS" → that moment; tomorrow otherwise. */
function untilFrom(details: string): number {
  const m = details.match(/(\d+)\s*HOURS?\s*(\d+)\s*MINUTES?/i);
  return m ? Date.now() + (Number(m[1]) * 60 + Number(m[2]) + 1) * 60_000 : nextDay();
}

function nextDay() {
  const d = new Date();
  d.setUTCHours(24, 5, 0, 0);
  return d.getTime();
}
