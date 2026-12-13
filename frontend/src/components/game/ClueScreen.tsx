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
  roundNumber?: number;
  secretWord?: string | null;
};

export default function ClueScreen({
  players,
  clues,
  meId,
  error,
  secondsLeft,
  onSubmitClue,
  roundNumber = 1,
  secretWord = null,
}: Props) {
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);

  const me = players.find((p) => p.id === meId);
  const others = players.filter((p) => p.id !== meId);
  const activePlayers = players.filter((p) => !p.out);
  const myClue = clues.find((c) => c.userId === meId)?.clue;
  const sentCount = clues.filter((c) =>
    activePlayers.some((p) => p.id === c.userId),
  ).length;
  const progress =
    activePlayers.length > 0 ? (sentCount / activePlayers.length) * 100 : 0;

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = typed.trim();
    if (!text || myClue) return;
    onSubmitClue(text);
    setSending(true);
  }

  if (!me) return <p>Loading...</p>;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4 text-white sm:p-6">
      <div className="flex items-center gap-2 rounded-full border border-violet-500/40 bg-slate-950 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-300 sm:text-xs">
        <span className="h-1.5 w-1.5 rounded-full bg-lime-300" />
        Round {roundNumber} · Clue submission
      </div>

      <div className="grid w-full max-w-4xl grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-2xl border border-violet-500/40 bg-linear-to-b from-indigo-950 to-slate-900 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">
                Submit your clue
              </h1>
              <p className="mt-1 text-sm text-slate-300">
                Give a one-word clue that relates to the secret word
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1 rounded-full border border-lime-300/50 bg-slate-950 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-lime-300">
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2 2M9 2h6" />
              </svg>
              {secondsLeft}s
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3">
            <span className="text-sm text-slate-300">Secret word</span>
            {secretWord ? (
              <span className="font-bold text-lime-300">{secretWord}</span>
            ) : (
              <span className="font-bold text-violet-400">unknown</span>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-sm text-violet-300">Your clue</label>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={!!myClue || !!me.out}
              maxLength={100}
              required
              placeholder="Type a single word (e.g. tide)"
              className="h-12 rounded-lg border border-slate-800 bg-slate-950/70 px-4 placeholder:text-slate-500 focus:border-lime-300 focus:outline-none focus:ring-1 focus:ring-lime-300 disabled:opacity-40"
            />
          </div>

          <button
            type="submit"
            disabled={!!myClue || !!me.out || (sending && !error)}
            className="flex h-12 items-center justify-center gap-2 rounded-lg bg-lime-300 font-bold text-slate-900 hover:opacity-90 disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M4 4l16 8-16 8 3-8-3-8zM7 12h13" />
            </svg>
            {myClue ? "Clue sent" : "Send Clue"}
          </button>
          {error && <p className="text-sm text-red-400">{error}</p>}
        </form>

        <div className="flex flex-col gap-4 rounded-2xl border border-violet-500/40 bg-linear-to-b from-indigo-950 to-slate-900 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">Clues received</h1>
              <p className="mt-1 text-sm text-slate-300">
                Waiting for all agents to lock in
              </p>
            </div>
            <p className="text-xl font-bold tabular-nums">
              {sentCount} /{" "}
              <span className="text-lime-300">{activePlayers.length}</span>
            </p>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-950">
            <div
              className="h-1.5 rounded-full bg-lime-300 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div id="player-list" className="flex flex-col gap-2">
            <div className="flex items-center gap-3 rounded-lg border border-violet-500/60 bg-violet-800/40 p-3">
              <img
                src={avatarSrc(me.avatarId, me.avatarUrl)}
                className="h-9 w-9 shrink-0 rounded-full bg-slate-900 object-cover ring-1 ring-violet-400"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{me.displayName}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-300">
                  Your clue
                </p>
              </div>
              <span className="max-w-28 shrink-0 truncate rounded-md border border-slate-600 bg-slate-950 px-3 py-1 font-mono text-xs text-slate-200">
                {myClue ?? "waiting..."}
              </span>
            </div>

            {others.map((player) => {
              const sent = clues.some((c) => c.userId === player.id);
              const status = player.out
                ? player.out.toLowerCase()
                : sent
                  ? "Locked in"
                  : "Thinking...";
              return (
                <div
                  key={player.id}
                  className={`flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 ${player.out ? "opacity-40" : ""}`}
                >
                  <img
                    src={avatarSrc(player.avatarId, player.avatarUrl)}
                    className="h-9 w-9 shrink-0 rounded-full bg-slate-900 object-cover ring-1 ring-slate-600"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {player.displayName}
                    </p>
                    <p
                      className={`text-xs ${sent ? "text-lime-300" : "text-slate-400"}`}
                    >
                      {status}
                      {player.offline && " · offline"}
                    </p>
                  </div>
                  {sent ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-md border border-lime-300/60 bg-slate-950 px-3 py-1 font-mono text-xs font-semibold uppercase text-lime-300">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-3.5 w-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M8 12l3 3 5-6" />
                      </svg>
                      {secretWord ? "Ready" : clues.find((c) => c.userId === player.id)?.clue}
                    </span>
                  ) : (
                    !player.out && (
                      <span className="shrink-0 rounded-md border border-slate-600 bg-slate-950 px-3 py-1 font-mono text-xs text-slate-200">
                        waiting...
                      </span>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
