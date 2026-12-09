import { useParams, useLocation, useNavigate } from "react-router-dom";
import RoleScreen from "../components/game/RoleScreen";
import ClueScreen from "../components/game/ClueScreen";
import VoteScreen from "../components/game/VoteScreen";
import DiscussionScreen from "../components/game/DiscussionScreen";
import ResultScreen from "../components/game/ResultScreen";
import { useAuth } from "../context/AuthContext";
import { useCountdown } from "../hooks/useCountdown";
import { avatarSrc } from "../avatars";
import type { ServerPhase, GamePlayerView, Room } from "../types/game";
import { useGame } from "../hooks/useGame";
import { useEffect, useState } from "react";
import { socket } from "../socket";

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

  const [room, setRoom] = useState<Room | null>(null);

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
      socket.disconnect(); socket.connect();
      navigate("/play");
      return;
    }
    socket.disconnect(); socket.connect();
    navigate("/play");
  }

  if (!roomId || !gameId) return <p>Invalid game link</p>;

  useEffect(() => {
    if (!roomId) return;
    fetch(`/api/rooms/${roomId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Room | null) => {
        if (data) setRoom(data);
      })
      .catch(() => {});
  }, [roomId]);

  const phase: Phase = finalResult
    ? "RESULT"
    : !roleSeen || !phaseEvent
      ? "ROLE"
      : phaseEvent.phase;

  const forcedPhase = import.meta.env.DEV
    ? (new URLSearchParams(location.search).get("phase") as Phase | null)
    : null;
  const shownPhase = forcedPhase ?? phase;
  const currentStep = phases.indexOf(shownPhase);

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

  if (!user) return <div> loading failed .... </div>;
  return (
    <main className="flex min-h-screen flex-col p-4 text-white sm:p-6">
      <div
        id="game header"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-6">
          <h1>
            {" "}
            <span className="font-bold text-xl text-violet-500">
              {" "}
              {room?.host.displayName}
            </span>{" "}
            's lobby{" "}
          </h1>
        </div>

        {/* progress bar 
        
        */}
        <div className="flex w-full max-w-xl flex-1 sm:mx-4">
          {steps.map((step, i) => (
            <div key={step} className="flex-1 last:flex-none">
              <div className="flex items-center">
                <div
                  className={`h-3 w-3 rounded-full sm:h-4 sm:w-4 ${i <= currentStep ? "bg-violet-500" : "bg-slate-600"}`}
                />
                {i < steps.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 ${i < currentStep ? "bg-violet-500" : "bg-slate-600"}`}
                  />
                )}
              </div>
              <p
                className={`mt-2 text-xs sm:text-sm  ${i === currentStep ? "text-violet-400" : "text-slate-500"}`}
              >
                {step}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <img
            src={avatarSrc(user?.avatarId)}
            className="h-8 w-8 rounded-full object-cover"
          />
          <span className="text-lg font-bold text-violet-500 sm:text-xl">
            {room?.host.displayName}
          </span>
        </div>
      </div>
      {/* <div className="flex gap-2"></div> */}
      {myState && shownPhase !== "ROLE" && (
        <div
          className={
            "mx-auto mt-4 flex w-fit items-center gap-2 rounded-2xl border-2 px-6 py-2 text-lg font-semibold " +
            (myState.role === "SPY"
              ? "border-violet-500/60 bg-linear-to-b from-indigo-950 to-slate-900 text-violet-400"
              : "border-lime-400/60 bg-linear-to-b from-lime-900/40 to-slate-900 text-lime-300")
          }
        >
          {myState.role === "SPY"
            ? "You are the Spy"
            : `Detective · word: ${myState.secretWord}`}
        </div>
      )}
      {shownPhase !== "ROLE" && (
        <p className="mt-2 text-center  text-slate-300">
          round {phaseEvent?.roundNumber ?? 1}
        </p>
      )}
      {lastRoundText && (
        <p className="mt-4 text-sm text-slate-300">{lastRoundText}</p>
      )}

      {shownPhase === "ROLE" && (
        <RoleScreen
          players={gamePlayers}
          meId={user?.id ?? null}
          role={myState?.role ?? null}
          secretWord={myState?.secretWord ?? null}
        />
      )}
      {shownPhase === "CLUE_SUBMISSION" && (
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
      {shownPhase === "DISCUSSION" && (
        <DiscussionScreen
          players={gamePlayers}
          clues={roundClues}
          secondsLeft={secondsLeft}
          totalSeconds={phaseTotal}
          roomId={roomId}
          meId={user.id}
        />
      )}
      {shownPhase === "VOTING" && (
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
      {shownPhase === "RESULT" && finalResult && (
        <ResultScreen
          result={finalResult}
          players={gamePlayers}
          myRole={myState?.role ?? null}
          onLeave={leaveAfterGame}
        />
      )}
      {shownPhase !== "RESULT" && (
        <button
          type="button"
          onClick={leaveAfterGame}
          className="mt-8 self-start rounded-lg border border-red-500/50 px-3 py-2 text-sm text-red-400 sm:mt-12"
        >
          Leave game
        </button>
      )}
    </main>
  );
}
