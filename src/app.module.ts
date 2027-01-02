import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { AlertsModule } from './alerts/alerts.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { BadgesModule } from './badges/badges.module.js';
import { TranslationModule } from './translation/translation.module.js';
import { AuditModule } from './audit/audit.module.js';
import { RequestLogGuard } from './audit/request-log.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { CacheModule } from './cache/cache.module.js';
import { envSchema, type Env } from './config/env.js';
import { jwtSecret } from './config/jwt-secret.js';
import { DatabaseModule } from './database/database.module.js';
import { DemoModule } from './demo/demo.module.js';
import { FeedbackModule } from './feedback/feedback.module.js';
import { GeographyModule } from './geography/geography.module.js';
import { HealthModule } from './health/health.module.js';
import { InstitutionsModule } from './institutions/institutions.module.js';
import { MediaModule } from './media/media.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { ReportTypesModule } from './report-types/report-types.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ObserveModule } from './observe.js';
import { RateLimitModule } from './rate-limit.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { UsersModule } from './users/users.module.js';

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
    // Global guards run in import order: authentication sets the user, authorization reads it, then rate limits.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: { key: jwtSecret(config), ttl: config.get('ACCESS_TOKEN_TTL', { infer: true }) as `${number}m` },
        refreshToken: { ttl: config.get('REFRESH_TOKEN_TTL', { infer: true }) as `${number}d` },
      }),
    }),
    AuthorizationModule.forRoot(),
    RateLimitModule,
    HealthModule,
    AuditModule,
    NotificationsModule,
    ModerationModule,
    SettingsModule,
    UsersModule,
    AuthModule,
    GeographyModule,
    InstitutionsModule,
    ReportTypesModule,
    MediaModule,
    ReportsModule,
    AlertsModule,
    MessagesModule,
    FeedbackModule,
    AnalyticsModule,
    BadgesModule,
    TranslationModule,
    DemoModule,
  ],
  // In the root module, so it runs before every other global guard: requests refused at sign-in are named too.
  providers: [{ provide: APP_GUARD, useClass: RequestLogGuard }],
})
export class AppModule {}
