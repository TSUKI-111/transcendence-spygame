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
import { saveCurrentRoom, clearCurrentRoom } from "../currentRoom";
import { Footer } from "../components/Footer";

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
    loadError,
    submitClue,
    submitVote,
  } = useGame(roomId, gameId, null);

  const [room, setRoom] = useState<Room | null>(null);

  const { secondsLeft, totalSeconds: phaseTotal } = useCountdown(phaseEvent);

  const [roleSeen, setRoleSeen] = useState(
    localStorage.getItem(`roleSeen:${gameId}`) === "true",
  );

  useEffect(() => {
    const id = setTimeout(() => {
      setRoleSeen(true);
      localStorage.setItem(`roleSeen:${gameId}`, "true");
    }, 4000);
    return () => clearTimeout(id);
  }, [gameId]);

  useEffect(() => {
    if (!user || !roomId || !gameId) return;
    saveCurrentRoom(user.id, roomId, `/rooms/${roomId}/game/${gameId}`);
  }, [user, roomId, gameId]);

  async function leaveAfterGame() {
    try {
      const res = await fetch(`/api/rooms/${roomId}/leave`, { method: "POST" });
      if (res.ok && user) clearCurrentRoom(user.id);
    } catch {
      socket.disconnect();
      socket.connect();
      navigate("/play");
      return;
    }
    socket.disconnect();
    socket.connect();
    navigate("/play");
  }

  useEffect(() => {
    if (!roomId) return;
    fetch(`/api/rooms/${roomId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Room | null) => {
        if (data) setRoom(data);
      })
      .catch(() => {});
  }, [roomId]);

  if (!roomId || !gameId) return <p>Invalid game link</p>;
  if (loadError && !myState && !finalResult)
    return (
      <div className="min-h-screen bg-slate-950 p-6 text-white">
        <p>{loadError}</p>
        <button
          onClick={leaveAfterGame}
          className="mt-4 rounded-lg bg-violet-500 px-4 py-2"
        >
          Leave game
        </button>
      </div>
    );
  if (roleSeen && !phaseEvent && !finalResult)
    return <p className="min-h-screen bg-slate-950 p-6 text-white">Loading...</p>;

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

  const eliminatedName =
    players.find((p) => p.id === lastRound?.eliminatedUserId)?.displayName ??
    "?";

  if (!user) return <div> loading failed .... </div>;
  return (
    <div className="flex min-h-screen flex-col bg-slate-950">
      <main className="flex flex-1 flex-col p-4 text-white sm:p-6">
        <div
          id="game header"
          className="flex flex-wrap items-center justify-between gap-4 border-b border-violet-500/20 pb-4"
        >
          <h1 className="order-1 min-w-0 truncate text-lg font-semibold text-white sm:text-2xl">
            <span className="text-violet-300">{room?.host.displayName}</span>'s
            lobby
          </h1>

          <div className="order-3 flex w-full flex-wrap items-center justify-center gap-2 sm:gap-3 xl:order-2 xl:w-auto xl:justify-start">
            {steps.map((step, i) => {
              const isActive = i === currentStep;
              const isDone = i < currentStep;
              return (
                <div key={step} className="flex items-center gap-2 sm:gap-3">
                  <div className="inline-flex items-center gap-1.5">
                    <span
                      className={
                        "rounded-full " +
                        (isActive
                          ? "h-3.5 w-3.5 bg-violet-500 ring-4 ring-violet-500/30"
                          : isDone
                            ? "h-2.5 w-2.5 bg-violet-500/60"
                            : "h-2.5 w-2.5 bg-slate-700")
                      }
                    />
                    <span
                      className={
                        "text-xs sm:text-sm " +
                        (isActive
                          ? "font-semibold text-white"
                          : isDone
                            ? "hidden text-violet-300 sm:inline"
                            : "hidden text-slate-400 sm:inline")
                      }
                    >
                      {step}
                    </span>
                  </div>
                  {i < steps.length - 1 && (
                    <span className="h-px w-5 bg-violet-500/30 sm:w-8" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="order-2 flex shrink-0 items-center gap-2 xl:order-3">
            <img
              src={avatarSrc(user.avatarId, user.avatarUrl)}
              className="h-9 w-9 rounded-full border border-lime-300/60 object-cover"
            />
            <span className="text-base font-semibold text-violet-300">
              {user.displayName}
            </span>
          </div>
        </div>
        {/* <div className="flex gap-2"></div> */}
        {myState &&
          shownPhase !== "ROLE" && (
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
        {lastRound && (
          <div className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-full border border-violet-500/50 bg-slate-950 px-4 py-1.5 font-mono text-sm">
            {lastRound.outcome === "ELIMINATED" ? (
              <>
                <span className="font-bold">{eliminatedName}</span>
                <span className="text-slate-300">was eliminated</span>
                <span className="rounded-full bg-violet-700 px-2 py-0.5 text-xs uppercase text-violet-200">
                  {lastRound.eliminatedRole}
                </span>
              </>
            ) : (
              <span className="text-slate-300">
                {lastRound.outcome === "TIE"
                  ? "Tie: nobody eliminated"
                  : "No votes: nobody eliminated"}
              </span>
            )}
          </div>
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
            roundNumber={phaseEvent?.roundNumber ?? 1}
            secretWord={myState?.secretWord ?? null}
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
            roundNumber={phaseEvent?.roundNumber ?? 1}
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
            alreadyVoted={
              myState?.hasSubmittedVote &&
              myState.phase === "VOTING" &&
              myState.roundNumber === phaseEvent?.roundNumber
            }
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
            onClick={() => {
              if (window.confirm("Leave the game?")) leaveAfterGame();
            }}
            className="mt-8 self-start cursor-pointer rounded-lg border hover:text-black hover:bg-lime-300 border-red-500/50 px-3 py-2 text-sm text-red-400 sm:mt-12"
          >
            Leave game
          </button>
        )}
      </main>
      <Footer />
    </div>
  );
}
