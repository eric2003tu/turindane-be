import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types.js';

/** Record checks on an alert. Administrators pass every one. */
@Policy()
export class AlertPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'admin') return true;
  }

  /** Its sender edits, ends, restarts or deletes it. */
  manage(user: AuthUser, alert: { createdById: string | null }) {
    return user.role === 'leader' && alert.createdById === user.id;
  }

  /** Pinning puts one alert above everyone's: administrators only. */
  pin(_user: AuthUser, _alert: { createdById: string | null }) {
    return false;
  }
}
