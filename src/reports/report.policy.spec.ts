import type { AuthUser } from '../auth/auth.types.js';
import { ReportPolicy, seesLocation } from './report.policy.js';
import type { ReportContext } from './reports.types.js';

const kibagabaga = { province: 'kigali', district: 'Gasabo', sector: 'Kimironko', cell: 'Kibagabaga', village: 'Akintwari' };
const musanze = { province: 'north', district: 'Musanze', sector: 'Muhoza', cell: 'Mpenge', village: 'Rukoro' };

const person = (id: string, role: AuthUser['role'], extra: Partial<AuthUser> = {}) => ({ id, role, ...kibagabaga, leaderLevel: null, institutionId: null, ...extra }) as AuthUser;
const report = (extra: Partial<ReportContext> = {}) =>
  ({
    id: 'r1',
    authorId: 'u_author',
    status: 'received',
    category: 'road',
    level: 'cell',
    hidden: false,
    institutionId: null,
    inChargeId: null,
    firstResponseAt: null,
    flaggedAt: null,
    umugandaDate: null,
    umugandaDoneAt: null,
    ...kibagabaga,
    ...extra,
  }) as ReportContext;

const policy = new ReportPolicy();
const author = person('u_author', 'resident');
const neighbour = person('u_neighbour', 'resident');
const villageLeader = person('u_village', 'leader', { leaderLevel: 'village' });
const nextVillageLeader = person('u_village2', 'leader', { leaderLevel: 'village', village: 'Karisimbi' });
const cellLeader = person('u_cell', 'leader', { leaderLevel: 'cell' });
const sectorLeader = person('u_sector', 'leader', { leaderLevel: 'sector' });
const farLeader = person('u_far', 'leader', { leaderLevel: 'sector', ...musanze });
const rib = person('u_rib', 'institution', { institutionId: 'inst_rib' });
const admin = person('u_admin', 'admin');

