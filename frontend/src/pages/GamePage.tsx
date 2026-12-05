import { useParams, useLocation, useNavigate } from "react-router-dom";
import RoleScreen from "../components/game/RoleScreen";
import ClueScreen from "../components/game/ClueScreen";
import VoteScreen from "../components/game/VoteScreen";
import DiscussionScreen from "../components/game/DiscussionScreen";
import ResultScreen from "../components/game/ResultScreen";
import { useAuth } from "../context/AuthContext";
import { useCountdown } from "../hooks/useCountdown";
import { avatarSrc } from "../avatars";
import type {
  ServerPhase,
  GamePlayerView,
} from "../types/game";
import { useGame } from "../hooks/useGame";
import { useEffect, useState } from "react";

export type Phase = "ROLE" | ServerPhase | "RESULT";
const phases: Phase[] = [
  "ROLE",
  "CLUE_SUBMISSION",
  "DISCUSSION",
  "VOTING",
  "RESULT",
];
const steps = ["Role", "Clues", "Discussion", "Vote", "Result"];

export default function GamePage() {
  const { roomId, gameId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
const {
  clues,
  players,
  phaseEvent,
  outStatus,
  offline,
  lastRound,
  clueError,
  myState,
  finalResult,
  submitClue,
  submitVote,
} = useGame(roomId, gameId, location.state?.phaseEvent ?? null);

const { secondsLeft, totalSeconds: phaseTotal } = useCountdown(phaseEvent);

const [roleSeen, setRoleSeen] = useState(false);

useEffect(() => {
  const id = setTimeout(() => setRoleSeen(true), 10000);
  return () => clearTimeout(id);
}, []);

  async function leaveAfterGame() {
    try {
      await fetch(`/api/rooms/${roomId}/leave`, { method: "POST" });
    } catch {
      navigate("/play");
      return;
    }
    navigate("/play");
  }

  if (!roomId || !gameId) return <p>Invalid game link</p>;

  const phase: Phase = finalResult
  ? "RESULT"
  : !roleSeen || !phaseEvent
    ? "ROLE"
    : phaseEvent.phase;
  const currentStep = phases.indexOf(phase);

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

        if(!user) return (<div> loading failed .... </div>)
  return (
    <main className="p-6">
      <div className="flex justify-between" id="game header">
        <div className="flex items-center gap-6">
          <h1> {user?.displayName}'s lobby </h1>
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
          <img src={avatarSrc(user?.avatarId)} className="h-8 w-8 rounded-full object-cover" />
          <span>{user?.displayName}</span>
        </div>
      </div>

      {lastRoundText && (
        <p className="mt-4 text-sm text-slate-300">{lastRoundText}</p>
      )}

      {phase === "ROLE" && (<RoleScreen
        players={gamePlayers}
        meId={user?.id ?? null}
        role={myState?.role ?? null}
        secretWord={myState?.secretWord ?? null}

      />)}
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
          roomId={roomId}
          meId={user.id}
        />
      )}
      {phase === "VOTING" && (
        <VoteScreen
          players={gamePlayers}
          clues={roundClues}
          meId={user.id}
          secondsLeft={secondsLeft}
          totalSeconds={phaseTotal}
          onSubmitVote={submitVote}
          roomId={roomId}
        />
      )}
      {phase === "RESULT" && finalResult && (
        <ResultScreen
          result={finalResult}
          players={gamePlayers}
          myRole={myState?.role ?? null}
          onLeave={leaveAfterGame}
        />
      )}
      {phase !== "RESULT" && (
        <button
          type="button"
          onClick={leaveAfterGame}
          className="rounded-lg border border-red-500/50 px-3 text-sm text-red-400"
        >
          Leave game
        </button>
      )}
    </main>
  );
}
