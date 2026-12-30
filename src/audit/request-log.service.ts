import { Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { AuditService } from './audit.service.js';
import { runInRequest, type RequestContext } from './request-context.js';

/** Requests that change something. Reads are not logged. */
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Puts every request that changes something in the system logs, with who sent it, from where, and the
 * status the API answered with: the ones that changed something, and the ones it refused or failed.
 */
@Injectable()
export class RequestLogService {
  private readonly logger = new Logger(RequestLogService.name);

  constructor(private readonly audit: AuditService) {}

  /** Express middleware: what the entries written while serving the request know about it. */
  readonly middleware = (request: Request, response: Response, next: NextFunction) => {
    const context: RequestContext = {
      request,
      method: request.method,
      path: (request.originalUrl.split('?')[0] ?? '/').slice(0, 300),
      ip: request.ip ?? null,
      userAgent: request.get('user-agent')?.slice(0, 300) ?? null,
      entryIds: [],
    };
    response.on('finish', () => {
      this.finish(context, response.statusCode).catch((error: unknown) =>
        this.logger.warn('A request could not be added to the system logs', { path: context.path, error: error instanceof Error ? error.message : String(error) }),
      );
    });
    runInRequest(context, next);
  };

  /**
   * Once answered: the entries the request wrote get its status code. A request that changed something
   * without an entry of its own, or that was refused or failed, gets one.
   */
  private async finish(context: RequestContext, statusCode: number) {
    if (context.entryIds.length > 0) await this.audit.answered(context.entryIds, statusCode);
    const covered = context.entryIds.length > 0 && statusCode < 400;
    if (covered || context.skip || !WRITES.has(context.method)) return;
    await this.audit.recordRequest(context, statusCode);
  }
}
