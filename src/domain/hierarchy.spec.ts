import { describe, expect, it } from 'vitest';
import { bundledGeography } from '../seed/places.js';
import { setGeography } from './catalog.js';
import { areaMatcher, sameUnit } from './hierarchy.js';
import type { Place } from './types.js';

setGeography(bundledGeography());

const place = (district: string, sector: string, cell: string): Place => ({ province: 'kigali', district, sector, cell, village: '' }) as Place;
const home = place('Gasabo', 'Kimironko', 'Kibagabaga');
const nextCell = place('Gasabo', 'Kimironko', 'Bibare');
const otherSector = place('Gasabo', 'Remera', 'Rukiri I');

describe('areaMatcher', () => {
  it('reads a whole sector', () => {
    const inArea = areaMatcher('Kimironko, Gasabo');
    expect([home, nextCell, otherSector].map(inArea)).toEqual([true, true, false]);
  });

  it('narrows to a cell named with the word "cell"', () => {
    for (const area of ['Kibagabaga cell, Kimironko', 'Kibagabaga cell, Kimironko, Gasabo', 'Akagari ka Kibagabaga, Kimironko']) {
      const inArea = areaMatcher(area);
      expect([home, nextCell, otherSector].map(inArea), area).toEqual([true, false, false]);
    }
  });

  it('narrows to a village named with the word "village", inside its cell', () => {
    const akintwari = { ...home, village: 'Akintwari' };
    const karisimbi = { ...home, village: 'Karisimbi' };
    for (const area of ['Akintwari village, Kibagabaga cell, Kimironko, Gasabo', 'Umudugudu wa Akintwari, Akagari ka Kibagabaga, Kimironko']) {
      const inArea = areaMatcher(area);
      expect([akintwari, karisimbi, { ...nextCell, village: 'Akintwari' }, otherSector].map(inArea), area).toEqual([true, false, false, false]);
    }
  });

  it('reads districts and the country', () => {
    expect(areaMatcher('Gasabo district')(otherSector)).toBe(true);
    expect(areaMatcher('Musanze district')(home)).toBe(false);
    expect(areaMatcher('Rwanda')(home)).toBe(true);
  });
});

describe('sameUnit', () => {
  it('tells villages of the same name in different cells apart', () => {
    const a = { ...home, village: 'Akintwari' };
    expect(sameUnit(a, { ...home, village: 'Akintwari' }, 'village')).toBe(true);
    expect(sameUnit(a, { ...home, village: 'Karisimbi' }, 'village')).toBe(false);
    expect(sameUnit(a, { ...nextCell, village: 'Akintwari' }, 'village')).toBe(false);
    expect(sameUnit(a, { ...home, village: 'Karisimbi' }, 'cell')).toBe(true);
  });
});
