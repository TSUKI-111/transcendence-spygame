import { useState, useEffect } from "react";
import { useParams, useLocation } from "react-router-dom";
import RoleScreen from "../components/game/RoleScreen";
import ClueScreen from "../components/game/ClueScreen";
import VoteScreen from "../components/game/VoteScreen";
import DiscussionScreen from "../components/game/DiscussionScreen";
import ava from "../assets/vite.svg";
import { socket } from "../socket";
import { useAuth } from "../context/AuthContext";
import type {
  GamePhaseEvent,
  ServerPhase,
  RoundResolvedEvent,
  PlayerUpdatedEvent,
  RoomPlayer,
  ClueEvent,
  GamePlayerView,
  GameActionResponse,
  PlayerGameState,
  GetStateResponse,
} from "../types/game";

export type Phase = "ROLE" | ServerPhase | "RESULT";
const phases: Phase[] = [
  "ROLE",
  "CLUE_SUBMISSION",
  "DISCUSSION",
  "VOTING",
  "RESULT",
];

export default function GamePage() {
  const steps = ["Role", "Clues", "Discussion", "Vote", "Result"];
  const { roomId, gameId } = useParams();
  const location = useLocation();
  const { user } = useAuth();

  const [phaseEvent, setPhaseEvent] = useState<GamePhaseEvent | null>(
    location.state?.phaseEvent ?? null,
  );
  const [now, setNow] = useState(Date.now());
  const [clues, setClues] = useState<ClueEvent[]>([]);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [phaseTotal, setPhaseTotal] = useState(1);
  const [outStatus, setOutStatus] = useState<
    Record<number, "ELIMINATED" | "DEPARTED">
  >({});
  const [offline, setOffline] = useState<Record<number, boolean>>({});
  const [lastRound, setLastRound] = useState<RoundResolvedEvent | null>(null);
  const [clueError, setClueError] = useState<string | null>(null);
  const [myState, setMyState] = useState<PlayerGameState | null>(null);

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

  // total length of the current phase, captured when a new phase arrives
  useEffect(() => {
    if (!phaseEvent) return;
    const ms = new Date(phaseEvent.phaseEndsAt).getTime() - Date.now();
    setPhaseTotal(Math.max(1, Math.ceil(ms / 1000)));
  }, [phaseEvent]);

  // player list, fetched once
  useEffect(() => {
    if (!roomId) return;
    fetch(`/api/rooms/${roomId}`)
      .then((res) => res.json())
      .then((data) => setPlayers(data.players));
  }, [roomId]);

  // clock tick for the countdown
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // socket: join room + game listeners
  useEffect(() => {
    if (!roomId) return;

    function joinRoom() {
      socket.emit("room.join", { roomId });
      socket.emit("game.get_state", { gameId }, (res: GetStateResponse) => {
        if (!res.ok) return;
        const s = res.state;
        setMyState(s);
        if (
          roomId &&
          gameId &&
          s.phaseEndsAt &&
          (s.phase === "CLUE_SUBMISSION" ||
            s.phase === "DISCUSSION" ||
            s.phase === "VOTING")
        ) {
          setPhaseEvent({
            roomId,
            gameId,
            phase: s.phase,
            roundNumber: s.roundNumber,
            phaseEndsAt: s.phaseEndsAt,
          });
        }
      });
    }
    function onPhaseChanged(payload: GamePhaseEvent) {
      setPhaseEvent(payload);
    }
    function onClueSubmitted(payload: ClueEvent) {
      setClues((prev) => [...prev, payload]);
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
    socket.on("room.game_started", onPhaseChanged);
    socket.on("room.game_clue_submitted", onClueSubmitted);
    socket.on("room.game_player_updated", onPlayerUpdated);
    socket.on("room.game_round_resolved", onRoundResolved);

    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
      socket.off("room.game_started", onPhaseChanged);
      socket.off("room.game_clue_submitted", onClueSubmitted);
      socket.off("room.game_player_updated", onPlayerUpdated);
      socket.off("room.game_round_resolved", onRoundResolved);
    };
  }, [roomId, gameId]);

  function submitVote(targetUserId: number) {
    socket.emit("game.submit_vote", { gameId, targetUserId });
  }
  const phase: Phase = phaseEvent ? phaseEvent.phase : "ROLE";
  const currentStep = phases.indexOf(phase);

  const secondsLeft = phaseEvent
    ? Math.max(
        0,
        Math.ceil((new Date(phaseEvent.phaseEndsAt).getTime() - now) / 1000),
      )
    : 0;

  const roundClues = clues.filter(
    (c) => c.roundNumber === phaseEvent?.roundNumber,
  );

  const gamePlayers: GamePlayerView[] = players.map((p) => ({
    ...p,
    out: outStatus[p.id] ?? null,
    offline: offline[p.id] ?? false,
  }));

  const lastRoundText = !lastRound
    ? null
    : lastRound.outcome === "ELIMINATED"
      ? `${players.find((p) => p.id === lastRound.eliminatedUserId)?.displayName ?? "?"} was eliminated (${lastRound.eliminatedRole})`
      : lastRound.outcome === "TIE"
        ? "Tie: nobody eliminated"
        : "No votes: nobody eliminated";

  return (
    <main className="p-6">
      <div className="flex justify-between" id="game header">
        <div className="flex items-center gap-6">
          <h1>
            lobby <span className="font-mono"> F8X334H </span>
          </h1>
          {myState && (
            <span
              className={
                myState.role === "SPY" ? "text-red-400" : "text-lime-300"
              }
            >
              {myState.role === "SPY"
                ? "You are the Spy"
                : `Detective · word: ${myState.secretWord}`}
            </span>
          )}
          <p>round {phaseEvent?.roundNumber ?? 1}</p>
          <p>{secondsLeft}s</p>
        </div>
        <div className="flex flex-1 max-w-xl mx-4">
          {steps.map((step, i) => (
            <div key={step} className="flex-1 last:flex-none">
              <div className="flex items-center">
                <div
                  className={`h-4 w-4 rounded-full ${i <= currentStep ? "bg-violet-500" : "bg-slate-600"}`}
                />
                {i < steps.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 ${i < currentStep ? "bg-violet-500" : "bg-slate-600"}`}
                  />
                )}
              </div>
              <p
                className={`text-sm mt-2 ${i === currentStep ? "text-violet-400" : "text-slate-500"}`}
              >
                {step}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <img src={ava} className="h-8 w-8 rounded-full object-cover" />
          <span>{user?.displayName}</span>
        </div>
      </div>

      {lastRoundText && (
        <p className="mt-4 text-sm text-slate-300">{lastRoundText}</p>
      )}

      {phase === "ROLE" && <RoleScreen />}
      {phase === "CLUE_SUBMISSION" && (
        <ClueScreen
          players={gamePlayers}
          clues={roundClues}
          meId={user?.id ?? null}
          secondsLeft={secondsLeft}
          error={clueError}
          totalSeconds={phaseTotal}
          onSubmitClue={submitClue}
        />
      )}
      {phase === "DISCUSSION" && (
        <DiscussionScreen
          players={gamePlayers}
          clues={roundClues}
          secondsLeft={secondsLeft}
          totalSeconds={phaseTotal}
        />
      )}
      {phase === "VOTING" && (
        <VoteScreen
          players={gamePlayers}
          clues={roundClues}
          meId={user?.id ?? null}
          secondsLeft={secondsLeft}
          totalSeconds={phaseTotal}
          onSubmitVote={submitVote}
        />
      )}
      {/* {phase === "RESULT" && <p>Result screen</p>} */}
    </main>
  );
}
