import { Transform } from 'class-transformer';
import {
  IsInt,
  IsString,
  MinLength,
  MaxLength,
  Max,
  Min,
  IsBoolean,
  IsOptional,
  Matches,
} from 'class-validator';

export class CreateRoomDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/\S/, {
    message: 'name must contain at least one non-whitespace character',
  })
  @MaxLength(30)
  @MinLength(3)
  name: string;

  @IsOptional()
  @IsInt()
  @Max(8)
  @Min(3)
  maxPlayers: number = 8;

  @IsOptional()
  @IsBoolean()
  is_private: boolean = false;
}
