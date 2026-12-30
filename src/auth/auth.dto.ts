import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { PlaceDto } from '../common/place.dto.js';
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

export class RefreshDto {
  @ApiProperty() @IsString() @MaxLength(500) refreshToken: string;
}

export class ForgotPasswordDto {
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
}

export class ResetPasswordDto {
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

export class ForgotPasswordResultDto {
  @ApiProperty() message: string;
  @ApiPropertyOptional({ description: 'Outside production only, while the platform sends no e-mail' }) resetToken?: string;
}
