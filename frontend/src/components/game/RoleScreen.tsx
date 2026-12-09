import spyImg from "../../assets/spy-role.png";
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
  const isDetective = role === "DETECTIVE";

  return (
    <div className="flex w-full flex-1 flex-col items-center gap-10 px-4 py-8 text-white">
      {/* players row */}
      <div className="flex flex-wrap justify-center gap-6 sm:gap-10">
        {players.map((player) => {
          const isMe = player.id === meId;
          return (
            <div key={player.id} className="flex flex-col items-center gap-2">
              <img
                src={avatarSrc(player.avatarId)}
                className={`h-16 w-16 rounded-full object-cover ring-2 ring-offset-4 ring-offset-slate-950 sm:h-20 sm:w-20 ${
                  isMe ? "ring-lime-300" : "ring-violet-500"
                }`}
              />
              <p className="text-sm font-semibold">{player.displayName}</p>
              {isMe && (
                <span className="rounded-full border border-lime-300/60 px-2 py-0.5 text-[10px] font-bold uppercase text-lime-300">
                  You
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* role card */}
      <div
        className={`flex w-full max-w-lg flex-col items-center gap-4 rounded-2xl border bg-linear-to-b from-indigo-950 to-slate-900 p-6 text-center sm:p-10 ${
          isDetective ? "border-lime-300/40" : "border-violet-500/40"
        }`}
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950">
          <img src={spyImg} className="h-14 w-14 object-contain" />
        </div>

        <p className="text-xs font-semibold uppercase tracking-widest text-violet-300">
          Your assigned role
        </p>

        {role === null ? (
          <p className="text-slate-400">Loading your role...</p>
        ) : isDetective ? (
          <>
            <h2 className="text-4xl font-extrabold text-lime-300 sm:text-5xl">
              Detective
            </h2>
            <p className="text-sm text-slate-300">
              This round's secret word is:
            </p>
            <p className="rounded-xl border border-lime-300/40 bg-slate-950/60 px-8 py-3 text-2xl font-extrabold text-lime-300">
              {secretWord}
            </p>
            <div className="mt-2 flex w-full items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-left">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-700">
                <img src={lockimg} className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold">This word is secret!</p>
                <p className="text-xs text-slate-400">
                  Do not share it directly with other players.
                </p>
              </div>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-4xl font-extrabold text-violet-400 sm:text-5xl">
              Spy
            </h2>
            <p className="text-sm text-slate-300">
              You don't know the word. Listen, observe, blend in.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
