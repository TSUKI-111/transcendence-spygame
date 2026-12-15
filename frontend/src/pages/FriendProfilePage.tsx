import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { PublicUser, FriendPresence } from "../types/friends";
import { avatarSrc } from "../avatars";

export default function FriendProfilePage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const [friend, setFriend] = useState<PublicUser | null>(null);
  const [online, setOnline] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const [friendsRes, presenceRes] = await Promise.all([
          fetch("/api/friends"),
          fetch("/api/friends/presence"),
        ]);
        if (!friendsRes.ok || !presenceRes.ok) throw new Error("error fetching");

        const friendsData: PublicUser[] = await friendsRes.json();
        const presenceData: FriendPresence[] = await presenceRes.json();

        const found = friendsData.find((f) => String(f.id) === userId);
        if (!found) {
          setLoadError("This player is not in your friends.");
          return;
        }
        setFriend(found);
        setOnline(presenceData.some((p) => p.userId === found.id && p.online));
      } catch {
        setLoadError("Could not load this profile.");
      }
    }
    fetchData();
  }, [userId]);

  async function removeFriend() {
    if (!friend) return;
    setError(null);
    try {
      const res = await fetch(`/api/friends/${friend.id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to remove friend");
      }
      navigate("/friends");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (loadError)
    return (
      <div className="p-6 text-white">
        <p>{loadError}</p>
        <button
          onClick={() => navigate("/friends")}
          className="mt-4 rounded-lg bg-violet-500 px-4 py-2"
        >
          Back to Friends
        </button>
      </div>
    );
  if (!friend) return <p className="p-8 text-white">Loading profile...</p>;

  const statusText = online ? "● online" : "● offline";
  const statusColor = online ? "text-lime-300" : "text-slate-400";

  return (
    <main className="flex flex-1 flex-col gap-6 p-8 text-white">
      <button
        onClick={() => navigate("/friends")}
        type="button"
        className="h-10 self-start rounded-lg border border-slate-700 px-3 text-sm hover:bg-slate-800"
      >
        ← Back to Friends
      </button>

      <div className="flex items-center gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6">
        <img
          src={avatarSrc(friend.avatarId, friend.avatarUrl)}
          className={`h-20 w-20 rounded-full object-cover ring-2 ${online ? "ring-lime-300" : "ring-violet-500"}`}
        />
        <div className="flex flex-col">
          <h1 className="text-3xl font-bold">{friend.displayName}</h1>
          <p className="font-mono text-xs text-violet-300">@{friend.username}</p>
          <p className={"text-xs " + statusColor}>{statusText}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">Display name</p>
          <p className="font-semibold">{friend.displayName}</p>
        </div>
        <div className="flex flex-col gap-1 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">Username</p>
          <p className="font-semibold">@{friend.username}</p>
        </div>
        <div className="flex flex-col gap-1 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-violet-300">Status</p>
          <p className={"font-semibold " + statusColor}>{online ? "Online" : "Offline"}</p>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold">Remove from friends</p>
          <p className="text-sm text-slate-400">You will no longer see each other's online status.</p>
        </div>
        <button
          onClick={removeFriend}
          type="button"
          className="h-10 rounded-lg border border-slate-700 px-3 text-sm hover:bg-slate-800"
        >
          Remove Friend
        </button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </main>
  );
}
