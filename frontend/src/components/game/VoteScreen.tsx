import { useState } from "react";
import ava from "../../assets/icons/timer.png";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";

type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  meId: number;
  secondsLeft: number;
  totalSeconds: number;
  onSubmitVote: (targetUserId: number, onRejected: () => void) => void;
  roomId: string;
  alreadyVoted?: boolean;
};

export default function VoteScreen({
  players,
  clues,
  meId,
  secondsLeft,
  totalSeconds,
  onSubmitVote,
  alreadyVoted,
}: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);

  const me = players.find((p) => p.id === meId);
  const canVote = !!me && !me.out && !submitted && !alreadyVoted;

  function handleSelect(player: GamePlayerView) {
    if (!canVote || player.out) return;
    setSelectedId(player.id);
  }

  function handleSubmit() {
    if (!canVote || selectedId === null) return;
    setVoteError(null);
    onSubmitVote(selectedId, () => {
      setSubmitted(false);
      setVoteError("Your vote was not accepted. Try again.");
    });
    setSubmitted(true);
  }

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const display = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const percent = (secondsLeft / totalSeconds) * 100;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4 text-white sm:p-6">
      <div
        id="timer"
        className="flex w-full max-w-2xl flex-col gap-2 rounded-2xl border border-violet-500/40 bg-linear-to-b from-indigo-950 to-slate-900 px-6 py-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-violet-300">
            <img src={ava} className="h-5 w-5" />
            <p className="font-semibold">Vote · {totalSeconds}s</p>
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-lime-300">
            {display}
          </p>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
          <div
            className="h-1.5 rounded-full bg-lime-300 transition-all duration-1000"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="text-center">
        <h1 className="text-3xl font-bold sm:text-4xl">Who do you suspect?</h1>
        <p className="mt-1 text-sm text-slate-300">
          {me?.out
            ? "You are out — watching only"
            : "Choose who you think is the spy"}
        </p>
      </div>

      <div
        id="player-cards"
        className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6"
      >
        {players.map((player) => {
          const isSelected = player.id === selectedId;
          const clue = clues.find((c) => c.userId === player.id)?.clue;
          return (
            <button
              type="button"
              key={player.id}
              onClick={() => handleSelect(player)}
              disabled={!canVote || !!player.out}
              className={`flex flex-col gap-4 rounded-2xl border bg-linear-to-b from-indigo-950 to-slate-900 p-4 text-left transition disabled:cursor-not-allowed ${
                isSelected
                  ? "border-lime-300 ring-2 ring-lime-300/50"
                  : "border-violet-500/40 hover:border-violet-400"
              } ${player.out ? "opacity-40" : ""}`}
            >
              <div className="flex items-center justify-center gap-2">
                <p className="truncate text-sm font-semibold">
                  {player.displayName}
                  {player.id === meId && " (you)"}
                </p>
                {isSelected && (
                  <span className="shrink-0 rounded-full bg-lime-300 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-900">
                    Picked
                  </span>
                )}
              </div>

              <img
                src={avatarSrc(player.avatarId, player.avatarUrl)}
                className={`mx-auto h-20 w-20 rounded-full bg-slate-950 object-cover ring-2 ${
                  isSelected ? "ring-lime-300" : "ring-violet-500/60"
                }`}
              />

              <div className="rounded-lg border border-violet-500/30 bg-slate-950 px-3 py-2 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Clue
                </p>
                <p
                  className={`truncate font-bold ${isSelected ? "text-lime-300" : "text-violet-300"}`}
                >
                  {clue ? `"${clue}"` : "—"}
                </p>
              </div>

              {player.offline && (
                <span className="text-center text-xs text-red-400">
                  offline
                </span>
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!canVote || selectedId === null}
        className="flex h-12 items-center justify-center gap-2 rounded-lg bg-lime-300 px-10 font-extrabold text-slate-900 hover:opacity-90 disabled:opacity-40"
      >
        {submitted || alreadyVoted ? "Vote Locked" : "Lock In Vote"}
      </button>
      {voteError && <p className="text-sm text-red-400">{voteError}</p>}
    </div>
  );
}
