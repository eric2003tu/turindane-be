import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CacheModule } from './cache/cache.module.js';
import { envSchema } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { ObserveModule } from './observe.js';

@Module({
  imports: [
    // First, so jobs and requests still running at shutdown are reported. Sends nothing outside production.
    ObserveModule.forRoot({
      enabled: process.env.NODE_ENV === 'production',
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'turindane-be',
      http: { ignore: ['/health', '/ready'] },
    }),
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    CacheModule,
  ],
})
export class AppModule {}
