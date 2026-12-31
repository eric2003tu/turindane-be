import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { MailModule } from '../mail/mail.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController, MeController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GoogleIdentity } from './google-identity.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PhoneCodesService } from './phone-codes.service.js';
import { ProfileService } from './profile.service.js';
import { PostgresRefreshTokenStore } from './refresh-token.store.js';
import { RolePolicy } from './role.policy.js';

/** Sign-up, sign-in, tokens and the signed-in person's account. `AuthenticationModule` itself is set up in AppModule. */
@Module({
  imports: [UsersModule, AuditModule, MailModule, SmsModule],
  controllers: [AuthController, MeController],
  providers: [AuthService, GoogleIdentity, PhoneCodesService, ProfileService, JwtAuth, PostgresRefreshTokenStore, RolePolicy],
})
export class AuthModule {}
