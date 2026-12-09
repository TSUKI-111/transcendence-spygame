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
};

export default function DiscussionScreen({
  players,
  clues,
  secondsLeft,
  totalSeconds,
  roomId,
  meId,
}: Props) {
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
            <p className="text-xl font-semibold ">
              Discussion - {totalSeconds} s
            </p>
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

        <h1 className="font-bold">This Round's Clues</h1>
        <div className="flex flex-wrap justify-center gap-4" id="player-cards">
          {players.map((player) => (
            <div
              key={player.id}
              className="flex w-36 h-48 flex-col items-center gap-3 rounded-xl border border-violet-500 bg-slate-800/30 p-3 sm:h-55 sm:w-50"
            >
              <p className="text-sm">{player.displayName}</p>
              <img
                src={avatarSrc(player.avatarId)}
                className="h-24 w-24 rounded-full object-cover ring-2 ring-violet-500 sm:h-30 sm:w-30"
              />
              <p className="w-full truncate rounded-md bg-slate-900 px-2 py-1 text-center text-sm font-semibold text-purple-500">
                {clues.find((clue) => clue.userId === player.id)?.clue ?? "—"}
              </p>
            </div>
          ))}
        </div>
      </div>

      <ChatBox roomId={roomId} meId={meId} />
    </div>
  );
}
