import { HttpException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service.js';
import { resetMail } from '../mail/messages.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const MESSAGE = 'If an account uses this email, a link to choose a new password is on its way.';

/** An AuthService whose database, cache, mail and settings are stand-ins that record what they were asked. */
function setup({ account = true, perHour = 3 } = {}) {
  const created: { id: string; userId: string }[] = [];
  const cancelled: unknown[] = [];
  const resets = () => {
    const q = {
      where: () => q,
      updateAll: (patch: unknown) => Promise.resolve(void cancelled.push(patch)),
      create: (row: { id: string; userId: string }) => Promise.resolve(void created.push(row)),
    };
    return q;
  };
  const db = { orm: { PasswordReset: resets() }, transaction: (work: (tx: unknown) => Promise<unknown>) => work({ orm: { public: { PasswordReset: resets() } } }) };
  const users = { findByEmail: vi.fn(() => Promise.resolve(account ? { id: 'u1', email: 'aline@example.rw', name: 'Aline Uwase', status: 'active' } : null)) };
  const audit = { record: vi.fn(() => Promise.resolve()) };
  const settings: Record<string, unknown> = { APP_URL: 'https://turindane.example', RESET_LINKS_IN_CONSOLE: false, RESET_LINKS_PER_HOUR: perHour };
  const config = { get: (key: string) => settings[key] };
  const mail = { configured: true, send: vi.fn(() => Promise.resolve(true)) };
  const stored = new Map<string, unknown>();
  const cache = { get: (key: string) => Promise.resolve(stored.get(key)), set: (key: string, value: unknown) => Promise.resolve(void stored.set(key, value)) };
  const auth = new AuthService(db as never, users as never, {} as never, {} as never, audit as never, config as never, {} as never, mail as never, cache as never, {} as never, { available: false } as never);
  return { auth, users, mail, created, cancelled };
}

/** The background work forgotPassword starts. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** What a refused request says, or nothing if it was not refused. */
const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: unknown) => (error instanceof HttpException ? { status: error.getStatus(), body: error.getResponse() } : error),
  );

describe('forgot password', () => {
  it('never puts the link in the answer, and emails it to the address alone', async () => {
    const { auth, mail, created } = setup();
    expect(await auth.forgotPassword({ email: 'Aline@Example.rw', language: 'rw' })).toEqual({ message: MESSAGE, linksLeft: 2, availableAt: null });
    await settle();

    expect(mail.send).toHaveBeenCalledTimes(1);
    const [to, sent] = mail.send.mock.calls[0] as unknown as [string, { text: string; subject: string }];
    expect(to).toBe('aline@example.rw');
    expect(sent.subject).toBe(resetMail('rw', { name: 'Aline', email: 'aline@example.rw' }, 'https://turindane.example', 30).subject);
    const token = /reset-password\?token=([\w-]+)/.exec(sent.text)?.[1];
    expect(token).toBeDefined();
    // Only its hash is kept: the database alone cannot be used to reset a password.
    expect(created).toEqual([expect.objectContaining({ id: sha256(token!), userId: 'u1' })]);
  });

  it('gives the same answer for an address with no account, and sends nothing', async () => {
    const { auth, mail, created } = setup({ account: false });
    expect(await auth.forgotPassword({ email: 'nobody@example.rw' })).toEqual({ message: MESSAGE, linksLeft: 2, availableAt: null });
    await settle();
    expect(mail.send).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  it('cancels the links sent before, so only the newest works', async () => {
    const { auth, cancelled } = setup();
    await auth.forgotPassword({ email: 'aline@example.rw' });
    await settle();
    expect(cancelled).toEqual([{ usedAt: expect.any(Date) }]);
  });

  it('allows three links an hour per address, then says when the next one can be asked for', async () => {
    const { auth, mail } = setup();
    expect((await auth.forgotPassword({ email: 'aline@example.rw' })).linksLeft).toBe(2);
    expect((await auth.forgotPassword({ email: 'ALINE@example.rw ' })).linksLeft).toBe(1);
    const last = await auth.forgotPassword({ email: 'aline@example.rw' });
    expect(last.linksLeft).toBe(0);
    expect(Date.parse(last.availableAt!)).toBeGreaterThan(Date.now() + 59 * 60_000);

    const refused = await refusal(auth.forgotPassword({ email: 'aline@example.rw' }));
    expect(refused).toEqual({ status: 429, body: expect.objectContaining({ availableAt: last.availableAt }) });
    await settle();
    expect(mail.send).toHaveBeenCalledTimes(3);
  });

  it('limits an address with no account the same way, so the limit tells nobody who is registered', async () => {
    const { auth } = setup({ account: false });
    for (const left of [2, 1, 0]) expect((await auth.forgotPassword({ email: 'nobody@example.rw' })).linksLeft).toBe(left);
    expect(await refusal(auth.forgotPassword({ email: 'nobody@example.rw' }))).toEqual({ status: 429, body: expect.objectContaining({ availableAt: expect.any(String) }) });
  });

  it('counts each address on its own', async () => {
    const { auth } = setup();
    for (let i = 0; i < 3; i++) await auth.forgotPassword({ email: 'aline@example.rw' });
    expect((await auth.forgotPassword({ email: 'kalisa@example.rw' })).linksLeft).toBe(2);
  });

  it('has no limit when RESET_LINKS_PER_HOUR is 0', async () => {
    const { auth, mail } = setup({ perHour: 0 });
    for (let i = 0; i < 5; i++) expect(await auth.forgotPassword({ email: 'aline@example.rw' })).toEqual({ message: MESSAGE, linksLeft: null, availableAt: null });
    await settle();
    expect(mail.send).toHaveBeenCalledTimes(5);
  });
});

describe('reset email', () => {
  it('escapes the name, so it cannot add HTML to the message', () => {
    const sent = resetMail('en', { name: '<img src=x onerror=alert(1)> Kalisa', email: 'kalisa@example.rw' }, 'https://turindane.example/auth/reset-password?token=abc', 30);
    expect(sent.html).not.toContain('<img src=x');
    expect(sent.html).toContain('&lt;img');
  });
});
