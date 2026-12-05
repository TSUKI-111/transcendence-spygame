import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { avatarSrc } from "../avatars";

const AVATAR_IDS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function ProfilePage() {
  const { user, loadUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarId, setAvatarId] = useState<number | null>(user?.avatarId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!user) return <p>Loading...</p>;

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      if (!res.ok) {
        const err = await res.json();
        const msg = Array.isArray(err.message) ? err.message[0] : err.message;
        throw new Error(msg || "Failed to save profile");
      }
      await loadUser();
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function cancel() {
    if (!user) return;
    setDisplayName(user.displayName);
    setAvatarId(user.avatarId);
    setError(null);
    setSaved(false);
  }

  return (
    <main className="flex min-h-screen flex-col gap-6 p-8 text-white">
      <div className="flex flex-col gap-2 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6">
        <h1 className="text-3xl font-bold">Edit my profile</h1>
        <p className="text-sm text-slate-300">Customize your display name and avatar.</p>
      </div>

      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-6 xl:w-1/3">
          <p className="text-sm text-slate-300">Preview</p>
          <img
            src={avatarSrc(avatarId)}
            className="h-28 w-28 rounded-full object-cover ring-2 ring-violet-500"
          />
          <p className="text-xl font-bold">{displayName || user.displayName}</p>
          <p className="text-sm text-slate-400">@{user.username}</p>
        </div>

        <form
          onSubmit={saveProfile}
          className="flex flex-1 flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-6"
        >
          <label className="text-sm text-slate-300">Display name</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={20}
            className="h-11 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-3"
          />
          <p className="text-right text-xs text-slate-400">{displayName.length}/20</p>

          <label className="text-sm text-slate-300">Choose an avatar</label>
          <div className="flex flex-wrap gap-3">
            {AVATAR_IDS.map((id) => (
              <button key={id} type="button" onClick={() => setAvatarId(id)}>
                <img
                  src={avatarSrc(id)}
                  className={
                    "h-16 w-16 rounded-full object-cover " +
                    (avatarId === id ? "ring-2 ring-violet-500" : "")
                  }
                />
              </button>
            ))}
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}
          {saved && <p className="text-sm text-lime-300">Profile saved</p>}

          <div className="flex gap-4 ml-auto">
            <button
              type="button"
              onClick={cancel}
              className="h-11 rounded-lg border border-slate-700 px-4 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button type="submit" className="h-11 rounded-lg bg-violet-500 px-6 font-semibold">
              Save
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}