import type { ClientGameResult, GamePlayerView } from "../../types/game";

type Props = {
  result: ClientGameResult;
  players: GamePlayerView[];
  myRole: "SPY" | "DETECTIVE" | null;
  onLeave: () => void;
};

export default function ResultScreen({
  result,
  players,
  myRole,
  onLeave,
}: Props) {
  const rev = result.revelation;
  const spy = rev ? players.find((p) => p.id === rev.spyUserId) : undefined;
  const mySide = myRole === "SPY" ? "SPY" : "DETECTIVES";

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-5xl flex-col items-center justify-center gap-5 p-4 text-center text-white sm:p-8">
      {myRole && result.status === "FINISHED" && (
        <p className="rounded-full border border-red-500/50 bg-slate-950 px-2.5 py-0.5 font-mono text-xs uppercase text-red-300">
          You are {myRole === "SPY" ? "the Spy" : "a Detective"}
        </p>
      )}

      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 sm:p-6">
        {result.status === "FINISHED" ? (
          <>
            <p className="rounded-full border border-red-500/50 bg-red-900 px-2.5 py-0.5 font-mono text-xs uppercase text-red-200">
              {result.winner === "SPY" ? "Spy escaped" : "Cover blown"}
            </p>
            <h1 className="text-3xl font-bold sm:text-4xl">
              {result.winner === "SPY" ? "The Spy wins!" : "The Detectives win!"}
            </h1>
            <p
              className={`font-bold ${result.winner === mySide ? "text-lime-300" : "text-red-300"}`}
            >
              {result.winner === mySide ? "You won" : "You lost"}
            </p>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-bold sm:text-4xl">Game ended</h1>
            <p className="text-slate-300">
              {result.reason === "SPY_DEPARTED"
                ? "The Spy left the game."
                : result.reason === "INTERNAL_ERROR"
                  ? "The game was terminated due to a technical error."
                  : "Not enough players were left to continue."}
            </p>
          </>
        )}

        {rev && (
          <div className="grid w-full grid-cols-2 gap-3 rounded-2xl border border-violet-500/40 bg-slate-950 p-3">
            <div className="min-w-0 rounded-lg bg-slate-900 p-2">
              <p className="font-mono text-[10px] uppercase text-slate-400">
                The Spy was
              </p>
              <p className="truncate font-bold text-red-300">
                {spy?.displayName ?? "?"}
              </p>
            </div>
            <div className="min-w-0 rounded-lg bg-slate-900 p-2">
              <p className="font-mono text-[10px] uppercase text-slate-400">
                Secret word
              </p>
              <p className="truncate font-bold text-lime-300">
                {rev.secretWord}
              </p>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onLeave}
          className="h-12 rounded-md bg-lime-300 px-6 font-extrabold text-slate-800 hover:opacity-90"
        >
          Back to rooms
        </button>
      </div>
    </div>
  );
}
