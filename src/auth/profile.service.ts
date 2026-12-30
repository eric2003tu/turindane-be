import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { located } from '../common/place.dto.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import type { UpdatePreferencesDto, UpdateProfileDto, UserDto } from '../users/users.dto.js';
import { toUserDto } from '../users/users.mapper.js';
import { accountChanges, preferenceChanges } from '../users/user-changes.js';
import { UsersRepository, type UserRow } from '../users/users.repository.js';
import type { AuthUser } from './auth.types.js';

/** The signed-in person's own account. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
  ) {}

  async me(user: AuthUser): Promise<UserDto> {
    const row = await this.users.findById(user.id);
    if (!row) throw new NotFoundException('Account not found');
    return toUserDto(row);
  }

  async update(user: AuthUser, patch: UpdateProfileDto): Promise<UserDto> {
    // A leader's place is the unit they lead, and staff are placed by administrators.
    if (patch.place && user.role !== 'resident') throw new ForbiddenException('Only residents change where they live here; ask an administrator');
    const current = await this.current(user);
    const row = await this.db.transaction(async (tx) => {
      const updated = await this.users.update(
        user.id,
        {
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
          ...(patch.bio !== undefined ? { bio: patch.bio?.trim() || null } : {}),
          ...(patch.place ? located(patch.place) : {}),
        },
        tx.orm.public,
      );
      await this.audit.record(
        { actorId: user.id, area: 'people', action: msg('Updated their profile'), target: updated!.name, href: '/admin/users', changes: await accountChanges(tx.orm.public, current, updated!) },
        tx.orm.public,
      );
      return updated!;
    });
    return toUserDto(row);
  }

  /** Which notifications the person gets. Logged like every other change, so the system logs show everything. */
  async preferences(user: AuthUser, patch: UpdatePreferencesDto): Promise<UserDto> {
    const current = await this.current(user);
    const row = await this.db.transaction(async (tx) => {
      const updated = await this.users.update(
        user.id,
        {
          ...(patch.areaAlerts !== undefined ? { prefAreaAlerts: patch.areaAlerts } : {}),
          ...(patch.reportUpdates !== undefined ? { prefReportUpdates: patch.reportUpdates } : {}),
          ...(patch.comments !== undefined ? { prefComments: patch.comments } : {}),
          ...(patch.sms !== undefined ? { prefSms: patch.sms } : {}),
          ...(patch.weeklyDigest !== undefined ? { prefWeeklyDigest: patch.weeklyDigest } : {}),
        },
        tx.orm.public,
      );
      await this.audit.record(
        { actorId: user.id, area: 'people', action: msg('Changed their notification settings'), target: updated!.name, href: '/admin/users', changes: preferenceChanges(current, updated!) },
        tx.orm.public,
      );
      return updated!;
    });
    return toUserDto(row);
  }

  private async current(user: AuthUser): Promise<UserRow> {
    const row = await this.users.findById(user.id);
    if (!row) throw new NotFoundException('Account not found');
    return row;
  }
}
