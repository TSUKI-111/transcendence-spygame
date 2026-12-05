import { useEffect, useState } from "react";
import type { PublicUser, FriendPresence } from "../types/friends";
import { avatarSrc } from "../avatars";
import friendsimg from "../assets/icons/friends.png";

export default function FriendsPage() {
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [online, setOnline] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState("");

  async function addFriend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    setError(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: name }),
      });
      if (!res.ok) {
        const err = await res.json();
        const msg = Array.isArray(err.message) ? err.message[0] : err.message;
        throw new Error(msg || "Failed to add friend");
      }
      const friend: PublicUser = await res.json();
      setFriends((prev) => [...prev, friend]);
      setUsername("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function removeFriend(id: number) {
    setError(null);
    try {
      const res = await fetch(`/api/friends/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to remove friend");
      }
      setFriends((prev) => prev.filter((f) => f.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    async function refresh() {
      try {
        const [friendsRes, presenceRes] = await Promise.all([
          fetch("/api/friends"),
          fetch("/api/friends/presence"),
        ]);
        if (!friendsRes.ok || !presenceRes.ok) return;

        const friendsData: PublicUser[] = await friendsRes.json();
        const presenceData: FriendPresence[] = await presenceRes.json();

        const map: Record<number, boolean> = {};
        for (const p of presenceData) map[p.userId] = p.online;

        setFriends(friendsData);
        setOnline(map);
      } catch {
        // ignore: the next tick retries
      }
    }

    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, []);

  return (
    <main className="flex min-h-screen flex-col gap-6 p-8 text-white">
      <div className="flex flex-col gap-2 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6">
        <h1 className="text-3xl font-bold">Friends</h1>
        <p className="text-sm text-slate-300">
          Find your friends to play together.
        </p>
        <form onSubmit={addFriend} className="mt-4 flex gap-2">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Search a player by username..."
            className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3"
          />
          <button
            type="submit"
            className="h-11 rounded-lg bg-violet-500 px-4 font-semibold"
          >
            Add
          </button>
        </form>
      </div>

      <h1 className="text-xl font-bold">
        My friends <span className="text-slate-400">({friends.length})</span>
      </h1>
      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="flex flex-wrap gap-4">
        {friends.map((friend) => (
          <div
            key={friend.id}
            className="flex w-56 flex-col items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 p-4"
          >
            <img
              src={avatarSrc(friend.avatarId)}
              className="h-20 w-20 rounded-full object-cover ring-2 ring-violet-500"
            />
            <p className="font-semibold">{friend.displayName}</p>
            <p
              className={
                "text-xs " +
                (online[friend.id] ? "text-lime-300" : "text-slate-400")
              }
            >
              {online[friend.id] ? "● online" : "● offline"}
            </p>
            <button
              onClick={() => removeFriend(friend.id)}
              type="button"
              className="h-10 w-full rounded-lg border border-slate-700 text-sm hover:bg-slate-800"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      {friends.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-violet-500/50 p-8 text-center">
          <img src={friendsimg} className="h-14 w-14" />
          <p className="font-bold">Invite your first friend</p>
          <p className="text-sm text-slate-400">
            Add friends by searching their username to find them and play
            together.
          </p>
        </div>
      )}
    </main>
  );
}
