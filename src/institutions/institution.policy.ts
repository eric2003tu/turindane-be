import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types.js';

/** Record checks on an institution. Administrators pass every one. */
@Policy()
export class InstitutionPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'admin') return true;
  }

  /** Its own staff keep its public details up to date. */
  editDetails(user: AuthUser, institution: { id: string }) {
    return user.role === 'institution' && user.institutionId === institution.id;
  }

  /** Its leader adds, edits and removes the people on its team. */
  manageStaff(user: AuthUser, institution: { id: string; leaderId: string | null }) {
    return user.role === 'institution' && user.institutionId === institution.id && institution.leaderId === user.id;
  }

  /** Its staff list, with phones and emails: the people who work with it. */
  viewStaff(user: AuthUser, institution: { id: string }) {
    return user.role === 'leader' || (user.role === 'institution' && user.institutionId === institution.id);
  }
}
