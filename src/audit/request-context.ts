import { AsyncLocalStorage } from 'node:async_hooks';
import { SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth.types.js';

/** What the system logs know about the request being served. */
export interface RequestContext {
  readonly request: Request & { user?: AuthUser };
  readonly method: string;
  /** The path asked for, without its query string: "/api/reports/r_12/status". */
  readonly path: string;
  /** Where it came from: the client's address, as the proxy in front of the API saw it. */
  readonly ip: string | null;
  /** The browser or app that sent it. */
  readonly userAgent: string | null;
  /** "reports.setStatus": the resource and the handler, once the route is known. */
  operation?: string;
  /** A request the system logs leave out, such as reading a notification or translating text. */
  skip?: boolean;
  /** Why the API refused it or failed, in its own words. */
  failure?: string;
  /** The entries written while serving it, which get its status code once it is answered. */
  readonly entryIds: string[];
}

const storage = new AsyncLocalStorage<RequestContext>();

/** The request being served, when there is one (not in the seed or a background job). */
export const currentRequest = (): RequestContext | undefined => storage.getStore();

export const runInRequest = <T>(context: RequestContext, fn: () => T): T => storage.run(context, fn);

export const NO_SYSTEM_LOG = 'turindane:no-system-log';

/**
 * Leaves a route's requests out of the system logs. For requests that only read or mark something
 * as read, which people make all the time: a view, a translation, a notification opened.
 */
export const NoSystemLog = () => SetMetadata(NO_SYSTEM_LOG, true);
