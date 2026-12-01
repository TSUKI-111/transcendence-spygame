import { Transform } from "class-transformer";
import { IsString, Length, Matches } from "class-validator";

export class AddFriendDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'username : lettres, chiffres et underscore uniquement',
  })
  username!: string;
}