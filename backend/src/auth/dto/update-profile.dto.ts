import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class UpdateProfileDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.normalize('NFC').trim()
      : value,
  )
  @IsString()
  @Length(3, 20, {
    message: 'displayName must be between 3 and 20 characters long',
  })
  displayName!: string;
}
