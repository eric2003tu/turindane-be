import { createKeyv } from '@keyv/redis';
import { CacheModule as NestCacheModule, type CacheModuleOptions } from '@nestjs/cache-manager';
import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CacheService } from './cache.service.js';

/** Redis when REDIS_URL is set, memory otherwise. Global: it is infrastructure, like the database. */
@Global()
@Module({
  imports: [
    NestCacheModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): CacheModuleOptions => {
        const logger = new Logger('Cache');
        const url = config.get('REDIS_URL', { infer: true });
        const ttl = config.get('CACHE_TTL_SECONDS', { infer: true }) * 1000;
        if (!url) {
          logger.warn('REDIS_URL is not set: caching in memory, per instance');
          return { ttl };
        }
        const store = createKeyv(url, { namespace: 'turindane', throwOnConnectError: false, throwOnErrors: true, connectionTimeout: 2000 });
        store.on('error', (error: Error) => logger.warn('Redis error', { error: error.message }));
        logger.log('Caching in Redis');
        return { stores: [store], ttl };
      },
    }),
  ],
  providers: [CacheService],
  exports: [CacheService],
})
export class CacheModule {}
