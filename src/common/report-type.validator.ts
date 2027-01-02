import { registerDecorator, type ValidationOptions } from 'class-validator';
import { CATEGORY_IDS } from '../domain/catalog.js';

/**
 * One of the report types: the app's own or one an administrator added. The list grows after startup, so the
 * check reads it each time (and the API docs show a plain string rather than a list that would go stale).
 */
export function IsReportType(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isReportType',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a report type (GET /api/report-types)`, ...options },
      validator: { validate: (value: unknown) => typeof value === 'string' && CATEGORY_IDS.includes(value) },
    });
}
