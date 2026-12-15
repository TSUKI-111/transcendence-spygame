import { useEffect, useState } from "react";
import type {
  PublicUser,
  FriendPresence,
  FriendRequest,
  FriendRequests,
} from "../types/friends";
import { avatarSrc } from "../avatars";
import friendsimg from "../assets/icons/friends.png";

export default function FriendsPage() {
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [online, setOnline] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [selected, setSelected] = useState<"INCOMING" | "SENT">("INCOMING");

  async function addFriend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    setError(null);
    try {
      const res = await fetch("/api/friends/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: name }),
      });
      if (!res.ok) {
        const err = await res.json();
        const msg = Array.isArray(err.message) ? err.message[0] : err.message;
        throw new Error(msg || "Failed to add friend");
      }
      await refresh();
      setUsername("");
    } catch (e) {
      setError((e as Error).message);
    }
  }


  function handleInc(){
    setSelected("INCOMING");
  }

  function handleSent(){
    setSelected("SENT");
  }

  async function removeFriend(id: number) {
    setError(null);
    try {
      const res = await fetch(`/api/friends/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to remove friend");
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function answerRequest(id: number, action: "accept" | "decline") {
    setError(null);
    try {
      const res = await fetch(`/api/friends/requests/${id}/${action}`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to answer request");
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function refresh() {
    try {
      const [friendsRes, presenceRes, requestsRes] = await Promise.all([
        fetch("/api/friends"),
        fetch("/api/friends/presence"),
        fetch("/api/friends/requests"),
      ]);
      if (!friendsRes.ok || !presenceRes.ok || !requestsRes.ok) return;

      const friendsData: PublicUser[] = await friendsRes.json();
      const presenceData: FriendPresence[] = await presenceRes.json();
      const requestsData: FriendRequests = await requestsRes.json();

      const map: Record<number, boolean> = {};
      for (const p of presenceData) map[p.userId] = p.online;

      setFriends(friendsData);
      setOnline(map);
      setIncoming(requestsData.incoming);
      setOutgoing(requestsData.outgoing);
    } catch {
      setError("Could not load your friends");
    }
  }

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, []);

  return (
    <main className="flex flex-1 flex-col gap-6 p-8 text-white">
      <div className="flex flex-col gap-2 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold">Friends</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full border border-lime-300/40 bg-slate-950 px-2.5 py-0.5 font-mono text-xs font-medium uppercase tracking-wider text-lime-300">
            <span className="h-2 w-2 rounded-full bg-lime-300"></span>
            {friends.filter((f) => online[f.id]).length} online
          </p>
        </div>
        <p className="text-sm text-slate-300">
          Find your friends to play together and manage incoming invites.
        </p>
        <form onSubmit={addFriend} className="mt-4 flex gap-2">
          <input
            name="search"
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Search a player by username..."
            required
            minLength={3}
            maxLength={30}
            pattern="[a-zA-Z0-9_]+"
            title="Letters, numbers and underscores only"
            className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3"
          />
          <button
            type="submit"
            className="h-11 rounded-lg bg-lime-300 px-4 font-extrabold text-slate-900 hover:opacity-90"
          >
            Add Friend
          </button>
        </form>
      </div>

        <div className="flex flex-col gap-3">
          <div className="flex justify-between">
            <h1 className="flex items-center gap-2 text-xl font-bold">
              Friend Requests
              <span className="rounded-full bg-violet-700 px-2 py-0.5 font-mono text-[10px] uppercase">
                {incoming.length} pending
              </span>
            </h1>
            <div className="flex gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1">
              <button
                type="button"
                onClick={handleInc}
                className={`rounded-md px-3 py-1 font-mono text-xs uppercase ${selected === "INCOMING" ? "bg-violet-700" : "text-slate-400"}`}
              >
                Incoming ({incoming.length})
              </button>
              <button
                type="button"
                onClick={handleSent}
                className={`rounded-md px-3 py-1 font-mono text-xs uppercase ${selected === "SENT" ? "bg-violet-700" : "text-slate-400"}`}
              >
                Sent ({outgoing.length})
              </button>
            </div>

          </div>
          { selected === "INCOMING" ? (
            incoming.map((request) => (
              <div
                key={request.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-violet-500/40 bg-slate-900 p-4"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={avatarSrc(request.requester.avatarId, request.requester.avatarUrl)}
                    className="h-12 w-12 rounded-full object-cover ring-2 ring-violet-500"
                  />
                  <p className="font-semibold">
                    {request.requester.displayName}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => answerRequest(request.id, "accept")}
                    className="h-10 rounded-lg bg-lime-300 px-4 text-sm font-extrabold text-slate-800 hover:opacity-90"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => answerRequest(request.id, "decline")}
                    className="h-10 rounded-lg border border-slate-700 px-4 text-sm hover:bg-slate-800"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))
          ) : (
            outgoing.map((request) => (
              <div
                key={request.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-violet-500/40 bg-slate-900 p-4"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={avatarSrc(request.recipient.avatarId, request.recipient.avatarUrl)}
                    className="h-12 w-12 rounded-full object-cover ring-2 ring-violet-500"
                  />
                  <p className="font-semibold">
                    {request.recipient.displayName}
                  </p>
                </div>
                <p className="font-mono text-xs uppercase text-slate-400">
                  Pending
                </p>
              </div>
            ))
          )}


        </div>

      <h1 className="text-xl font-bold">
        My friends <span className="text-slate-400">({friends.length})</span>
      </h1>
      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {friends.map((friend) => (
          <div
            key={friend.id}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 p-4"
          >
            <img
              src={avatarSrc(friend.avatarId, friend.avatarUrl)}
              className={`h-20 w-20 rounded-full object-cover ring-2 ${online[friend.id] ? "ring-lime-300" : "ring-violet-500"}`}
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
