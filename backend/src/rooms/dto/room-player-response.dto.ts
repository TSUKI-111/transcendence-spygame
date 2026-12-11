import { ApiProperty } from '@nestjs/swagger';

export class RoomPlayerResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Yassine' })
  displayName: string;

  @ApiProperty({
    example: 3,
    type: Number,
    nullable: true,
  })
  avatarId: number | null;

  @ApiProperty({
    example: '/uploads/avatars/example.webp',
    type: String,
    nullable: true,
  })
  avatarUrl: string | null;
}
