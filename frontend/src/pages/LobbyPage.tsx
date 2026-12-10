import { useState } from "react";
import { useNavigate } from "react-router-dom";
import crownimg from "../assets/icons/crown.png";
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useLocation } from "react-router-dom";
import { socket } from "../socket";
import type { GamePhaseEvent } from "../types/game";
import { useAuth } from "../context/AuthContext";
import type { Room, RoomPlayer } from "../types/game.ts";
import { ChatBox } from "../components/ChatBox.tsx";
import { avatarSrc } from "../avatars";
import { saveCurrentRoom, clearCurrentRoom } from "../currentRoom";

export default function LobbyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const inviteCode = location.state?.inviteCode;
  const { roomId } = useParams();
  const { user } = useAuth();
  const [room, setRoom] = useState<Room | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  async function leaveRoom(roomId: string) {
    try {
      const response = await fetch(`/api/rooms/${roomId}/leave`, {
        method: "POST",
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to leave room");
      }

      if (user) clearCurrentRoom(user.id);
      navigate(`/play`);
    } catch (error) {
      console.error("leave  room failed:", error);
    }
  }

  useEffect(() => {
    if (!roomId) return;

    function joinRoom() {
      socket.emit("room.join", { roomId });
    }

    function onPlayerJoined(payload: { roomId: string; player: RoomPlayer }) {
      setRoom((prev) => {
        if (!prev) return prev;
        if (prev.players.some((p) => p.id === payload.player.id)) return prev;
        const players = [...prev.players, payload.player];
        return { ...prev, players, playersCount: players.length };
      });
    }

    function onPlayerLeft(payload: { roomId: string; playerId: number }) {
      setRoom((prev) => {
        if (!prev) return prev;
        const players = prev.players.filter((p) => p.id !== payload.playerId);

        return { ...prev, players, playersCount: players.length };
      });
    }

    function onHostChanged(payload: { roomId: string; newHostId: number }) {
      setRoom((prev) => {
        if (!prev) return prev;

        const newHost = prev.players.find((p) => p.id === payload.newHostId);
        return newHost ? { ...prev, host: newHost } : prev;
      });
    }

    function onGamePhaseChanged(payload: GamePhaseEvent) {
      navigate(`/rooms/${payload.roomId}/game/${payload.gameId}`, {
        state: { phaseEvent: payload },
      });
    }

    socket.on("room.game_started", onGamePhaseChanged);
    socket.on("connect", joinRoom);
    socket.on("room.player_joined", onPlayerJoined);
    socket.on("room.player_left", onPlayerLeft);
    socket.on("room.host_changed", onHostChanged);

    if (socket.connected) joinRoom();
    else socket.connect();

    return () => {
      socket.off("connect", joinRoom);
      socket.off("room.player_joined", onPlayerJoined);
      socket.off("room.player_left", onPlayerLeft);
      socket.off("room.host_changed", onHostChanged);
      socket.off("room.game_started", onGamePhaseChanged);
    };
  }, [roomId]);

  useEffect(() => {
    console.log("invite code ", inviteCode);

    if (!roomId) return;
    async function fetchData() {
      try {
        const res = await fetch(`/api/rooms/${roomId}`);
        if (!res.ok) throw new Error("error fetching");

        const data = await res.json();
        console.log("ROOM API RESPONSE:", data);
        setRoom(data);
      } catch (error) {
        console.error("Failed to fetch room:", error);
      }
    }
    fetchData();
  }, [roomId]);

  // Remember this lobby so the Play page can offer "Rejoin".
  // Runs once the room has loaded and we know who the user is.
  const roomLoaded = room !== null;
  useEffect(() => {
    if (!roomLoaded || !user || !roomId) return;
    saveCurrentRoom(user.id, roomId, `/lobby/${roomId}`);
  }, [roomLoaded, user, roomId]);

  function Slot({ player }: { player: RoomPlayer | null }) {
    if (player === null) {
      return (
        <div className="flex flex-col items-center gap-2">
          <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-violet-500/40 bg-slate-950/60 text-violet-300 sm:h-24 sm:w-24">
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="9" cy="8" r="4" />
              <path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6" />
            </svg>
          </div>
          <p className="font-mono text-xs text-slate-400">waiting...</p>
        </div>
      );
    }
    const isHostSlot = player.id === room?.host.id;
    return (
      <div className="flex flex-col items-center gap-2">
        <img
          src={avatarSrc(player.avatarId)}
          className={`h-20 w-20 rounded-full bg-slate-950 object-cover ring-2 ring-offset-4 ring-offset-slate-950 sm:h-24 sm:w-24 ${
            isHostSlot ? "ring-lime-300" : "ring-violet-500"
          }`}
        />
        <p className="max-w-28 truncate text-center text-sm font-semibold">
          {player.displayName}
          {player.id === user?.id && " (you)"}
        </p>
        {isHostSlot ? (
          <span className="rounded-full bg-lime-300 px-2 py-0.5 font-mono text-xs text-slate-900">
            HOST
          </span>
        ) : (
          <span className="font-mono text-xs text-violet-300">READY</span>
        )}
      </div>
    );
  }

  const emptySlots = room ? room.maxPlayers - room.players.length : 0;

  const host = room?.host;
  const slots: (RoomPlayer | null)[] = [
    ...(room ? room.players : []),
    ...Array.from({ length: emptySlots }, () => null),
  ];

  if (!room || !user) return <p>Loading room...</p>;
  const isHost = user?.id === room.host.id;
  const canStart = isHost && room.players.length >= 3 && !starting;

  async function startGame() {
    if (!roomId) return;
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch(`/api/rooms/${roomId}/start`, { method: "POST" });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to start game");
      }
    } catch (error) {
      setStartError((error as Error).message);
      setStarting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col gap-4 p-4 text-white sm:gap-6 sm:p-6 xl:h-screen">
      {/* top area: left column + chat. On xl it fills the height between top and bottom bar */}
      <div className="flex flex-1 flex-col gap-6 xl:min-h-0 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {/* header card */}
          <div className="flex flex-col gap-4 rounded-2xl border border-violet-500/40 bg-linear-to-b from-indigo-950 to-slate-900 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-700">
                <img src={crownimg} className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold sm:text-2xl">
                  <span className="text-violet-300">{host?.displayName}</span>
                  's lobby
                </h1>
                <p className="text-sm text-slate-300">
                  3 players minimum required to start
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              {/* invite code: only for the host of a private room */}
              {isHost &&
                room.isPrivate &&
                (inviteCode ? (
                  <div className="flex items-center gap-3 rounded-lg border border-violet-500/40 bg-slate-950 px-3 py-1.5">
                    <div>
                      <p className="font-mono text-[10px] uppercase text-slate-400">
                        Code
                      </p>
                      <p className="font-mono font-bold text-lime-300">
                        {inviteCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(inviteCode)}
                      className="rounded-md border border-slate-700 px-2 py-1 font-mono text-[10px] uppercase text-slate-300 hover:border-lime-300 hover:text-lime-300"
                    >
                      Copy
                    </button>
                  </div>
                ) : (
                  <p
                    className="max-w-40 text-xs text-slate-400"
                    title="The invite code is only shown once, at creation."
                  >
                    Invite code only shown at creation
                  </p>
                ))}

              <div className="shrink-0 text-right">
                <p className="text-2xl font-bold tabular-nums">
                  {room.playersCount} /{" "}
                  <span className="text-lime-300">{room.maxPlayers}</span>
                </p>
                <p className="font-mono text-[10px] uppercase text-slate-400">
                  Players
                </p>
              </div>
            </div>
          </div>

          {/* player slots */}
          <div className="flex flex-1 items-center justify-center py-4">
            <div className="grid w-full max-w-2xl grid-cols-2 justify-items-center gap-x-10 gap-y-6 sm:grid-cols-3">
              {slots.map((slot, i) => (
                <Slot key={slot ? slot.id : `empty-${i}`} player={slot} />
              ))}
            </div>
          </div>
        </div>

        <ChatBox roomId={roomId} meId={user.id} stretch />
      </div>

      {/* bottom bar */}
      <div className="flex flex-col-reverse gap-3 border-t border-violet-500/20 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-red-500/50 bg-slate-950 px-6 font-semibold text-red-400 hover:bg-rose-700 hover:text-red-50 sm:w-auto sm:min-w-44"
          onClick={() => room && leaveRoom(room.id)}
        >
          Leave Lobby
        </button>

        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {startError && (
            <p className="text-sm text-red-400">{startError}</p>
          )}
          <button
            type="button"
            disabled={!canStart}
            onClick={startGame}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-lime-300 px-6 font-extrabold text-slate-900 hover:opacity-90 disabled:opacity-40 sm:w-auto sm:min-w-56"
          >
            {isHost
              ? starting
                ? "Starting..."
                : "Start Game"
              : "Waiting for host"}
          </button>
        </div>
      </div>
    </main>
  );
}
