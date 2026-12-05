import { useState } from "react";
import ava from "../../assets/vite.svg";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";


type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  meId: number | null;
  secondsLeft: number;
  totalSeconds: number;
  onSubmitVote: (targetUserId: number) => void;
};

export default function VoteScreen({ players, clues, meId, secondsLeft, totalSeconds, onSubmitVote }: Props) {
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
    <div className="flex flex-col gap-6 p-6 text-white xl:flex-row">
      <div className="flex flex-1 flex-col gap-6">
        <div
          id="timer"
          className="flex flex-col items-center gap-3 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6"
        >
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <img src={ava} className="h-6 w-6" />
            <p>Vote - {totalSeconds} s</p>
          </div>
          <p className="text-center font-mono text-5xl font-bold">{display}</p>
          <div className="h-2 w-full max-w-md rounded-full bg-slate-700">
            <div className="h-2 rounded-full bg-violet-500" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <div className="text-center">
          <h1 className="text-3xl font-bold">Who do you suspect ?</h1>
          <p className="text-sm text-slate-300">
            {me?.out ? "you are out — watching only" : "choose who you think is the spy"}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-4" id="player-cards">
          {players.map((player) => (
            <button
              type="button"
              key={player.id}
              onClick={() => handleSelect(player)}
              disabled={!canVote || !!player.out}
              className={`flex w-28 flex-col items-center gap-3 rounded-xl p-3 disabled:cursor-not-allowed ${
                player.id === selectedId ? "bg-violet-500/20 ring-2 ring-violet-500" : "bg-slate-900/60"
              } ${player.out ? "opacity-40" : ""}`}
            >
              <p className="text-sm">
                {player.displayName}
                {player.id === meId && " (you)"}
              </p>
              <img
                src={avatarSrc(player.avatarId)}
                className={`h-16 w-16 rounded-full bg-slate-400 object-cover ring-2 ${
                  player.id === selectedId ? "ring-violet-500" : "ring-slate-600"
                }`}
              />
              <p className="w-full truncate rounded-md bg-slate-900 px-2 py-1 text-center text-sm">
                {clues.find((c) => c.userId === player.id)?.clue ?? "—"}
              </p>
              {player.offline && <span className="text-xs text-red-400">offline</span>}
            </button>
          ))}
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canVote || selectedId === null}
            className="h-12 rounded-xl bg-violet-500 px-8 font-semibold disabled:opacity-40"
          >
            {submitted ? "Vote sent" : "Submit choice"}
          </button>
        </div>
      </div>

      <div className="flex w-full flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 xl:w-1/3">
        <h1 className="font-bold">Room chat</h1>
        <p className="flex-1 text-sm text-slate-300">chat will go here</p>
        <form className="flex gap-2">
          <input
            placeholder="chat here"
            className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3"
          />
          <button className="h-11 rounded-lg bg-violet-500 px-4 font-semibold">send</button>
        </form>
      </div>
    </div>
  );
}