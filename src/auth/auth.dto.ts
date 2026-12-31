import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, Matches, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { PlaceDto } from '../common/place.dto.js';
import { LANGUAGES, type Language } from '../translation/mymemory.client.js';
import { UserDto } from '../users/users.dto.js';

const given = (value: unknown) => value !== undefined && value !== null && value !== '';

export class SignUpDto {
  @ApiProperty({ example: 'Aline Uwase' }) @IsString() @Length(2, 100) name: string;
  @ApiPropertyOptional({ example: 'aline@example.rw', description: 'Optional: without it, the phone must be a Rwandan mobile number no other account uses' })
  @ValidateIf((o: SignUpDto) => given(o.email))
  @IsEmail()
  @MaxLength(200)
  email?: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8) @MaxLength(200) password: string;
  @ApiProperty({ type: PlaceDto, description: 'Where the person lives: alerts and the feed follow it' })
  @ValidateNested()
  @Type(() => PlaceDto)
  place: PlaceDto;
}

/** Signing in with an email, or with a phone number instead. */
export class SignInDto {
  @ApiPropertyOptional({ description: 'The email, or leave it out and give the phone' }) @ValidateIf((o: SignInDto) => !given(o.phone)) @IsEmail() @MaxLength(200) email?: string;
  @ApiPropertyOptional({ example: '0788 123 456', description: 'A Rwandan mobile number, in place of the email' })
  @ValidateIf((o: SignInDto) => !given(o.email))
  @IsString()
  @Length(6, 30)
  phone?: string;
  @ApiProperty() @IsString() @MaxLength(200) password: string;
}

export class GoogleSignInDto {
  @ApiProperty({ description: 'The ID token Google Identity Services gives the page (its `credential`). It is valid for about an hour.' })
  @IsString()
  @MaxLength(4096)
  credential: string;
}

/** Joining with Google: the email and the proof come from Google, the rest from the person. */
export class GoogleSignUpDto extends GoogleSignInDto {
  @ApiProperty({ example: 'Aline Uwase', description: 'Starts as their name on Google; they may change it' }) @IsString() @Length(2, 100) name: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ type: PlaceDto, description: 'Where the person lives: alerts and the feed follow it' })
  @ValidateNested()
  @Type(() => PlaceDto)
  place: PlaceDto;
}

export class RefreshDto {
  @ApiProperty() @IsString() @MaxLength(500) refreshToken: string;
}

/** The page's language, for the email it leads to. */
class InLanguageDto {
  @ApiPropertyOptional({ enum: LANGUAGES, description: 'The language of the page: the email is written in it. English when left out.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(LANGUAGES)
  language?: Language;
}

export class ForgotPasswordDto extends InLanguageDto {
  @ApiPropertyOptional({ description: 'The email, or leave it out and give the phone' }) @ValidateIf((o: ForgotPasswordDto) => !given(o.phone)) @IsEmail() @MaxLength(200) email?: string;
  @ApiPropertyOptional({ example: '0788 123 456', description: 'A Rwandan mobile number: the link goes by SMS' })
  @ValidateIf((o: ForgotPasswordDto) => !given(o.email))
  @IsString()
  @Length(6, 30)
  phone?: string;
}

/** Asks for a code by SMS. */
export class PhoneCodeDto extends InLanguageDto {
  @ApiProperty({ example: '0788 123 456', description: 'A Rwandan mobile number' }) @IsString() @Length(6, 30) phone: string;
}

export class PhoneCodeSentDto {
  @ApiProperty({ example: '+250 ••• ••• 456', description: 'Where the code went, masked' }) sentTo: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt: string;
  @ApiProperty({ description: 'Codes this number can still be sent this hour' }) codesLeft: number;
}

/**
 * Signs in with a code sent by SMS. With a name and a place, a resident account is made for the number
 * if none uses it yet: that is how someone who reported without an account gets one.
 */
export class PhoneSessionDto {
  @ApiProperty({ example: '0788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ example: '123456' }) @IsString() @Matches(/^\d{6}$/, { message: 'The code has 6 digits' }) code: string;
  @ApiPropertyOptional({ example: 'Aline Uwase', description: 'For a new account' }) @ValidateIf((o: PhoneSessionDto) => given(o.name)) @IsString() @Length(2, 100) name?: string;
  @ApiPropertyOptional({ type: PlaceDto, description: 'For a new account: where the person lives' })
  @ValidateIf((o: PhoneSessionDto) => given(o.place))
  @ValidateNested()
  @Type(() => PlaceDto)
  place?: PlaceDto;
}

/** What this server can do, so the pages offer only what works. */
export class AuthOptionsDto {
  @ApiProperty({ description: 'Codes by SMS can be sent: phone sign-in with a code, and reporting before having an account' }) phoneCodes: boolean;
}

export class ResetTokenDto {
  @ApiProperty({ description: 'The token from the link in the reset email' }) @IsString() @MaxLength(200) token: string;
}

export class ResetTokenStatusDto {
  @ApiProperty({ description: 'Whether the link can still be used: not expired, not used, not replaced by a newer one' }) valid: boolean;
}

export class ResetPasswordDto extends InLanguageDto {
  @ApiProperty() @IsString() @MaxLength(200) token: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8) @MaxLength(200) password: string;
}

export class TokensDto {
  @ApiProperty({ description: 'Send as `Authorization: Bearer <token>`' }) accessToken: string;
  @ApiProperty({ description: 'Seconds until the access token expires' }) expiresIn: number;
  @ApiProperty({ description: 'Single use: exchange it at POST /auth/refresh for a new pair' }) refreshToken: string;
  @ApiProperty({ example: 'Bearer' }) tokenType: 'Bearer';
}

export class SessionDto extends TokensDto {
  @ApiProperty({ type: UserDto }) user: UserDto;
}

export class PhoneSessionResultDto extends SessionDto {
  @ApiProperty({ description: 'A new account was made for the number' }) created: boolean;
}

/** The same answer whether or not an account uses the address. The link only ever goes to the address. */
export class ForgotPasswordResultDto {
  @ApiProperty() message: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Links this address can still be sent this hour; null when there is no limit' })
  linksLeft: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the next link can be asked for, once none are left' })
  availableAt: string | null;
}
