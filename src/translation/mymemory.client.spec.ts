import { describe, expect, it } from 'vitest';
import { chunks, decodeEntities } from './mymemory.client.js';

describe('chunks', () => {
  it('keeps a short text whole', () => {
    expect(chunks('The lamp is broken.')).toEqual(['The lamp is broken.']);
  });

  it('splits a long text at sentences, each piece under the limit, and loses nothing', () => {
    const sentence = 'Water has been leaking from the pipe near the school for three days now. ';
    const text = sentence.repeat(20) + '\nResidents carry jerrycans from the next cell.';
    const pieces = chunks(text);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) expect(Buffer.byteLength(piece, 'utf8')).toBeLessThanOrEqual(450);
    expect(pieces.join('')).toBe(text);
  });

  it('splits a very long sentence at words', () => {
    const text = 'word '.repeat(300).trim();
    const pieces = chunks(text);
    for (const piece of pieces) expect(Buffer.byteLength(piece, 'utf8')).toBeLessThanOrEqual(450);
    expect(pieces.join('')).toBe(text);
  });
});

describe('decodeEntities', () => {
  it('turns HTML entities back into characters', () => {
    expect(decodeEntities('l&#39;eau &amp; l&quot;électricité&quot; &#x2014; ok')).toBe('l\'eau & l"électricité" — ok');
  });

  it('leaves unknown entities alone', () => {
    expect(decodeEntities('&unknown; stays')).toBe('&unknown; stays');
  });
});
