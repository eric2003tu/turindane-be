import { createHash } from 'node:crypto';
import { AuthService } from './auth.service.js';
import { resetMail } from '../mail/messages.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const ANSWER = { message: 'If an account uses this email, a link to choose a new password is on its way.' };

/** An AuthService whose database, mail and settings are stand-ins that record what they were asked. */
function setup({ account = true, sentThisHour = 0, perHour = 3 } = {}) {
  const created: { id: string; userId: string }[] = [];
  const cancelled: unknown[] = [];
  const resets = () => {
    const q = {
      where: () => q,
      aggregate: () => Promise.resolve({ count: sentThisHour }),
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
  const auth = new AuthService(db as never, users as never, {} as never, {} as never, audit as never, config as never, {} as never, mail as never);
  return { auth, users, mail, created, cancelled };
}

/** The background work forgotPassword starts. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('forgot password', () => {
  it('never puts the link in the answer, and emails it to the address alone', async () => {
    const { auth, mail, created } = setup();
    expect(auth.forgotPassword('Aline@Example.rw', 'rw')).toEqual(ANSWER);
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
    expect(auth.forgotPassword('nobody@example.rw')).toEqual(ANSWER);
    await settle();
    expect(mail.send).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  it('cancels the links sent before, so only the newest works', async () => {
    const { auth, cancelled } = setup();
    auth.forgotPassword('aline@example.rw');
    await settle();
    expect(cancelled).toEqual([{ usedAt: expect.any(Date) }]);
  });

  it('sends at most three links an hour to one account', async () => {
    const { auth, mail, created } = setup({ sentThisHour: 3 });
    expect(auth.forgotPassword('aline@example.rw')).toEqual(ANSWER);
    await settle();
    expect(mail.send).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  it('sends every link when RESET_LINKS_PER_HOUR is 0', async () => {
    const { auth, mail, created } = setup({ sentThisHour: 50, perHour: 0 });
    auth.forgotPassword('aline@example.rw');
    await settle();
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
  });
});

describe('reset email', () => {
  it('escapes the name, so it cannot add HTML to the message', () => {
    const sent = resetMail('en', { name: '<img src=x onerror=alert(1)> Kalisa', email: 'kalisa@example.rw' }, 'https://turindane.example/auth/reset-password?token=abc', 30);
    expect(sent.html).not.toContain('<img src=x');
    expect(sent.html).toContain('&lt;img');
  });
});
