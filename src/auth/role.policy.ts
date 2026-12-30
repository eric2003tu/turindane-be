import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from './auth.types.js';

/**
 * Route checks by role. Administrators run the platform and pass every one.
 * Checks on a particular record (a report, a message) live in that feature's policy.
 */
@Policy()
export class RolePolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'admin') return true;
  }

  admin(_user: AuthUser | null) {
    return false;
  }

  /** Leaders and institution staff: the people who handle reports. */
  staff(user: AuthUser | null) {
    return user?.role === 'leader' || user?.role === 'institution';
  }

  leader(user: AuthUser | null) {
    return user?.role === 'leader';
  }

  institution(user: AuthUser | null) {
    return user?.role === 'institution' && !!user.institutionId;
  }

  /** Leaders and administrators send area alerts. */
  alerts(user: AuthUser | null) {
    return user?.role === 'leader';
  }
}
