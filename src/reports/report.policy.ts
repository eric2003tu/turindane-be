import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth.types.js';
import { placeOf } from '../common/place.dto.js';
import { levelAbove, levelRank, PRIVATE_CATEGORIES } from '../domain/catalog.js';
import { sameUnit } from '../domain/hierarchy.js';
import { UMUGANDA_CATEGORIES } from '../domain/rwanda.js';
import { isOpenStatus, isUntouched, type ReportContext } from './reports.types.js';

/** Rules that bind administrators too: they are about being the reporter, a leader or a team, not about power. */
const NOT_FOR_ADMINS = new Set(['edit', 'upvote', 'flag', 'takeOver', 'takeCharge', 'requestUpdate', 'planUmuganda', 'giveFeedback']);

/** True when the report is inside the area the leader is responsible for. */
export const covers = (user: AuthUser, r: ReportContext) => user.role === 'leader' && !!user.leaderLevel && sameUnit(placeOf(user), placeOf(r), user.leaderLevel);

/** The leader whose office is handling the report now. */
export const handles = (user: AuthUser, r: ReportContext) => covers(user, r) && user.leaderLevel === r.level;

/** Institution staff whose institution a leader handed the report to. */
export const assignedToTeam = (user: AuthUser, r: ReportContext) => user.role === 'institution' && !!user.institutionId && r.institutionId === user.institutionId;

/** Institution staff whose institution is in charge of the report's type: they follow it from the start. */
export const inCharge = (user: AuthUser, r: ReportContext) => user.role === 'institution' && !!user.institutionId && r.inChargeId === user.institutionId;

const isAuthor = (user: AuthUser, r: ReportContext) => r.authorId === user.id;

/**
 * The position the reporter shared from their phone is for the people who act on the report: the reporter,
 * administrators, the leaders over its area and the institutions on it. Everyone else sees the pin on the map.
 */
export const seesLocation = (user: AuthUser, r: ReportContext) => user.role === 'admin' || isAuthor(user, r) || covers(user, r) || assignedToTeam(user, r) || inCharge(user, r);

/**
 * Who may do what with a report: the same rules as the frontend's action
 * panels. No one approves a report; it is public, and with the office and
 * the institution in charge, as soon as it is sent.
 */
@Policy()
export class ReportPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null, ability: string) {
    if (user?.role === 'admin' && !NOT_FOR_ADMINS.has(ability)) return true;
  }

  /**
   * Reports are public, except one an administrator took off the list: its reporter and the people handling it
   * still see it. A private one (abuse) only its reporter, the one leader holding it and the institution on it.
   */
  view(user: AuthUser, r: ReportContext) {
    if (PRIVATE_CATEGORIES.includes(r.category)) return isAuthor(user, r) || r.leaderId === user.id || assignedToTeam(user, r) || inCharge(user, r);
    return !r.hidden || isAuthor(user, r) || covers(user, r) || assignedToTeam(user, r) || inCharge(user, r);
  }

  /** The reporter corrects their report while nobody has acted on it. */
  edit(user: AuthUser, r: ReportContext) {
    return isAuthor(user, r) && isUntouched(r);
  }

  /** The reporter withdraws it while nobody has acted on it; administrators delete any report. */
  delete(user: AuthUser, r: ReportContext) {
    return isAuthor(user, r) && isUntouched(r);
  }

  /** The office handling it, or the institution it was handed to. */
  setStatus(user: AuthUser, r: ReportContext) {
    return handles(user, r) || assignedToTeam(user, r);
  }

  /** The office handling it files it under another type or changes how urgent it is. */
  classify(user: AuthUser, r: ReportContext) {
    return handles(user, r);
  }

  /** The office handling it hands it to an institution, or to another one. */
  escalate(user: AuthUser, r: ReportContext) {
    return handles(user, r) && isOpenStatus(r.status);
  }

  /** The office handling it passes it to the next office up. */
  escalateUp(user: AuthUser, r: ReportContext) {
    return handles(user, r) && isOpenStatus(r.status) && levelAbove(r.level) !== undefined;
  }

  /** A leader above the office handling it takes it on themselves. */
  takeOver(user: AuthUser, r: ReportContext) {
    return covers(user, r) && levelRank(user.leaderLevel!) > levelRank(r.level) && isOpenStatus(r.status);
  }

  /**
   * The institution in charge of its type takes it on without waiting for a leader to hand it over, also
   * once a leader has started work on it: the team then carries on, and gets the credit.
   */
  takeCharge(user: AuthUser, r: ReportContext) {
    return inCharge(user, r) && !assignedToTeam(user, r) && isOpenStatus(r.status);
  }

  /** The team it was handed to gives it to one of its members. */
  assign(user: AuthUser, r: ReportContext) {
    return assignedToTeam(user, r);
  }

  /** The team it was handed to gives it back to the community leader. */
  returnToLeader(user: AuthUser, r: ReportContext) {
    return assignedToTeam(user, r) && isOpenStatus(r.status);
  }

  /** An institution following it asks the offices how far it has got. */
  requestUpdate(user: AuthUser, r: ReportContext) {
    return isOpenStatus(r.status) && (assignedToTeam(user, r) || inCharge(user, r));
  }

  comment(user: AuthUser, r: ReportContext) {
    return this.view(user, r);
  }

  /** Neighbours confirm a problem; the reporter has already said it. */
  upvote(user: AuthUser, r: ReportContext) {
    return !isAuthor(user, r) && this.view(user, r);
  }

  follow(user: AuthUser, r: ReportContext) {
    return this.view(user, r);
  }

  /** Anyone but the reporter tells the administrators something is wrong with a post. */
  flag(user: AuthUser, r: ReportContext) {
    return !isAuthor(user, r) && !r.flaggedAt && this.view(user, r);
  }

  /** Clearing flags, unpublishing and removing comments: administrators only. */
  moderate(_user: AuthUser, _r: ReportContext) {
    return false;
  }

  /** The reporter and the people handling it add photos. Photos of the finished fix come from the people handling it. */
  addPhotos(user: AuthUser, r: ReportContext, stage: 'update' | 'after') {
    const responder = covers(user, r) || assignedToTeam(user, r) || inCharge(user, r);
    return stage === 'after' ? responder : responder || isAuthor(user, r);
  }

  /** A leader whose area holds it puts it on the list for an Umuganda morning. */
  planUmuganda(user: AuthUser, r: ReportContext) {
    return covers(user, r) && isOpenStatus(r.status) && UMUGANDA_CATEGORIES.includes(r.category) && !r.umugandaDate;
  }

  /** A leader whose area holds it takes it off the list, or marks the work as done. */
  manageUmuganda(user: AuthUser, r: ReportContext) {
    return covers(user, r) && !!r.umugandaDate && !r.umugandaDoneAt;
  }

  /** The reporter says how the report was handled, once it is resolved or closed. */
  giveFeedback(user: AuthUser, r: ReportContext) {
    return isAuthor(user, r) && (r.status === 'resolved' || r.status === 'closed');
  }
}
