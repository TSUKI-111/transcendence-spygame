import maskimg from "../../assets/icons/mask_icon.png";
import magnimg from "../../assets/icons/magn_icon.png";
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
      <div className="flex flex-wrap justify-center gap-6 sm:gap-10">
        {players.map((player) => {
          const isMe = player.id === meId;
          return (
            <div key={player.id} className="flex flex-col items-center gap-2">
              <img
                src={avatarSrc(player.avatarId, player.avatarUrl)}
                className={`h-16 w-16 rounded-full object-cover ring-2 ring-offset-4 ring-offset-slate-950 sm:h-20 sm:w-20 ${
                  isMe ? "ring-lime-300" : "ring-violet-500"
                }`}
              />
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">{player.displayName}</p>
                {isMe && (
                  <span className="rounded-full border border-lime-300/60 px-2 py-0.5 text-[10px] font-bold uppercase text-lime-300">
                    You
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div
        className={`flex w-full max-w-2xl flex-col gap-6 rounded-2xl border bg-linear-to-b from-indigo-950 to-slate-900 p-6 sm:flex-row sm:p-8 ${
          isDetective ? "border-lime-300/40" : "border-violet-500/40"
        }`}
      >
        {role === null ? (
          <p className="w-full text-center text-slate-400">
            Loading your role...
          </p>
        ) : (
          <>
            <div className="flex flex-col items-center justify-center gap-3 border-b border-violet-500/20 pb-6 text-center sm:w-2/5 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-6">
              <p
                className={`rounded-full border bg-slate-950 px-2.5 py-0.5 font-mono text-[10px] uppercase ${
                  isDetective
                    ? "border-lime-300/40 text-lime-300"
                    : "border-violet-500/40 text-violet-300"
                }`}
              >
                {isDetective ? "Classified dossier" : "Undercover dossier"}
              </p>
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950">
                <img
                  src={isDetective ? magnimg : maskimg}
                  className="h-14 w-14 object-contain"
                />
              </div>
              <p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">
                Your assigned role
              </p>
              <h2
                className={`text-4xl font-extrabold ${
                  isDetective ? "text-lime-300" : "text-violet-400"
                }`}
              >
                {isDetective ? "Detective" : "Spy"}
              </h2>
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-center gap-4">
              <div className="rounded-xl border border-violet-500/40 bg-slate-950 p-4">
                <p className="font-mono text-[10px] uppercase text-slate-400">
                  {isDetective ? "This round's secret word" : "Secret word status"}
                </p>
                <p
                  className={`break-words text-2xl font-extrabold ${
                    isDetective ? "text-lime-300" : "font-mono text-violet-300"
                  }`}
                >
                  {isDetective ? secretWord : "[ REDACTED ]"}
                </p>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-700">
                  <img src={lockimg} className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">
                    {isDetective ? "This word is secret!" : "You don't know the word."}
                  </p>
                  <p className="text-xs text-slate-400">
                    {isDetective
                      ? "Do not share it directly with other players."
                      : "Listen, observe, blend in."}
                  </p>
                </div>
              </div>

              <ul className="list-inside list-disc text-xs text-slate-300">
                <li>
                  {isDetective
                    ? "Drop a subtle clue that proves you know the word"
                    : "Decode the secret word from the Detectives' clues"}
                </li>
                <li>
                  {isDetective
                    ? "Spot anyone bluffing during the discussion phase"
                    : "Blend in during discussion so you aren't voted out"}
                </li>
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
