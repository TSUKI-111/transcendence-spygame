import type { ClientGameResult, GamePlayerView } from "../../types/game";

type Props = {
  result: ClientGameResult;
  players: GamePlayerView[];
  myRole: "SPY" | "DETECTIVE" | null;
  onLeave: () => void;
};

export default function ResultScreen({ result, players, myRole, onLeave }: Props) {
  const rev = result.revelation;
  const spy = rev ? players.find((p) => p.id === rev.spyUserId) : undefined;
  const mySide = myRole === "SPY" ? "SPY" : "DETECTIVES";

  return (
    <div className="flex flex-col items-center gap-6 p-10 text-white">
      {result.status === "FINISHED" ? (
        <>
          <h1 className="text-4xl font-bold">
            {result.winner === "SPY" ? "The Spy wins!" : "The Detectives win!"}
          </h1>
          <p className="text-xl">{result.winner === mySide ? "You won" : "You lost"}</p>
        </>
      ) : (
        <>
          <h1 className="text-4xl font-bold">Game ended</h1>
          <p className="text-slate-300">
            {result.reason === "SPY_DEPARTED"
              ? "The Spy left the game."
              : "Not enough players were left to continue."}
          </p>
        </>
      )}

      {rev && (
        <div className="flex flex-col gap-2 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6 text-center">
          <p>
            The Spy was <span className="font-bold text-red-400">{spy?.displayName ?? "?"}</span>
          </p>
          <p>
            The word was <span className="font-bold text-lime-300">{rev.secretWord}</span>
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={onLeave}
        className="h-12 rounded-xl bg-violet-500 px-8 font-semibold"
      >
        Back to rooms
      </button>
    </div>
  );
}