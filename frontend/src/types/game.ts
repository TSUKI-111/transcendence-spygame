export type ServerPhase = "CLUE_SUBMISSION" | "DISCUSSION" | "VOTING";

export type GamePhaseEvent = {
  roomId: string;
  gameId: string;
  phase: ServerPhase;
  roundNumber: number;
  phaseEndsAt: string;
};

export type ClueEvent = {
  roomId: string;
  gameId: string;
  roundNumber: number;
  userId: number;
  clue: string;
};

export type RoomPlayer = {
  id: number;
  displayName: string;
};

export type GamePlayerView = RoomPlayer & {
  out: "ELIMINATED" | "DEPARTED" | null;
  offline: boolean;
};

export type Room = {
  id: string;
  name: string;
  host: RoomPlayer;
  playersCount: number;
  maxPlayers: number;
  status: string;
  isPrivate: boolean;
  players: RoomPlayer[];
};

export type PlayerUpdatedEvent = {
  roomId: string;
  gameId: string;
  userId: number;
  participationStatus?: "ELIMINATED" | "DEPARTED";
  connectionStatus?: "CONNECTED" | "DISCONNECTED";
};

export type RoundResolvedEvent = {
  roomId: string;
  gameId: string;
  roundNumber: number;
  outcome: "ELIMINATED" | "TIE" | "NO_VOTES";
  eliminatedUserId: number | null;
  eliminatedRole: "SPY" | "DETECTIVE" | null;
};