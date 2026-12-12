import { Transform } from 'class-transformer';
import {
  IsInt,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateProfileDto {
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.normalize('NFC').trim()
      : value,
  )
  @IsString()
  @Length(3, 20, {
    message: 'displayName must be between 3 and 20 characters long',
  })
  displayName?: string;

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
