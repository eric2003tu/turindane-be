import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { currentRequest, NO_SYSTEM_LOG } from './request-context.js';

/**
 * Names what each request asks for, such as "reports.setStatus", for the system logs, and lets it through.
 * The first global guard (it is in the root module), so requests that sign-in or permissions then refuse
 * are named too.
 */
@Injectable()
export class RequestLogGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = currentRequest();
    if (!request || context.getType() !== 'http') return true;
    // The controller's path names the resource, by its last fixed part: 'reports/:id' → reports, 'admin/demo' → demo.
    const path = String(Reflect.getMetadata(PATH_METADATA, context.getClass()) ?? '');
    const resource = path.split('/').filter((part) => part && !part.startsWith(':')).pop() ?? context.getClass().name.replace(/Controller$/, '').toLowerCase();
    request.operation = `${resource}.${context.getHandler().name}`;
    request.skip = this.reflector.getAllAndOverride<boolean>(NO_SYSTEM_LOG, [context.getHandler(), context.getClass()]) ?? false;
    return true;
  }
}
