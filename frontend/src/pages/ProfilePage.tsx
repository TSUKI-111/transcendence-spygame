import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { avatarSrc } from "../avatars";

const AVATAR_IDS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function ProfilePage() {
  const { user, loadUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarId, setAvatarId] = useState<number | null>(user?.avatarId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSaved, setAvatarSaved] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!avatarPreview) return;
    return () => URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  if (!user) return <p>Loading...</p>;

  const customSrc = avatarPreview ?? (avatarId == null ? user.avatarUrl : null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAvatarError("Avatar must be a JPEG, PNG or WebP image");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("Avatar must not exceed 2 MB");
      return;
    }
    setAvatarError(null);
    setAvatarSaved(false);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function saveName(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSavingName(true);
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
    } finally {
      setSavingName(false);
    }
  }

  async function saveAvatar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAvatarError(null);
    setAvatarSaved(false);
    if (!avatarFile && (avatarId === null || avatarId === user?.avatarId)) return;
    setSavingAvatar(true);
    try {
      const form = new FormData();
      form.append("displayName", user?.displayName ?? "");
      if (avatarFile) form.append("avatar", avatarFile);
      else form.append("avatarId", String(avatarId));

      const res = await fetch("/api/auth/me", { method: "PUT", body: form });
      if (!res.ok) {
        const err = await res.json();
        const msg = Array.isArray(err.message) ? err.message[0] : err.message;
        throw new Error(msg || "Failed to save avatar");
      }
      await loadUser();
      if (avatarFile) setAvatarId(null);
      setAvatarFile(null);
      setAvatarPreview(null);
      setAvatarSaved(true);
    } catch (e) {
      setAvatarError((e as Error).message);
    } finally {
      setSavingAvatar(false);
    }
  }

  function cancelName() {
    if (!user) return;
    setDisplayName(user.displayName);
    setError(null);
    setSaved(false);
  }

  function cancelAvatar() {
    if (!user) return;
    setAvatarId(user.avatarId);
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarError(null);
    setAvatarSaved(false);
  }

  return (
    <main className="flex flex-1 flex-col gap-6 p-8 text-white">
      <div className="flex flex-col gap-2 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6">
        <h1 className="text-3xl font-bold">Edit my profile</h1>
        <p className="text-sm text-slate-300">Customize your display name and avatar independently.</p>
      </div>

      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6 xl:w-1/3 xl:self-start">
          <p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">
            Live preview
          </p>
          <img
            src={customSrc ?? avatarSrc(avatarId)}
            className="h-28 w-28 rounded-full object-cover ring-2 ring-lime-300"
          />
          <p className="text-xl font-bold">{displayName || user.displayName}</p>
          <p className="font-mono text-xs text-violet-300">@{user.username}</p>
        </div>

        <div className="flex flex-1 flex-col gap-6">
        <form
          onSubmit={saveName}
          className="flex flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">Display name</h2>
              <p className="text-sm text-slate-300">
                Shown to other players in rooms and match results.
              </p>
            </div>
            <p className="font-mono text-xs text-violet-300">{displayName.length}/20</p>
          </div>
          <input
            name="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={20}
            required
            minLength={3}
            className="h-11 min-w-0 rounded-lg border border-violet-500/40 bg-slate-950 px-3 focus:border-lime-300 focus:outline-none"
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
          {saved && <p className="text-sm text-lime-300">Name saved</p>}
          <div className="ml-auto flex gap-4">
            <button
              type="button"
              onClick={cancelName}
              className="h-11 rounded-lg border border-slate-700 px-4 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingName}
              className="h-11 rounded-lg bg-lime-300 px-6 font-extrabold text-slate-900 hover:opacity-90 disabled:opacity-40"
            >
              {savingName ? "Saving..." : "Save Name"}
            </button>
          </div>
        </form>

        <form
          onSubmit={saveAvatar}
          className="flex flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6"
        >
          <div>
            <h2 className="text-xl font-bold">Choose an avatar</h2>
            <p className="text-sm text-slate-300">
              Select an agency preset or upload a custom photo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {AVATAR_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setAvatarId(id);
                  setAvatarFile(null);
                  setAvatarPreview(null);
                  setAvatarSaved(false);
                }}
              >
                <img
                  src={avatarSrc(id)}
                  className={
                    "h-16 w-16 rounded-full object-cover " +
                    (!avatarFile && avatarId === id
                      ? "ring-2 ring-lime-300"
                      : "ring-2 ring-violet-500/40")
                  }
                />
              </button>
            ))}
            {customSrc && (
              <img
                src={customSrc}
                className="h-16 w-16 rounded-full object-cover ring-2 ring-lime-300"
              />
            )}
            <label className="flex h-12 cursor-pointer items-center rounded-full border-2 border-dashed border-violet-500/60 bg-slate-950 px-5 font-bold text-violet-300 hover:border-lime-300">
              Upload custom
              <input
                name="avatar"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFile}
              />
            </label>
          </div>

          {avatarError && <p className="text-sm text-red-400">{avatarError}</p>}
          {avatarSaved && <p className="text-sm text-lime-300">Avatar saved</p>}

          <div className="border-t border-violet-500/20"></div>
          <div className="ml-auto flex gap-4">
            <button
              type="button"
              onClick={cancelAvatar}
              className="h-11 rounded-lg border border-slate-700 px-4 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAvatar}
              className="h-11 rounded-lg bg-lime-300 px-6 font-extrabold text-slate-900 hover:opacity-90 disabled:opacity-40"
            >
              {savingAvatar ? "Saving..." : "Save Avatar"}
            </button>
          </div>
        </form>
        </div>
      </div>
    </main>
  );
}