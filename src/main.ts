import './timezone.js';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { ObserveInstrument } from './observe.js';

async function bootstrap() {
  const production = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    bufferLogs: true,
    logger: new ConsoleLogger({
      json: production,
      logLevels: production ? ['log', 'warn', 'error', 'fatal'] : ['log', 'warn', 'error', 'fatal', 'debug'],
      redact: ['password', 'passwordHash', 'authorization', 'refreshToken', 'accessToken', 'token'],
    }),
  });
  app.enableShutdownHooks();
  configureApp(app);

  // Longer than a load balancer keeps idle connections, so it never reuses one Node has closed.
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const port = app.get(ConfigService<Env, true>).get('PORT', { infer: true });
  await app.listen(port, '0.0.0.0');

  // Where to find it, once it is listening.
  const base = `http://localhost:${port}`;
  const logger = new Logger('Bootstrap');
  logger.log(`Server is running on port ${port}: ${base}`);
  logger.log(`API: ${base}/api`);
  logger.log(`Swagger: ${base}/docs (OpenAPI JSON at ${base}/docs-json)`);
}
await bootstrap();
