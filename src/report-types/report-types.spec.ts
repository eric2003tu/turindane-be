import { BUILT_IN_CATEGORIES, CATEGORIES, CATEGORY_IDS, CATEGORY_MAP, PHOTO_OPTIONAL, PRIVATE_CATEGORIES, SENSITIVE_CATEGORIES, setCustomTypes, URGENT_CATEGORIES } from '../domain/catalog.js';
import { idFromLabel } from './report-types.service.js';

const added = (id: string, extra: { urgent?: boolean; sensitive?: boolean; group?: string } = {}) => ({
  id,
  label: 'Illegal dumping',
  labelFr: 'Dépôt sauvage',
  labelRw: 'Kumena imyanda ahatabigenewe',
  description: 'Rubbish left where it should not be',
  descriptionFr: 'Des déchets laissés au mauvais endroit',
  descriptionRw: 'Imyanda ijugunywa ahatabigenewe',
  icon: 'trash',
  urgent: false,
  sensitive: false,
  group: 'services',
  ...extra,
});

describe('report types', () => {
  afterEach(() => setCustomTypes([]));

  it('puts the types administrators add after the app’s own, in every list that checks or filters', () => {
    const urgent = URGENT_CATEGORIES;
    setCustomTypes([added('illegal-dumping'), added('gas-leak', { urgent: true, sensitive: true })]);
    expect(CATEGORIES.map((c) => c.id).slice(-2)).toEqual(['illegal-dumping', 'gas-leak']);
    expect(CATEGORY_IDS).toContain('illegal-dumping');
    expect(CATEGORY_MAP['gas-leak'].custom?.labelRw).toBe('Kumena imyanda ahatabigenewe');
    // The same arrays, filled in place: validators and queries that hold them see the new types.
    expect(URGENT_CATEGORIES).toBe(urgent);
    expect(URGENT_CATEGORIES).toContain('gas-leak');
    expect(SENSITIVE_CATEGORIES).toContain('gas-leak');
    expect(PHOTO_OPTIONAL).toContain('gas-leak');
    expect(PRIVATE_CATEGORIES).not.toContain('gas-leak');
  });

  it('forgets a removed type, never lets one replace the app’s own, and files an unknown group under other', () => {
    setCustomTypes([added('illegal-dumping', { group: 'nowhere' }), added('theft')]);
    expect(CATEGORY_MAP['illegal-dumping'].group).toBe('other');
    expect(CATEGORY_MAP.theft.custom).toBeUndefined();
    setCustomTypes([]);
    expect(CATEGORY_IDS).not.toContain('illegal-dumping');
    expect(CATEGORIES).toHaveLength(BUILT_IN_CATEGORIES.length);
  });

  it('keeps corruption, abuse and complaints about local offices away from local leaders', () => {
    expect(PRIVATE_CATEGORIES).toEqual(['abuse', 'corruption', 'public-service']);
  });

  it('makes an id from the English name', () => {
    expect(idFromLabel('Illegal dumping')).toBe('illegal-dumping');
    expect(idFromLabel('  Écoles & crèches! ')).toBe('ecoles-creches');
    expect(idFromLabel('!!')).toBe('');
  });
});
