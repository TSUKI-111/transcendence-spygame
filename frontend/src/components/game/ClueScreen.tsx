import { useState } from "react";
import type { SubmitEvent } from "react";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";

type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  meId: number | null;
  secondsLeft: number;
  totalSeconds: number;
  error: string | null;
  onSubmitClue: (text: string) => void;
};

export default function ClueScreen({ players, clues, meId, error, secondsLeft, onSubmitClue }: Props) {
  const [typed, setTyped] = useState("");

  const me = players.find((p) => p.id === meId);
  const others = players.filter((p) => p.id !== meId);
  const activePlayers = players.filter((p) => !p.out);
  const myClue = clues.find((c) => c.userId === meId)?.clue;

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = typed.trim();
    if (!text || myClue) return;
    onSubmitClue(text);
  }

  if (!me) return <p>Loading...</p>;

  return (
    <div className="flex flex-1 flex-col p-4 text-white sm:p-6">
      <div className="flex flex-1 flex-col gap-4 xl:flex-row xl:gap-6">
        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 sm:p-6 lg:p-8"
        >
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-bold sm:text-xl">submit your clue</h1>
            <p className="font-mono text-lg">{secondsLeft}s</p>
          </div>
          <p className="text-sm text-slate-300">give a word that relates to the secret word</p>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={!!myClue || !!me.out}
            maxLength={100}
            className="h-14 rounded-lg border border-slate-700 bg-slate-900 px-4 text-xl disabled:opacity-40"
          />
          <button
            type="submit"
            disabled={!!myClue || !!me.out}
            className="h-12 rounded-xl bg-lime-300 font-semibold text-slate-900 disabled:opacity-40"
          >
            {myClue ? "Clue sent" : "Send Clue"}
          </button>
          {error && <p className="text-sm text-red-400">{error}</p>}
        </form>

        <div className="flex flex-1 flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 sm:p-6 lg:p-8">
          <div className="flex items-center justify-between">
            <h1 className="font-bold">clues received :</h1>
            <h1 className="text-xl font-bold">
              {clues.length} / {activePlayers.length}
            </h1>
          </div>
          <div id="player-list" className="flex flex-col gap-2">
            <div className="flex items-center gap-3 rounded-lg border border-violet-500 bg-violet-500/20 p-3">
              <img src={avatarSrc(me.avatarId)} className="h-9 w-9 shrink-0 rounded-full bg-slate-400 object-cover sm:h-10 sm:w-10" />
              <div className="min-w-0 flex-1">
                <p>{me.displayName}</p>
                <p className="text-xs text-violet-400">your clue</p>
              </div>
              <p className="w-24 shrink-0 truncate rounded-md bg-slate-900 px-2 py-1 text-center sm:w-28">
                {myClue ?? "waiting..."}
              </p>
            </div>
            {others.map((player) => {
              const sent = clues.some((c) => c.userId === player.id);
              return (
                <div
                  key={player.id}
                  className={`flex items-center gap-3 rounded-lg bg-slate-900/60 p-3 ${player.out ? "opacity-40" : ""}`}
                >
                  <img src={avatarSrc(player.avatarId)} className="h-9 w-9 shrink-0 rounded-full bg-slate-400 object-cover sm:h-10 sm:w-10" />
                  <div className="flex-1">
                    <p>{player.displayName}</p>
                    <p className="text-xs text-slate-400">
                      {player.out ? player.out.toLowerCase() : sent ? "submitted ✓" : "waiting..."}
                      {player.offline && " · offline"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}