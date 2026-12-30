import { ArgumentsHost, Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import { currentRequest } from '../audit/request-context.js';

interface SqlError {
  sqlState?: string;
  constraint?: string;
  table?: string;
}

/** The database error behind an exception, if there is one: the driver error may be wrapped. */
function sqlErrorOf(error: unknown): SqlError | undefined {
  for (let current = error, depth = 0; current && depth < 5; depth++) {
    const candidate = current as SqlError & { code?: string; cause?: unknown };
    if (typeof candidate.sqlState === 'string') return candidate;
    // pg's own errors carry the SQLSTATE in `code`.
    if (typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)) return { sqlState: candidate.code, constraint: (candidate as { constraint?: string }).constraint };
    current = candidate.cause;
  }
  return undefined;
}

/** Prisma's runtime marks failures to reach the database with `kind: 'sql_connection'`. */
function isConnectionError(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; depth++) {
    if ((current as { kind?: string }).kind === 'sql_connection') return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const SQL_ANSWERS: Record<string, { status: HttpStatus; message: string }> = {
  '23505': { status: HttpStatus.CONFLICT, message: 'A record with these details already exists' },
  '23503': { status: HttpStatus.CONFLICT, message: 'This change refers to a record that does not exist, or is still in use' },
  '23514': { status: HttpStatus.BAD_REQUEST, message: 'The values break a rule of the data' },
  '22P02': { status: HttpStatus.BAD_REQUEST, message: 'A value has the wrong format' },
};

/** What went wrong, in the API's own words, for the system logs. */
function failureOf(exception: HttpException): string {
  const body = exception.getResponse();
  const message = typeof body === 'object' && body && 'message' in body ? (body as { message: unknown }).message : body;
  const text = Array.isArray(message) ? message.join('; ') : String(message);
  return text.slice(0, 500);
}

/**
 * Nest's error bodies for HTTP errors, a 409 or 400 for database rule
 * violations (a duplicate email, a missing reference), and a logged, generic
 * 500 for everything else.
 */
@Catch()
export class ErrorsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const request = currentRequest();
    if (exception instanceof HttpException) {
      if (request) request.failure = failureOf(exception);
      return super.catch(exception, host);
    }
    if (host.getType() !== 'http') return super.catch(exception, host);
    if (isConnectionError(exception)) {
      if (request) request.failure = 'The database could not be reached';
      // The database is down or asleep: a short wait and a retry usually works.
      this.logger.warn('Database unreachable', { error: (exception as Error).message });
      const response = host.switchToHttp().getResponse<Response>();
      response.setHeader('Retry-After', '5');
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({ statusCode: 503, message: 'The service is busy, try again in a few seconds', error: 'Service Unavailable' });
      return;
    }
    const sql = sqlErrorOf(exception);
    const known = sql?.sqlState ? SQL_ANSWERS[sql.sqlState] : undefined;
    if (known) {
      if (request) request.failure = known.message;
      const response = host.switchToHttp().getResponse<Response>();
      response.status(known.status).json({ statusCode: known.status, message: known.message, error: HttpStatus[known.status], constraint: sql?.constraint });
      return;
    }
    this.logger.error('Unhandled error', { error: exception instanceof Error ? exception.stack : String(exception) });
    if (request) request.failure = 'Internal server error';
    return super.catch(exception, host);
  }
}
