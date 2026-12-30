import { msg, type Text } from '../domain/text.js';
import type { AuditArea } from '../domain/types.js';

/** The part of the platform a request's path belongs to. */
const AREA_OF_PATH: [RegExp, AuditArea][] = [
  [/^\/api\/auth(\/|$)/, 'auth'],
  [/^\/api\/(me|users|offices)(\/|$)/, 'people'],
  [/^\/api\/(reports|photos|umuganda|media)(\/|$)/, 'reports'],
  [/^\/api\/alerts(\/|$)/, 'alerts'],
  [/^\/api\/(institutions|settings|analytics|digest|admin)(\/|$)/, 'settings'],
  [/^\/api\/moderation(\/|$)/, 'moderation'],
  [/^\/api\/(messages|notifications)(\/|$)/, 'messages'],
  [/^\/api\/feedback(\/|$)/, 'feedback'],
];

export const areaOfPath = (path: string): AuditArea => AREA_OF_PATH.find(([pattern]) => pattern.test(path))?.[1] ?? 'system';

/** What a request with no entry of its own did, by the status the API answered with. */
export function requestAction(statusCode: number): Text {
  if (statusCode < 400) return msg('Request completed');
  if (statusCode === 401) return msg('Refused: not signed in');
  if (statusCode === 403) return msg('Refused: not allowed');
  if (statusCode === 404) return msg('Refused: not found');
  if (statusCode === 409) return msg('Refused: clashes with existing data');
  if (statusCode === 429) return msg('Refused: too many requests');
  if (statusCode < 500) return msg('Refused: invalid request');
  return msg('Failed: server error');
}
