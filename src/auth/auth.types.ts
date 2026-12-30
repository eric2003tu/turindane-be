import type { UserRow } from '../users/users.repository.js';

/** The signed-in person, loaded on every request, without the password hash. */
export type AuthUser = Omit<UserRow, 'passwordHash'>;

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
