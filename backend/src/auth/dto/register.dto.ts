import {
  IsEmail,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class RegisterDto {
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'username: letters, numbers, and underscores only',
  })
  username!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.normalize('NFC').trim() : value,
  )
  @IsString()
  @Length(3, 20, {
    message: 'displayName must be between 3 and 20 characters long',
  })
  displayName!: string;

  @IsString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(8, 128, {
    message : 'Password must contain between 8 and 128 characters',
  })
  @Matches(/[A-Z]/, {
    message : 'Password must contain at least one uppercase letter',
  })
  @Matches(/[0-9]/, {
    message : 'Password must contain at least one digit',
  })
  @Matches(/[^\p{L}\p{N}\s]/u, {
    message : 'Password must contain at least one special character',
  })
  password!: string;


  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^[1-8]$/.test(value)
      ? Number(value)
      : value,
  )
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(8)
  avatarId?: number;
}
