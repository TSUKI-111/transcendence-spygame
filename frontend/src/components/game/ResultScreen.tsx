import type { ClientGameResult, GamePlayerView } from "../../types/game";
import end_img from "../../assets/match-ended.png";
import spywin_img from "../../assets/spywin.png";
import detective_vic from "../../assets/detectives-victory.png";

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

  const bg =
    result.status === "TERMINATED"
      ? end_img
      : result.winner === "SPY"
        ? spywin_img
        : detective_vic;

  return (
    <div
      className="mx-auto flex min-h-[70vh] w-full max-w-5xl flex-col items-center justify-center gap-5 bg-cover bg-center bg-no-repeat p-4 text-center text-white sm:gap-6 sm:p-8 xl:min-h-[80vh]"
      style={{ backgroundImage: `url(${bg})` }}
    >
      {result.status === "FINISHED" ? (
        <>
          <h1 className="text-3xl font-bold sm:text-4xl">
            {result.winner === "SPY" ? "The Spy wins!" : "The Detectives win!"}
          </h1>
          <p className="text-lg sm:text-xl">
            {result.winner === mySide ? "You won" : "You lost"}
          </p>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-bold sm:text-4xl">Game ended</h1>
          <p className="text-slate-300">
            {result.reason === "SPY_DEPARTED"
              ? "The Spy left the game."
              : "Not enough players were left to continue."}
          </p>
        </>
      )}

      {rev && (
        <div className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 text-center sm:p-6">
          <p>
            The Spy was{" "}
            <span className="font-bold text-red-400">
              {spy?.displayName ?? "?"}
            </span>
          </p>
          <p>
            The word was{" "}
            <span className="font-bold text-lime-300">{rev.secretWord}</span>
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={onLeave}
        className="h-12 w-full max-w-xs rounded-xl bg-violet-500 px-8 font-semibold sm:w-auto"
      >
        Back to rooms
      </button>
    </div>
  );
}
