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
  avatarId: number | null;
  avatarUrl: string | null;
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

export type GameActionResponse =
  | { ok: true }
  | { ok: false; error: { code: string; message: string } };

  export type PlayerGameState = {
  gameId: string;
  phase: ServerPhase | "ROLE_ASSIGNMENT" | "FINISHED" | "TERMINATED";
  roundNumber: number;
  phaseEndsAt: string | null;
  role: "SPY" | "DETECTIVE";
  secretWord?: string;
  hasSubmittedClue: boolean;
  hasSubmittedVote: boolean;
  finalResult: ClientGameResult | null;
  clues: { gameId: string; roundNumber: number; userId: number; clue: string }[];
  players: {
    userId: number;
    displayName: string;
    avatarId: number | null;
    avatarUrl: string | null;
    participationStatus: "ACTIVE" | "ELIMINATED" | "DEPARTED";
    connectionStatus: "CONNECTED" | "DISCONNECTED";
  }[];
};

export type GetStateResponse =
  | { ok: true; state: PlayerGameState }
  | { ok: false; error: { code: string; message: string } };

  export type ClientGameResult =
  | {
      gameId: string;
      status: "FINISHED";
      winner: "DETECTIVES" | "SPY";
      reason: null;
      endedAt: string;
      revelation: { spyUserId: number; secretWord: string };
    }
  | {
      gameId: string;
      status: "TERMINATED";
      winner: null;
      reason: "SPY_DEPARTED" | "INSUFFICIENT_PLAYERS" | "INTERNAL_ERROR";
      endedAt: string;
      revelation: null;
    };

export type Message = {
  id: number;
  roomId: string;
  userId: number;
  username: string;
  displayName: string;
  content: string;
  channel: "LOBBY" | "DISCUSSION";
  createdAt :string;

}

export type ChatHistory = {
  roomId: string;
  messages: Message[];
}

