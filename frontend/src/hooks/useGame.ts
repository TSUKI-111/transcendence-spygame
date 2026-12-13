import { useState, useEffect } from "react";
import { socket } from "../socket";
import type {
  GamePhaseEvent,
  RoundResolvedEvent,
  PlayerUpdatedEvent,
  RoomPlayer,
  ClueEvent,
  GameActionResponse,
  PlayerGameState,
  GetStateResponse,
  ClientGameResult,
} from "../types/game";

export function useGame(
  roomId: string | undefined,
  gameId: string | undefined,
  initialPhaseEvent: GamePhaseEvent | null,
) {
  const [clues, setClues] = useState<ClueEvent[]>([]);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [phaseEvent, setPhaseEvent] = useState<GamePhaseEvent | null>(
    initialPhaseEvent,
  );
  const [outStatus, setOutStatus] = useState<
    Record<number, "ELIMINATED" | "DEPARTED">
  >({});
  const [offline, setOffline] = useState<Record<number, boolean>>({});
  const [lastRound, setLastRound] = useState<RoundResolvedEvent | null>(null);
  const [clueError, setClueError] = useState<string | null>(null);
  const [myState, setMyState] = useState<PlayerGameState | null>(null);
  const [finalResult, setFinalResult] = useState<ClientGameResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  function submitClue(text: string) {
    setClueError(null);
    socket.emit(
      "game.submit_clue",
      { gameId, clue: text },
      (res: GameActionResponse) => {
        if (!res.ok) setClueError(res.error.message);
      },
    );
  }

  function submitVote(targetUserId: number, onRejected: () => void) {
    socket.emit(
      "game.submit_vote",
      { gameId, targetUserId },
      (res: GameActionResponse) => {
        if (!res.ok) onRejected();
      },
    );
  }

  useEffect(() => {
    if (!roomId) return;
    fetch(`/api/rooms/${roomId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setPlayers(data.players);
      });
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;

    function loadState() {
      socket.emit("game.get_state", { gameId }, (res: GetStateResponse) => {
        if (!res.ok) {
          setLoadError(res.error.message);
          return;
        }
        setLoadError(null);
        const s = res.state;
        setMyState(s);
        setFinalResult(s.finalResult);
        setClues(s.clues.map((c) => ({ ...c, roomId: roomId! })));
        for (const p of s.players) {
          setOffline((prev) => ({
            ...prev,
            [p.userId]: p.connectionStatus === "DISCONNECTED",
          }));
          const status = p.participationStatus;
          if (status !== "ACTIVE") {
            setOutStatus((prev) => ({ ...prev, [p.userId]: status }));
          }
        }
        if (
          roomId &&
          gameId &&
          s.phaseEndsAt &&
          (s.phase === "CLUE_SUBMISSION" ||
            s.phase === "DISCUSSION" ||
            s.phase === "VOTING")
        ) {
          const next = {
            roomId,
            gameId,
            phase: s.phase,
            roundNumber: s.roundNumber,
            phaseEndsAt: s.phaseEndsAt,
          };
          setPhaseEvent((prev) =>
            prev && prev.phaseEndsAt > next.phaseEndsAt ? prev : next,
          );
        }
      });
    }

    function joinRoom() {
      socket.emit("room.join", { roomId });
      loadState();
    }

    function onGameEnded() {
      loadState();
    }

    function onPhaseChanged(payload: GamePhaseEvent) {
      setPhaseEvent(payload);
    }

    function onClueSubmitted(payload: ClueEvent) {
      setClues((prev) => {
        if (
          prev.some(
            (c) =>
              c.userId === payload.userId &&
              c.roundNumber === payload.roundNumber,
          )
        )
          return prev;
        return [...prev, payload];
      });
    }

    function onPlayerUpdated(payload: PlayerUpdatedEvent) {
      const status = payload.participationStatus;
      if (status) {
        setOutStatus((prev) => ({ ...prev, [payload.userId]: status }));
      }
      if (payload.connectionStatus) {
        setOffline((prev) => ({
          ...prev,
          [payload.userId]: payload.connectionStatus === "DISCONNECTED",
        }));
      }
    }

    function onRoundResolved(payload: RoundResolvedEvent) {
      setLastRound(payload);
    }

    socket.on("connect", joinRoom);
    socket.on("game.phase_changed", onPhaseChanged);
    socket.on("game.clue_submitted", onClueSubmitted);
    socket.on("game.player_updated", onPlayerUpdated);
    socket.on("game.round_resolved", onRoundResolved);
    socket.on("game.ended", onGameEnded);

    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
      socket.off("game.phase_changed", onPhaseChanged);
      socket.off("game.clue_submitted", onClueSubmitted);
      socket.off("game.player_updated", onPlayerUpdated);
      socket.off("game.round_resolved", onRoundResolved);
      socket.off("game.ended", onGameEnded);
    };
  }, [roomId, gameId]);

  return {
    clues,
    players,
    phaseEvent,
    outStatus,
    offline,
    lastRound,
    clueError,
    myState,
    finalResult,
    loadError,
    submitClue,
    submitVote,
  };
} 