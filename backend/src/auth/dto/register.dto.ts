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
  @Length(15, 128)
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
