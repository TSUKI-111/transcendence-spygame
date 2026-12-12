import { CreatedRoomDataDto } from './created-room-data.dto.js';

export class CreatedRoomResponseDto {
  room: CreatedRoomDataDto;

  inviteCode?: string;
}
