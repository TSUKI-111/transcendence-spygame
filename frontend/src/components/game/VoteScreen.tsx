import { useState } from "react";
import ava from "../../assets/icons/timer.png";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";
import { ChatBox } from "../ChatBox";

type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  meId: number;
  secondsLeft: number;
  totalSeconds: number;
  onSubmitVote: (targetUserId: number) => void;
  roomId: string;
};

export default function VoteScreen({
  players,
  clues,
  meId,
  secondsLeft,
  totalSeconds,
  onSubmitVote,
  roomId,
}: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const me = players.find((p) => p.id === meId);
  const canVote = !!me && !me.out && !submitted;

  function handleSelect(player: GamePlayerView) {
    if (!canVote || player.out) return;
    setSelectedId(player.id);
  }

  function handleSubmit() {
    if (!canVote || selectedId === null) return;
    onSubmitVote(selectedId);
    setSubmitted(true);
  }

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const display = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const percent = (secondsLeft / totalSeconds) * 100;

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 text-white sm:gap-6 sm:p-6 xl:flex-row">
      <div className="flex flex-1 flex-col gap-6">
        <div
          id="timer"
          className="flex flex-col items-center gap-3 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 sm:p-6"
        >
          <div className="flex items-center gap-2 text-sm text-violet-500">
            <img src={ava} className="h-6 w-6" />
            <p className="text-xl font-semibold ">Vote - {totalSeconds} s</p>
          </div>
          <p className="text-center font-mono text-4xl font-bold sm:text-5xl">
            {display}
          </p>
          <div className="h-2 w-full max-w-md rounded-full bg-slate-700">
            <div
              className="h-2 rounded-full bg-violet-500"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-bold sm:text-3xl">
            Who do you suspect?
          </h1>
          <p className="text-sm text-slate-300">
            {me?.out
              ? "you are out — watching only"
              : "choose who you think is the spy"}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-4" id="player-cards">
          {players.map((player) => (
            <button
              type="button"
              key={player.id}
              onClick={() => handleSelect(player)}
              disabled={!canVote || !!player.out}
              className={`flex h-48 w-36 flex-col items-center gap-3 rounded-xl border border-violet-500 p-3 hover:bg-violet-400/20 sm:h-55 sm:w-50 disabled:cursor-not-allowed ${
                player.id === selectedId
                  ? "bg-violet-500/20 ring-2 ring-violet-500"
                  : "bg-slate-800/30"
              } ${player.out ? "opacity-40" : ""}`}
            >
              <p className="text-sm">
                {player.displayName}
                {player.id === meId && " (you)"}
              </p>
              <img
                src={avatarSrc(player.avatarId)}
                className={`h-24 w-24 rounded-full bg-slate-400 object-cover ring-2 sm:h-30 sm:w-30 ${
                  player.id === selectedId
                    ? "ring-violet-500"
                    : "ring-slate-600"
                }`}
              />
              <p className="w-full truncate rounded-md bg-slate-900 px-2 py-1 text-center text-sm font-semibold text-purple-500">
                {clues.find((c) => c.userId === player.id)?.clue ?? "—"}
              </p>
              {player.offline && (
                <span className="text-xs text-red-400">offline</span>
              )}
            </button>
          ))}
        </div>

        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canVote || selectedId === null}
           className="h-12 w-full max-w-xs rounded-xl bg-violet-500 px-8 font-semibold hover:bg-red-500 disabled:opacity-40 sm:w-auto"
          >
            {submitted ? "Vote sent" : "Submit choice"}
          </button>
        </div>
      </div>

      <ChatBox roomId={roomId} meId={meId} />
    </div>
  );
}
