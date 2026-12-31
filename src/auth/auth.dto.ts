import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { PlaceDto } from '../common/place.dto.js';
import { LANGUAGES, type Language } from '../translation/mymemory.client.js';
import { UserDto } from '../users/users.dto.js';

export class SignUpDto {
  @ApiProperty({ example: 'Aline Uwase' }) @IsString() @Length(2, 100) name: string;
  @ApiProperty({ example: 'aline@example.rw' }) @IsEmail() @MaxLength(200) email: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8) @MaxLength(200) password: string;
  @ApiProperty({ type: PlaceDto, description: 'Where the person lives: alerts and the feed follow it' })
  @ValidateNested()
  @Type(() => PlaceDto)
  place: PlaceDto;
}

export class SignInDto {
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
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
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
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

/** The same answer whether or not an account uses the address. The link only ever goes to the address. */
export class ForgotPasswordResultDto {
  @ApiProperty() message: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Links this address can still be sent this hour; null when there is no limit' })
  linksLeft: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the next link can be asked for, once none are left' })
  availableAt: string | null;
}
