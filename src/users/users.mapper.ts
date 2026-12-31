import { asOptionalText } from '../common/text.js';
import { placeOf } from '../common/place.dto.js';
import type { PersonDto, UserDto } from './users.dto.js';
import type { UserRow } from './users.repository.js';

type UserLike = Omit<UserRow, 'passwordHash'>;

export function toUserDto(u: UserLike): UserDto {
  return {
    id: u.id,
    name: u.name,
    email: u.email ?? undefined,
    phone: u.phone,
    role: u.role,
    place: { province: u.province, ...placeOf(u) },
    joinedAt: u.joinedAt.toISOString(),
    status: u.status,
    title: asOptionalText(u.title),
    leaderLevel: u.leaderLevel ?? undefined,
    institutionId: u.institutionId ?? undefined,
    bio: u.bio ?? undefined,
    prefs: {
      areaAlerts: u.prefAreaAlerts,
      reportUpdates: u.prefReportUpdates,
      comments: u.prefComments,
      sms: u.prefSms,
      weeklyDigest: u.prefWeeklyDigest,
    },
  };
}

export function toPersonDto(u: Pick<UserLike, 'id' | 'name' | 'role' | 'title' | 'leaderLevel' | 'institutionId'>): PersonDto {
  return {
    id: u.id,
    name: u.name,
    role: u.role,
    title: asOptionalText(u.title),
    leaderLevel: u.leaderLevel ?? undefined,
    institutionId: u.institutionId ?? undefined,
  };
}
