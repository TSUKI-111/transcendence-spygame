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
    message: 'displayName doit contenir entre 3 et 20 caractères',
  })
  displayName!: string;
}
