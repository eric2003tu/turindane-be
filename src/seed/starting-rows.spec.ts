import { CATEGORIES } from '../domain/catalog.js';
import { startingRows } from './starting-rows.js';

const rows = startingRows(new Date(Date.UTC(2027, 0, 1)));

describe('what the seed starts the platform with', () => {
  it('has no staff on any institution: the seed makes no people', () => {
    expect(rows.institutions.length).toBeGreaterThan(0);
    expect(rows.institutions.every((i) => i.leaderId === null)).toBe(true);
  });

  it('puts one institution, one that it seeds, in charge of each type of report', () => {
    const ids = new Set(rows.institutions.map((i) => i.id));
    const categories = rows.institutionCategories.map((c) => c.category);
    expect(new Set(categories).size).toBe(categories.length);
    expect(rows.institutionCategories.every((c) => ids.has(c.institutionId))).toBe(true);
    expect(categories.every((c) => CATEGORIES.some((known) => known.id === c))).toBe(true);
  });

  it('keeps the single settings row', () => {
    expect(rows.settings.id).toBe('platform');
    expect(rows.settings.responseCritical).toBeGreaterThan(0);
    expect(rows.settings.resolveDays).toBeGreaterThan(0);
  });
});
