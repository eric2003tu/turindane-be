import { describe, expect, it } from 'vitest';
import { systemAdminFrom } from './system-admin.js';

describe('systemAdminFrom', () => {
  it('is null when no email is set', () => {
    expect(systemAdminFrom({})).toBeNull();
  });

  it('reads the account, with the email in lower case and a default name', () => {
    expect(systemAdminFrom({ SYSTEM_ADMIN_EMAIL: 'Admin@Example.com', SYSTEM_ADMIN_PASSWORD: '12345678' })).toEqual({
      email: 'admin@example.com',
      password: '12345678',
      name: 'System Administrator',
    });
  });

  it('needs a password of at least 8 characters with the email', () => {
    expect(() => systemAdminFrom({ SYSTEM_ADMIN_EMAIL: 'admin@example.com' })).toThrow(/SYSTEM_ADMIN_PASSWORD/);
    expect(() => systemAdminFrom({ SYSTEM_ADMIN_EMAIL: 'admin@example.com', SYSTEM_ADMIN_PASSWORD: 'short' })).toThrow(/SYSTEM_ADMIN_PASSWORD/);
  });

  it('refuses an address that is not an email', () => {
    expect(() => systemAdminFrom({ SYSTEM_ADMIN_EMAIL: 'admin', SYSTEM_ADMIN_PASSWORD: '12345678' })).toThrow(/SYSTEM_ADMIN_EMAIL/);
  });
});
