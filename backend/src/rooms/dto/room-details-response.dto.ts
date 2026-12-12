import { RoomListResponseDto } from './room-list-response.dto.js';
import { RoomPlayerResponseDto } from './room-player-response.dto.js';

export class RoomDetailsResponseDto extends RoomListResponseDto {
  players: RoomPlayerResponseDto[];

  gameId?: string;
}
