import { decodeCached, encodeCached } from './cache.service.js';

describe('cache codec', () => {
  it('reads back Dates and bytes as they were stored', () => {
    const value = { at: new Date('2026-12-29T10:00:00.000Z'), list: [new Date(0)], bytes: new Uint8Array([1, 2, 255]), name: 'UW-3042', none: null };
    const back = decodeCached<typeof value>(encodeCached(value));
    expect(back.at).toBeInstanceOf(Date);
    expect(back.at.toISOString()).toBe('2026-12-29T10:00:00.000Z');
    expect(back.list[0].getTime()).toBe(0);
    expect([...back.bytes]).toEqual([1, 2, 255]);
    expect(back).toMatchObject({ name: 'UW-3042', none: null });
  });

  it('leaves objects alone that only look like a tag among other keys', () => {
    const value = { $date: 'not a date', other: 1 };
    expect(decodeCached(encodeCached(value))).toEqual(value);
  });

  it('hands out a copy, so a reader cannot change what is cached', () => {
    const stored = encodeCached({ items: [1, 2] });
    const first = decodeCached<{ items: number[] }>(stored);
    first.items.push(3);
    expect(decodeCached<{ items: number[] }>(stored).items).toEqual([1, 2]);
  });
});
