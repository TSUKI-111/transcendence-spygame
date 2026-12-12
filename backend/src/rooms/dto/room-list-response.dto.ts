import { RoomHostResponseDto } from './room-host-response.dto.js';

export class RoomListResponseDto {
  id: string;

  name: string;

  host: RoomHostResponseDto;

  playersCount: number;

  maxPlayers: number;

  status: string;

  isPrivate: boolean;

  createdAt: Date;
}
