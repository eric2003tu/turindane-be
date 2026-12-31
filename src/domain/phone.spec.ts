import { describe, expect, it } from 'vitest';
import { maskPhone, normalizePhone, phoneVariants } from './phone.js';

describe('Rwandan mobile numbers', () => {
  it('reads the usual ways of writing one', () => {
    for (const written of ['0788123456', '0788 123 456', '+250 788 123 456', '250788123456', '+250788123456', '788123456', '(0788) 123-456']) {
      expect(normalizePhone(written)).toBe('+250788123456');
    }
  });

  it('refuses what is not a Rwandan mobile number', () => {
    for (const written of ['', '12345', '0252123456', '+254712345678', '07881234567', 'call me', '0788-12a-456']) {
      expect(normalizePhone(written)).toBeUndefined();
    }
  });

  it('finds numbers saved in older forms', () => {
    expect(phoneVariants('+250788123456')).toEqual(expect.arrayContaining(['+250788123456', '+250 788 123 456', '0788123456', '0788 123 456', '250788123456']));
  });

  it('masks all but the last three digits', () => {
    expect(maskPhone('+250788123456')).toBe('+250 ••• ••• 456');
  });
});