describe('ReportPolicy', () => {
  it("shows the reporter's shared position only to them, administrators and the people handling it", () => {
    const sent = report({ inChargeId: 'inst_rib' });
    expect(seesLocation(author, sent)).toBe(true);
    expect(seesLocation(admin, sent)).toBe(true);
    expect(seesLocation(cellLeader, sent)).toBe(true);
    expect(seesLocation(sectorLeader, sent)).toBe(true);
    expect(seesLocation(rib, sent)).toBe(true);
    expect(seesLocation(rib, report({ institutionId: 'inst_rib' }))).toBe(true);
    expect(seesLocation(neighbour, sent)).toBe(false);
    expect(seesLocation(farLeader, sent)).toBe(false);
    expect(seesLocation(person('u_reg', 'institution', { institutionId: 'inst_reg' }), sent)).toBe(false);
  });

  it('shows a private report (abuse) only to its reporter, the leader holding it and the institution on it', () => {
    const withSector = report({ category: 'abuse', level: 'sector', leaderId: 'u_sector' } as Partial<ReportContext>);
    expect(policy.view(author, withSector)).toBe(true);
    expect(policy.view(sectorLeader, withSector)).toBe(true);
    // The leaders nearest to the people involved, and everyone else, do not see it.
    expect(policy.view(villageLeader, withSector)).toBe(false);
    expect(policy.view(cellLeader, withSector)).toBe(false);
    expect(policy.view(neighbour, withSector)).toBe(false);
    expect(policy.view(rib, withSector)).toBe(false);
    const withTeam = report({ category: 'abuse', level: 'sector', leaderId: null, institutionId: 'inst_rib' } as Partial<ReportContext>);
    expect(policy.view(rib, withTeam)).toBe(true);
    expect(policy.view(sectorLeader, withTeam)).toBe(false);
    expect(policy.before(admin, 'view')).toBe(true);
  });

  it('shows a hidden report only to its reporter and the people handling it', () => {
    const hidden = report({ hidden: true, inChargeId: 'inst_rib' });
    expect(policy.view(author, hidden)).toBe(true);
    expect(policy.view(cellLeader, hidden)).toBe(true);
    expect(policy.view(rib, hidden)).toBe(true);
    expect(policy.view(neighbour, hidden)).toBe(false);
    expect(policy.view(farLeader, hidden)).toBe(false);
  });

  it('lets the reporter edit only while nobody has acted on it', () => {
    expect(policy.edit(author, report())).toBe(true);
    expect(policy.edit(author, report({ firstResponseAt: new Date() }))).toBe(false);
    expect(policy.edit(neighbour, report())).toBe(false);
  });

  it('gives the status to the office handling it, not to an office above it', () => {
    expect(policy.setStatus(cellLeader, report())).toBe(true);
    expect(policy.setStatus(sectorLeader, report())).toBe(false);
    expect(policy.setStatus(sectorLeader, report({ level: 'sector' }))).toBe(true);
    expect(policy.setStatus(rib, report({ institutionId: 'inst_rib' }))).toBe(true);
  });

  it('lets a village leader handle a report from their village and pass it up to the cell', () => {
    const fromVillage = report({ level: 'village' });
    expect(policy.setStatus(villageLeader, fromVillage)).toBe(true);
    expect(policy.escalate(villageLeader, fromVillage)).toBe(true);
    expect(policy.setStatus(nextVillageLeader, fromVillage)).toBe(false);
    expect(policy.view(nextVillageLeader, report({ level: 'village', hidden: true }))).toBe(false);
    // The offices above see it and can take it over, but do not act on it while the village has it.
    expect(policy.setStatus(cellLeader, fromVillage)).toBe(false);
    expect(policy.takeOver(cellLeader, fromVillage)).toBe(true);
    expect(policy.takeOver(sectorLeader, fromVillage)).toBe(true);
    // Once the cell has it, the village no longer acts on it.
    expect(policy.setStatus(villageLeader, report({ level: 'cell' }))).toBe(false);
  });

  it('lets the institution in charge take a report on while it is open, even once a leader started work', () => {
    const theft = (extra: Partial<ReportContext> = {}) => report({ category: 'theft', inChargeId: 'inst_rib', ...extra });
    expect(policy.takeCharge(rib, theft())).toBe(true);
    expect(policy.takeCharge(rib, theft({ status: 'in_progress' }))).toBe(true);
    expect(policy.takeCharge(rib, theft({ status: 'resolved' }))).toBe(false);
    expect(policy.takeCharge(rib, theft({ institutionId: 'inst_rib' }))).toBe(false);
    expect(policy.takeCharge(rib, theft({ inChargeId: 'inst_rtda' }))).toBe(false);
  });

  it('keeps reporters from confirming or flagging their own report', () => {
    expect(policy.upvote(author, report())).toBe(false);
    expect(policy.upvote(neighbour, report())).toBe(true);
    expect(policy.flag(author, report())).toBe(false);
    expect(policy.flag(neighbour, report({ flaggedAt: new Date() }))).toBe(false);
  });

  it('lets administrators through everything except what belongs to reporters and leaders', () => {
    expect(policy.before(admin, 'delete')).toBe(true);
    expect(policy.before(admin, 'moderate')).toBe(true);
    expect(policy.before(admin, 'upvote')).toBeUndefined();
    expect(policy.before(admin, 'giveFeedback')).toBeUndefined();
    expect(policy.before(neighbour, 'delete')).toBeUndefined();
  });

  it('puts a report on the Umuganda list only for a leader of its area, once', () => {
    expect(policy.planUmuganda(sectorLeader, report())).toBe(true);
    expect(policy.planUmuganda(farLeader, report())).toBe(false);
    expect(policy.planUmuganda(sectorLeader, report({ category: 'theft' }))).toBe(false);
    expect(policy.planUmuganda(sectorLeader, report({ umugandaDate: '2027-01-30' }))).toBe(false);
  });
});
