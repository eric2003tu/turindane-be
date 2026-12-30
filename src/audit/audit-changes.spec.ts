import { describe, expect, it } from 'vitest';
import { msg } from '../domain/text.js';
import { changed, changesBetween, moment, onlyChanged, placeText, type AuditField } from './audit-changes.js';
import { areaOfPath, requestAction } from './request-entry.js';
import { requestOfAction, resourceOfPath, targetOfAction } from './action-requests.js';

interface Note {
  title: string;
  status: string;
  body: string | null;
  photo: string | null;
}

const FIELDS: AuditField<Note>[] = [
  { field: 'Title', value: (n) => n.title, kind: 'words' },
  { field: 'Status', value: (n) => msg('{status}', { status: n.status }) },
  { field: 'Description', value: (n) => n.body, kind: 'words' },
  { field: 'Photo', value: (n) => n.photo, kind: 'image' },
];

const note: Note = { title: 'Broken light', status: 'received', body: 'On the corner', photo: null };

describe('changesBetween', () => {
  it('lists only the fields that read differently', () => {
    const after = { ...note, status: 'in_progress', body: 'On the corner' };
    expect(changesBetween(FIELDS, note, after)).toEqual([{ field: msg('Status'), before: msg('{status}', { status: 'received' }), after: msg('{status}', { status: 'in_progress' }) }]);
  });

  it('lists every field a new record has, with nothing before', () => {
    const changes = changesBetween(FIELDS, null, note);
    expect(changes.map((c) => c.field)).toEqual([msg('Title'), msg('Status'), msg('Description')]);
    expect(changes.every((c) => c.before === null)).toBe(true);
    expect(changes[0]).toMatchObject({ after: 'Broken light', kind: 'words' });
  });

  it('lists every field a removed record had, with nothing after', () => {
    const changes = changesBetween(FIELDS, { ...note, photo: 'media/a.jpg' }, null);
    expect(changes).toHaveLength(4);
    expect(changes.every((c) => c.after === null)).toBe(true);
    expect(changes[3]).toEqual({ field: msg('Photo'), before: 'media/a.jpg', after: null, kind: 'image' });
  });

  it('treats blank words as no value', () => {
    expect(changesBetween(FIELDS, { ...note, body: null }, { ...note, body: '   ' })).toEqual([]);
  });
});

describe('changed and onlyChanged', () => {
  it('drops a change whose value stayed the same', () => {
    expect(onlyChanged([changed('Rating', '4', '4'), changed('Fixed', msg('No'), msg('Yes'))])).toEqual([{ field: msg('Fixed'), before: msg('No'), after: msg('Yes') }]);
  });
});

describe('values', () => {
  it('keeps a moment as an ISO time the page formats', () => {
    expect(moment(new Date('2026-12-30T14:41:20Z'))).toEqual(msg('{at}', { at: '2026-12-30T14:41:20.000Z' }));
    expect(moment(null)).toBeNull();
  });

  it('writes a place from the village up, skipping blanks', () => {
    expect(placeText({ village: '', cell: 'Rugando', sector: 'Kimihurura', district: 'Gasabo' })).toBe('Rugando, Kimihurura, Gasabo');
  });
});

describe('request entries', () => {
  it('names the part of the platform from the path', () => {
    expect(areaOfPath('/api/auth/sign-in')).toBe('auth');
    expect(areaOfPath('/api/reports/r_1/status')).toBe('reports');
    expect(areaOfPath('/api/users/u_1')).toBe('people');
    expect(areaOfPath('/api/admin/demo/reset')).toBe('settings');
    expect(areaOfPath('/api/authors')).toBe('system');
    expect(areaOfPath('/api/nowhere')).toBe('system');
  });

  it('says what happened by the status code', () => {
    expect(requestAction(201)).toEqual(msg('Request completed'));
    expect(requestAction(401)).toEqual(msg('Refused: not signed in'));
    expect(requestAction(404)).toEqual(msg('Refused: not found'));
    expect(requestAction(422)).toEqual(msg('Refused: invalid request'));
    expect(requestAction(503)).toEqual(msg('Failed: server error'));
  });
});

describe('actions recorded before requests were logged', () => {
  it('takes the route and status from the action, with the record id from its page', () => {
    expect(requestOfAction(msg('Changed the status'), '/admin/reports/r_7')).toEqual({ operation: 'reports.setStatus', method: 'POST', path: '/api/reports/r_7/status', statusCode: 200 });
    expect(requestOfAction(msg('Signed in'))).toMatchObject({ method: 'POST', path: '/api/auth/sign-in', statusCode: 200 });
    expect(requestOfAction(msg('Edited an alert'), '/admin/alerts')).toMatchObject({ path: '/api/alerts/:id' });
    expect(requestOfAction(msg('Something new'))).toBeUndefined();
  });

  it('names what a request acted on, by its route', () => {
    expect(resourceOfPath('/api/reports/r_404')).toEqual(msg('Report'));
    expect(resourceOfPath('/api/me/preferences')).toEqual(msg('Their account'));
    expect(targetOfAction(msg('Reloaded the sample data'), 'settings')).toEqual(msg('Sample data'));
    expect(targetOfAction(msg('Signed out'), 'auth')).toEqual(msg('Their account'));
  });
});
