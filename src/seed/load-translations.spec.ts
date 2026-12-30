import { beforeAll, describe, expect, it } from 'vitest';
import { setGeography } from '../domain/catalog.js';
import { translationKey } from '../translation/translation-key.js';
import { createSeed } from './demo-data.js';
import { demoRows } from './demo-rows.js';
import { sampleTranslationRows } from './load-translations.js';
import { bundledGeography } from './places.js';
import { SAMPLE_TRANSLATIONS } from './sample-translations.js';

describe('sampleTranslationRows', () => {
  it('stores each text under the key the translation service looks up', () => {
    const rows = sampleTranslationRows();
    expect(rows).toHaveLength(Object.keys(SAMPLE_TRANSLATIONS.fr).length + Object.keys(SAMPLE_TRANSLATIONS.rw).length);
    const english = 'Street light not working';
    expect(rows.find((r) => r.target === 'rw' && r.id === translationKey('rw', english))?.text).toBe(SAMPLE_TRANSLATIONS.rw[english]);
    expect(rows.every((r) => r.source === 'en' && r.text.trim() !== '')).toBe(true);
  });
});

describe('the demo texts', () => {
  beforeAll(() => setGeography(bundledGeography()));

  it('all have French and Kinyarwanda', () => {
    const rows = demoRows(createSeed(), 'hash');
    const texts = new Set<string>();
    const add = (value: unknown) => {
      if (typeof value === 'string' && value.trim()) texts.add(value);
      else if (Array.isArray(value)) value.forEach(add);
    };
    rows.reports.forEach((r) => (add(r.title), add(r.description)));
    rows.comments.forEach((c) => add(c.body));
    rows.events.forEach((e) => add(e.note));
    rows.alerts.forEach((a) => (add(a.title), add(a.message), add(a.guidance)));
    rows.messages.forEach((m) => (add(m.subject), add(m.body)));
    rows.replies.forEach((r) => add(r.body));
    rows.feedback.forEach((f) => add(f.comment));
    rows.users.forEach((u) => (add(u.bio), add(u.title)));

    expect(texts.size).toBeGreaterThan(200);
    expect([...texts].filter((t) => !(t in SAMPLE_TRANSLATIONS.fr))).toEqual([]);
    expect([...texts].filter((t) => !(t in SAMPLE_TRANSLATIONS.rw))).toEqual([]);
  });
});
