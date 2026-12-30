import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import helmet from 'helmet';
import { RequestLogService } from './audit/request-log.service.js';
import { ErrorsFilter } from './common/errors.filter.js';
import type { Env } from './config/env.js';
import { setupSwagger } from './swagger.js';

/** Everything the app needs around its modules: security headers, CORS, the /api prefix, validation, error bodies, docs. Shared by main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  const config = app.get(ConfigService<Env, true>);
  app.set('trust proxy', 1);
  // Before everything else, so the system logs see every request, the refused ones included.
  app.use(app.get(RequestLogService).middleware);
  app.use(helmet());
  // JSON shrinks to a fifth or less: lists of reports, and the 200 KB hierarchy.
  app.use(compression());
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }), credentials: true });
  app.useBodyParser('json', { limit: '1mb' });
  app.setGlobalPrefix('api', { exclude: ['health', 'ready'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ErrorsFilter(app.get(HttpAdapterHost).httpAdapter));
  setupSwagger(app);
  return app;
}
