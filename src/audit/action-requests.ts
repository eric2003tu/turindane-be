import { msg, type Text } from '../domain/text.js';
import type { AuditArea } from '../domain/types.js';

/** The request behind an action: the operation, the route and the status the API answers it with. */
export interface ActionRequest {
  operation: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** The route, with ":id" where the record's id goes. */
  path: string;
  statusCode: number;
}

const r = (operation: string, method: ActionRequest['method'], path: string, statusCode: number): ActionRequest => ({ operation, method, path, statusCode });

/**
 * Each action the system logs record, with the route that records it (see the controllers). Entries made
 * before requests were logged take their operation, route and status from here: an entry was only ever
 * written when its action succeeded.
 */
const ACTION_REQUESTS: Record<string, ActionRequest> = {
  // Sign-in and the person's own account
  'Created an account': r('auth.signUp', 'POST', '/api/auth/sign-up', 201),
  'Signed in': r('auth.signIn', 'POST', '/api/auth/sign-in', 200),
  'Signed out': r('auth.signOut', 'POST', '/api/auth/sign-out', 204),
  'Asked for a password reset link': r('auth.forgotPassword', 'POST', '/api/auth/forgot-password', 202),
  'Reset their password': r('auth.resetPassword', 'POST', '/api/auth/reset-password', 204),
  'Changed their password': r('me.changePassword', 'POST', '/api/me/password', 200),
  'Updated their profile': r('me.update', 'PATCH', '/api/me', 200),
  'Changed their notification settings': r('me.preferences', 'PATCH', '/api/me/preferences', 200),
  // Accounts
  'Added an account': r('users.create', 'POST', '/api/users', 201),
  'Updated an account': r('users.update', 'PATCH', '/api/users/:id', 200),
  'Suspended an account': r('users.suspend', 'POST', '/api/users/:id/suspend', 200),
  'Reinstated an account': r('users.reinstate', 'POST', '/api/users/:id/reinstate', 200),
  'Warned a user': r('users.warn', 'POST', '/api/users/:id/warn', 204),
  'Removed an account': r('users.remove', 'DELETE', '/api/users/:id', 204),
  // Reports
  'Submitted a report': r('reports.create', 'POST', '/api/reports', 201),
  'Edited a report': r('reports.edit', 'PATCH', '/api/reports/:id', 200),
  'Deleted a report': r('reports.remove', 'DELETE', '/api/reports/:id', 204),
  'Changed the status': r('reports.setStatus', 'POST', '/api/reports/:id/status', 200),
  'Changed the priority': r('reports.setPriority', 'PUT', '/api/reports/:id/priority', 200),
  'Changed the category': r('reports.setCategory', 'PUT', '/api/reports/:id/category', 200),
  'Handed a report to an institution': r('reports.escalate', 'POST', '/api/reports/:id/escalate', 200),
  'Escalated a report': r('reports.escalateUp', 'POST', '/api/reports/:id/escalate-up', 200),
  'Took over a report': r('reports.takeOver', 'POST', '/api/reports/:id/take-over', 200),
  'Took charge of a report': r('reports.takeCharge', 'POST', '/api/reports/:id/take-charge', 200),
  'Assigned a report': r('reports.assign', 'PUT', '/api/reports/:id/assignee', 200),
  'Returned a report to the leader': r('reports.returnToLeader', 'POST', '/api/reports/:id/return', 200),
  'Asked offices for an update': r('reports.requestUpdate', 'POST', '/api/reports/:id/follow-ups', 201),
  'Commented on a report': r('reports.comment', 'POST', '/api/reports/:id/comments', 201),
  'Posted an official update': r('reports.comment', 'POST', '/api/reports/:id/comments', 201),
  'Checked a report on site': r('reports.comment', 'POST', '/api/reports/:id/comments', 201),
  'Removed a comment': r('reports.removeComment', 'DELETE', '/api/reports/:id/comments/:commentId', 200),
  'Confirmed a report': r('reports.upvote', 'PUT', '/api/reports/:id/upvote', 200),
  'Took back their confirmation': r('reports.removeUpvote', 'DELETE', '/api/reports/:id/upvote', 200),
  'Followed a report': r('reports.follow', 'PUT', '/api/reports/:id/follow', 200),
  'Stopped following a report': r('reports.unfollow', 'DELETE', '/api/reports/:id/follow', 200),
  'Flagged a report': r('reports.flag', 'POST', '/api/reports/:id/flag', 200),
  'Cleared a flag': r('reports.clearFlag', 'DELETE', '/api/reports/:id/flag', 200),
  'Unpublished a report': r('reports.unpublish', 'POST', '/api/reports/:id/unpublish', 200),
  'Added photos': r('reports.addPhotos', 'POST', '/api/reports/:id/photos', 201),
  'Added photos of the fix': r('reports.addPhotos', 'POST', '/api/reports/:id/photos', 201),
  'Removed a photo': r('reports.removePhoto', 'DELETE', '/api/reports/:id/photos/:photoId', 200),
  'Removed their photo': r('reports.removePhoto', 'DELETE', '/api/reports/:id/photos/:photoId', 200),
  'Rated how a report was handled': r('reports.feedback', 'POST', '/api/reports/:id/feedback', 201),
  'Reopened a report: not fixed': r('reports.feedback', 'POST', '/api/reports/:id/feedback', 201),
  'Planned a report for Umuganda': r('reports.planUmuganda', 'POST', '/api/reports/:id/umuganda', 201),
  'Took a report off the Umuganda list': r('reports.cancelUmuganda', 'DELETE', '/api/reports/:id/umuganda', 200),
  'Marked an Umuganda task as done': r('reports.completeUmuganda', 'POST', '/api/reports/:id/umuganda/done', 200),
  // Alerts
  'Sent an alert': r('alerts.create', 'POST', '/api/alerts', 201),
  'Texted residents about an alert': r('alerts.create', 'POST', '/api/alerts', 201),
  'Edited an alert': r('alerts.update', 'PATCH', '/api/alerts/:id', 200),
  'Ended an alert': r('alerts.update', 'PATCH', '/api/alerts/:id', 200),
  'Restarted an alert': r('alerts.update', 'PATCH', '/api/alerts/:id', 200),
  'Pinned an alert': r('alerts.update', 'PATCH', '/api/alerts/:id', 200),
  'Unpinned an alert': r('alerts.update', 'PATCH', '/api/alerts/:id', 200),
  'Deleted an alert': r('alerts.remove', 'DELETE', '/api/alerts/:id', 204),
  'Acknowledged an alert': r('alerts.acknowledge', 'PUT', '/api/alerts/:id/acknowledgment', 200),
  // Messages and feedback
  'Sent a message': r('messages.send', 'POST', '/api/messages', 201),
  'Replied to a message': r('messages.reply', 'POST', '/api/messages/:id/replies', 201),
  'Sent feedback about the platform': r('feedback.send', 'POST', '/api/feedback', 201),
  // Institutions and settings
  'Added an institution': r('institutions.create', 'POST', '/api/institutions', 201),
  "Updated an institution's details": r('institutions.edit', 'PUT', '/api/institutions/:id', 200),
  'Changed who handles a report type': r('institutions.edit', 'PUT', '/api/institutions/:id', 200),
  "Named an institution's leader": r('institutions.edit', 'PUT', '/api/institutions/:id', 200),
  "Removed an institution's leader": r('institutions.edit', 'PUT', '/api/institutions/:id', 200),
  'Turned a setting on': r('settings.update', 'PATCH', '/api/settings', 200),
  'Turned a setting off': r('settings.update', 'PATCH', '/api/settings', 200),
  'Turned a category on': r('settings.update', 'PATCH', '/api/settings', 200),
  'Turned a category off': r('settings.update', 'PATCH', '/api/settings', 200),
  'Changed a response target': r('settings.update', 'PATCH', '/api/settings', 200),
  'Sent the weekly digest': r('digest.send', 'POST', '/api/digest/send', 200),
  'Reloaded the sample data': r('demo.reset', 'POST', '/api/admin/demo/reset', 200),
};

