import ava from "../../assets/icons/timer.png";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";
import { ChatBox } from "../ChatBox";

type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  secondsLeft: number;
  totalSeconds: number;
  roomId: string;
  meId: number;
  roundNumber?: number;
};

export default function DiscussionScreen({
  players,
  clues,
  secondsLeft,
  totalSeconds,
  roomId,
  meId,
  roundNumber,
}: Props) {
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const display = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  const percent = (secondsLeft / totalSeconds) * 100;

  return (
    <div className="flex flex-1 flex-col gap-6 p-4 text-white sm:p-6 xl:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {/* timer bar */}
        <div
          id="timer"
          className="flex flex-col gap-2 rounded-2xl border border-violet-500/40 bg-linear-to-b from-indigo-950 to-slate-900 px-6 py-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-violet-300">
              <img src={ava} className="h-5 w-5" />
              <p className="font-semibold">Discussion · {totalSeconds}s</p>
            </div>
            <p className="font-mono text-2xl font-bold tabular-nums text-lime-300">
              {display}
            </p>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-950">
            <div
              className="h-1.5 rounded-full bg-lime-300 transition-all duration-1000"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        {/* title */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">
              This Round's Clues
            </h1>
            <p className="text-sm text-slate-300">
              Compare each agent's clue and spot who is bluffing
            </p>
          </div>
          {roundNumber !== undefined && (
            <span className="shrink-0 rounded-full border border-violet-500/40 bg-slate-950 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-violet-300">
              Round {roundNumber}
            </span>
          )}
        </div>

        {/* clue cards */}
        <div
          id="player-cards"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          {players.map((player) => {
            const isMe = player.id === meId;
            const clue = clues.find((c) => c.userId === player.id)?.clue;
            return (
              <div
                key={player.id}
                className={`flex flex-col items-center gap-4 rounded-2xl border bg-linear-to-b from-indigo-950 to-slate-900 p-4 ${
                  isMe ? "border-lime-300/50" : "border-violet-500/40"
                } ${player.out ? "opacity-40" : ""}`}
              >
                <p className="max-w-full truncate text-sm font-semibold">
                  {player.displayName}
                  {isMe && " (you)"}
                </p>
                <img
                  src={avatarSrc(player.avatarId)}
                  className={`h-20 w-20 rounded-full bg-slate-950 object-cover ring-2 ${
                    isMe ? "ring-lime-300" : "ring-violet-500/60"
                  }`}
                />
                <div className="w-full rounded-lg border border-violet-500/30 bg-slate-950 px-3 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Clue
                  </p>
                  <p
                    className={`truncate font-bold ${isMe ? "text-lime-300" : "text-violet-300"}`}
                  >
                    {clue ? `"${clue}"` : "—"}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ChatBox
        roomId={roomId}
        meId={meId}
        onlineCount={players.filter((p) => !p.offline && !p.out).length}
      />
    </div>
  );
}
