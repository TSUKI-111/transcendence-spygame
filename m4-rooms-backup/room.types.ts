type RoomStatus = "WAITING" | "IN_GAME";

type RoomPlayer = {
  id: number;
  name: string;
};

export type Room = {
  name: string;
  host: RoomPlayer;
  players: RoomPlayer[];
  maxPlayers: number;
  status: RoomStatus;
  is_private: boolean;
};
