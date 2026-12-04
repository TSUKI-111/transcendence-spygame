
import ava from "../../assets/vite.svg";
import type { ClueEvent, GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";


type Props = {
  players: GamePlayerView[];
  clues: ClueEvent[];
  secondsLeft: number;
  totalSeconds: number;
};

export default function DiscussionScreen({ players, clues, secondsLeft, totalSeconds }: Props) {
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
            <p>Discussion - {totalSeconds} s</p>
          </div>
          <p className="text-center font-mono text-5xl font-bold">{display}</p>
          <div className="h-2 w-full max-w-md rounded-full bg-slate-700">
            <div className="h-2 rounded-full bg-violet-500" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <h1 className="font-bold">This Round's Clues</h1>
        <div className="flex flex-wrap justify-center gap-4" id="player-cards">
          {players.map((player) => (
            <div
              key={player.id}
              className="flex w-28 flex-col items-center gap-3 rounded-xl bg-slate-800 p-3"
            >
              <p className="text-sm">{player.displayName}</p>
              <img src={avatarSrc(player.avatarId)} className="h-16 w-16 rounded-full object-cover ring-2 ring-violet-500" />
              <p className="w-full truncate rounded-md bg-slate-900 px-2 py-1 text-center text-sm">
                {clues.find((clue) => clue.userId === player.id)?.clue ?? "—"}
              </p>
            </div>
          ))}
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