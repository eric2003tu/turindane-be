import type { Cache } from 'cache-manager';
import type { ConfigService } from '@nestjs/config';
import { CacheService } from './cache.service.js';

/** A cache in memory, as without REDIS_URL. */
function memoryCache() {
  const store = new Map<string, unknown>();
  return {
    get: (key: string) => Promise.resolve(store.get(key)),
    set: (key: string, value: unknown) => Promise.resolve(void store.set(key, value)),
    del: (key: string) => Promise.resolve(store.delete(key)),
  } as unknown as Cache;
}

const config = { get: (key: string) => (key === 'CACHE_TTL_SECONDS' ? 60 : 1000) } as unknown as ConfigService;

describe('CacheService.remember', () => {
  it('runs one load for callers who miss at the same time, and gives each a copy of its own', async () => {
    const cache = new CacheService(memoryCache(), config as never);
    const load = vi.fn(() => new Promise<{ items: number[] }>((resolve) => setTimeout(() => resolve({ items: [1, 2] }), 20)));

    const [a, b] = await Promise.all([cache.remember('reports', ['overview', 30], load), cache.remember('reports', ['overview', 30], load)]);

    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ items: [1, 2] });
    expect(b).toEqual({ items: [1, 2] });
    a.items.push(3);
    expect(b.items).toEqual([1, 2]);
  });

  it('loads again once the first load has failed', async () => {
    const cache = new CacheService(memoryCache(), config as never);
    const load = vi.fn().mockRejectedValueOnce(new Error('database away')).mockResolvedValueOnce('back');

    await expect(cache.remember('reports', ['x'], load)).rejects.toThrow('database away');
    await expect(cache.remember('reports', ['x'], load)).resolves.toBe('back');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