/** The record's id, from its page on the admin workspace: "/admin/reports/r_12" → "r_12". */
const idFromHref = (href: string | null | undefined) => (href ? /^\/admin\/(?:reports|institutions|users|alerts)\/([^/?#]+)/.exec(href)?.[1] : undefined);

/** The request an action was made with, its route filled with the record's id when the entry's page names it. */
export function requestOfAction(action: Text, href?: string | null): ActionRequest | undefined {
  const known = ACTION_REQUESTS[typeof action === 'string' ? action : action.key];
  if (!known) return undefined;
  const id = idFromHref(href);
  return id ? { ...known, path: known.path.replace(':id', id) } : known;
}

/** What a request with no record of its own acted on, by its route: "/api/reports/r_1/flag" → Report. */
const RESOURCE_OF_PATH: [RegExp, string][] = [
  [/^\/api\/reports(\/|$)/, 'Report'],
  [/^\/api\/photos(\/|$)/, 'Photo'],
  [/^\/api\/media(\/|$)/, 'Photo'],
  [/^\/api\/umuganda(\/|$)/, 'Umuganda'],
  [/^\/api\/alerts(\/|$)/, 'Alert'],
  [/^\/api\/users(\/|$)/, 'Account'],
  [/^\/api\/(me|auth)(\/|$)/, 'Their account'],
  [/^\/api\/institutions(\/|$)/, 'Institution'],
  [/^\/api\/messages(\/|$)/, 'Message'],
  [/^\/api\/notifications(\/|$)/, 'Notifications'],
  [/^\/api\/feedback(\/|$)/, 'Feedback'],
  [/^\/api\/settings(\/|$)/, 'Settings'],
  [/^\/api\/digest(\/|$)/, 'Weekly digest'],
  [/^\/api\/admin\/demo(\/|$)/, 'Sample data'],
];

export const resourceOfPath = (path: string): Text => msg(RESOURCE_OF_PATH.find(([pattern]) => pattern.test(path))?.[1] ?? 'Umusanzu Wanjye');

/** What an entry with no target acted on: for most actions, the part of the platform it belongs to. */
const AREA_TARGET: Record<AuditArea, string> = {
  auth: 'Their account',
  reports: 'Report',
  people: 'Account',
  alerts: 'Alert',
  settings: 'Settings',
  moderation: 'Report',
  messages: 'Message',
  feedback: 'Umusanzu Wanjye',
  system: 'Umusanzu Wanjye',
};

const ACTION_TARGET: Record<string, string> = {
  'Reloaded the sample data': 'Sample data',
  'Sent the weekly digest': 'Weekly digest',
  'Sent feedback about the platform': 'Umusanzu Wanjye',
};

export function targetOfAction(action: Text, area: AuditArea): Text {
  return msg(ACTION_TARGET[typeof action === 'string' ? action : action.key] ?? AREA_TARGET[area]);
}
