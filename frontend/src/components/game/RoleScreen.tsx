import img from "../../assets/spy-role.png";
import type { GamePlayerView } from "../../types/game";
import { avatarSrc } from "../../avatars";
import lockimg from "../../assets/icons/password.png";

type Props = {
  players: GamePlayerView[];
  meId: number | null;
  role: "SPY" | "DETECTIVE" | null;
  secretWord: string | null;
};

export default function RoleScreen({ players, meId, role, secretWord }: Props) {
  const half = Math.ceil(players.length / 2);
  const leftPlayers = players.slice(0, half);
  const rightPlayers = players.slice(half);

  return (
    <div className="flex w-full flex-1 flex-col items-center gap-6 p-4 text-white xl:flex-row xl:items-center xl:justify-between xl:p-6">
      <div className="flex w-full flex-wrap justify-center gap-4 sm:gap-6 xl:w-auto xl:flex-col">
        {leftPlayers.map((player) => (
          <div key={player.id} className="flex flex-col items-center gap-1">
            <img
              src={avatarSrc(player.avatarId)}
              className={`h-20 w-20 xl:h-32 xl:w-32 rounded-full bg-slate-400 object-cover ring-2 ${player.id === meId ? "ring-lime-300" : "ring-violet-500"}`}
            />
            <p className="text-sm font-semibold">{player.displayName}</p>
            <p className="text-xs text-lime-300">
              {player.id === meId ? "you" : ""}
            </p>
          </div>
        ))}
      </div>

      <div
        className={`flex min-h-72 w-full max-w-2xl flex-1 items-center justify-center gap-4 rounded-2xl border-2 p-5 sm:p-8 xl:min-h-80 xl:p-10 ${
          role === "DETECTIVE"
            ? "border-lime-400/60 bg-linear-to-b from-lime-900/40 to-slate-900 shadow-lime-500/20"
            : "border-violet-500/60 bg-linear-to-b from-indigo-950 to-slate-900 shadow-violet-500/30"
        }`}
      >
        {role === "DETECTIVE" ? (
          <div className="flex flex-col items-center w-full max-w-md gap-2 text-center">
            <p className="text-slate-300">You are a</p>
            <h2 className="text-5xl font-extrabold text-lime-300">Detective</h2>
            <p className="text-sm text-slate-300">
              This round's secret word is :{" "}
            </p>
            <p className="rounded-xl border-2 border-lime-400/60 bg-slate-950/40 px-6 py-3 text-5xl font-extrabold text-lime-300">
              {secretWord}
            </p>
            <div className="flex flex-row rounded-xl border border-lime-400/60 px-6 py-2 mt-3 text-base w-full">
              <img src={lockimg} className="h-10 w-10" />
              <div className="text-slate-300 text-left ">
                <p>this word is secret!</p>
                <p className="text-xs"> Do not share it with other players !</p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <p className="text-slate-300">You are the</p>
              <h2 className="text-5xl font-extrabold text-violet-400">Spy</h2>
              <p className="text-sm text-slate-300">
                Listen, observe, stay unnoticed.
              </p>
              <button
                type="button"
                className="h-12 rounded-xl bg-violet-500 font-semibold"
              >
                I understand
              </button>
            </div>
           <img src={img} className="w-1/3 max-w-32 xl:max-w-none" />
          </>
        )}
      </div>

      <div className="flex w-full flex-wrap justify-center gap-4 sm:gap-6 xl:w-auto xl:flex-col">
        {rightPlayers.map((player) => (
          <div key={player.id} className="flex flex-col items-center gap-1">
            <img
              src={avatarSrc(player.avatarId)}
              className={`h-20 w-20 xl:h-32 xl:w-32 rounded-full bg-slate-400 object-cover ring-2 ${player.id === meId ? "ring-lime-300" : "ring-violet-500"}`}
            />
            <p className="text-sm font-semibold">{player.displayName}</p>
            <p className="text-xs text-lime-300">
              {player.id === meId ? "you" : ""}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
