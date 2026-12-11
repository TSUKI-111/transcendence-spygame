import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class UpdateProfileDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.normalize('NFC').trim() : value,
  )
  @IsString()
  @Length(3, 20, {
    message: 'displayName must be between 3 and 20 characters long',
  })
  displayName!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value === 'string' && /^[1-8]$/.test(value)) {
      return Number(value);
    }
    return value;
  })
  @IsInt()
  @Min(1)
  @Max(8)
  avatarId?: number;
}
