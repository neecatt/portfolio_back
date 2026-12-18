import {
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';

export class RegisterOptionsDto {
  /** Needed when not signed in: the server's ADMIN_SETUP_TOKEN. */
  @IsOptional()
  @IsString()
  @MaxLength(512)
  setupToken?: string;
}

export class RegisterVerifyDto extends RegisterOptionsDto {
  @IsUUID()
  challengeId: string;

  @IsObject()
  response: RegistrationResponseJSON;

  /** A label for the passkey, e.g. "MacBook". */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;
}

export class LoginVerifyDto {
  @IsUUID()
  challengeId: string;

  @IsObject()
  response: AuthenticationResponseJSON;
}
