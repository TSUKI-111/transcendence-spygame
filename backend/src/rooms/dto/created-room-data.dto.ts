export class CreatedRoomDataDto {
  id: string;

  name: string;

  hostId: number;

  maxPlayers: number;

  status: string;

  isPrivate: boolean;

  createdAt: Date;
}
