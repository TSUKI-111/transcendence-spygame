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
import { Footer } from "../components/Footer";

type Invite = {
  inviteCode: string;
};

function Slot({
  player,
  hostId,
  meId,
}: {
  player: RoomPlayer | null;
  hostId: number;
  meId: number;
}) {
  if (player === null) {
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-violet-500/40 bg-slate-950/60 text-violet-300 sm:h-24 sm:w-24">
          <span className="text-3xl font-bold">+</span>
        </div>
        <p className="font-mono text-xs text-slate-400">waiting...</p>
      </div>
    );
  }
  const isHostSlot = player.id === hostId;
  return (
    <div className="flex flex-col items-center gap-2">
      <img
        src={avatarSrc(player.avatarId, player.avatarUrl)}
        className={`h-20 w-20 rounded-full bg-slate-950 object-cover ring-2 ring-offset-4 ring-offset-slate-950 sm:h-24 sm:w-24 ${
          isHostSlot ? "ring-lime-300" : "ring-violet-500"
        }`}
      />
      <div className="flex max-w-full items-center justify-center gap-1.5">
        <p className="max-w-28 truncate text-center text-sm font-semibold">
          {player.displayName}
        </p>
        {player.id === meId && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-lime-300/40 bg-slate-950 px-2.5 py-0.5 font-mono text-xs font-medium uppercase tracking-wider text-lime-300">
            <span className="h-2 w-2 rounded-full bg-lime-300"></span>
            You
          </span>
        )}
      </div>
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

export default function LobbyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const inviteCode = location.state?.inviteCode;
  const { roomId } = useParams();
  const { user } = useAuth();
  const [room, setRoom] = useState<Room | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newcode, setNewCode] = useState<string | null>(null);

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
      setStartError((error as Error).message);
    }
  }

  async function regenerateCode() {
    try {
      const res = await fetch(`/api/rooms/${roomId}/regenerate-invite`, {
        method: "POST",
      });
      if (!res.ok) return;
      const data: Invite = await res.json();
      setNewCode(data.inviteCode);
      const channel = new BroadcastChannel(`invite:${roomId}`);
      channel.postMessage(data.inviteCode);
      channel.close();
    } catch {
      // network error: keep the current code
    }
  }

  useEffect(() => {
    if (!roomId) return;
    const channel = new BroadcastChannel(`invite:${roomId}`);
    channel.onmessage = (e) => setNewCode(e.data);
    return () => channel.close();
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;

    async function joinRoom() {
      socket.emit("room.join", { roomId });
      try {
        const res = await fetch(`/api/rooms/${roomId}`);

        if (res.status === 403 || res.status === 404) {
          if (user) clearCurrentRoom(user.id);
          navigate("/play");
          return;
        }
        if (!res.ok) return;

        const data: Room = await res.json();
        const stillInRoom = data.players.some((p) => p.id === user?.id);
        if (!stillInRoom) {
          if (user) clearCurrentRoom(user.id);
          navigate("/play");
          return;
        }
        setRoom(data);
      } catch {
        // network error: stay here, the next reconnect tries again
      }
    }

    function onPlayerJoined(payload: { roomId: string; player: RoomPlayer }) {
      if (payload.roomId !== roomId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        if (prev.players.some((p) => p.id === payload.player.id)) return prev;
        const players = [...prev.players, payload.player];
        return { ...prev, players, playersCount: players.length };
      });
    }

    function onPlayerLeft(payload: { roomId: string; playerId: number }) {
      if (payload.roomId !== roomId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        const players = prev.players.filter((p) => p.id !== payload.playerId);

        return { ...prev, players, playersCount: players.length };
      });
    }

    function onHostChanged(payload: { roomId: string; newHostId: number }) {
      if (payload.roomId !== roomId) return;
      setRoom((prev) => {
        if (!prev) return prev;

        const newHost = prev.players.find((p) => p.id === payload.newHostId);
        return newHost ? { ...prev, host: newHost } : prev;
      });
    }

    function onGamePhaseChanged(payload: GamePhaseEvent) {
      if (payload.roomId !== roomId) return;
      navigate(`/rooms/${payload.roomId}/game/${payload.gameId}`, {
        state: { phaseEvent: payload },
      });
    }

    function onLatePhase(payload: GamePhaseEvent) {
      if (payload.roomId !== roomId) return;
      navigate(`/rooms/${roomId}/game/${payload.gameId}`);
    }

    socket.on("room.game_started", onGamePhaseChanged);
    socket.on("game.phase_changed", onLatePhase);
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
      socket.off("game.phase_changed", onLatePhase);
    };
  }, [roomId, navigate, user]);

  useEffect(() => {
    if (!roomId) return;
    async function fetchData() {
      try {
        const res = await fetch(`/api/rooms/${roomId}`);
        if (!res.ok) throw new Error("error fetching");

        const data = await res.json();
        setRoom(data);
      } catch {
        setLoadError("Could not load this room. It may have been closed.");
      }
    }
    fetchData();
  }, [roomId]);

  const roomLoaded = room !== null;
  useEffect(() => {
    if (!roomLoaded || !user || !roomId) return;
    saveCurrentRoom(user.id, roomId, `/lobby/${roomId}`);
  }, [roomLoaded, user, roomId]);

  const emptySlots = room ? room.maxPlayers - room.players.length : 0;

  const host = room?.host;
  const slots: (RoomPlayer | null)[] = [
    ...(room ? room.players : []),
    ...Array.from({ length: emptySlots }, () => null),
  ];

  if (loadError)
    return (
      <div className="p-6 text-white">
        <p>{loadError}</p>
        <button
          onClick={() => navigate("/play")}
          className="mt-4 rounded-lg bg-violet-500 px-4 py-2"
        >
          Back to Play
        </button>
      </div>
    );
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
    <div className="flex min-h-screen flex-col bg-slate-950 xl:h-screen">
      <main className="flex flex-1 flex-col gap-4 p-4 text-white sm:gap-6 sm:p-6 xl:min-h-0">
        <div className="flex flex-1 flex-col gap-6 xl:min-h-0 xl:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-6">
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
                {isHost &&
                  room.isPrivate &&
                  (newcode ?? inviteCode ? (
                    <div className="flex items-center gap-3 rounded-lg border border-violet-500/40 bg-slate-950 px-3 py-1.5">
                      <div>
                        <p className="font-mono text-[10px] uppercase text-slate-400">
                          Code
                        </p>
                        <p className="font-mono font-bold text-lime-300">
                          {newcode ?? inviteCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigator.clipboard.writeText(
                            newcode ?? inviteCode,
                          )
                        }
                        className="rounded-md border border-slate-700 px-2 py-1 font-mono text-[10px] uppercase text-slate-300 hover:border-lime-300 hover:text-lime-300"
                      >
                        Copy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={regenerateCode}
                      className="flex h-11 shrink-0 items-center justify-center rounded-lg bg-lime-300 px-4 font-bold text-slate-900 hover:opacity-90"
                    >
                      New code
                    </button>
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

            <div className="flex flex-1 items-center justify-center py-4">
              <div className="grid w-full max-w-2xl grid-cols-2 justify-items-center gap-x-10 gap-y-6 sm:grid-cols-3">
                {slots.map((slot, i) => (
                  <Slot
                    key={slot ? slot.id : `empty-${i}`}
                    player={slot}
                    hostId={room.host.id}
                    meId={user.id}
                  />
                ))}
              </div>
            </div>
          </div>

          <ChatBox roomId={roomId} meId={user.id} stretch />
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-violet-500/20 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-red-500/50 bg-slate-950 px-6 font-semibold text-red-400 hover:bg-rose-700 hover:text-red-50 sm:w-auto sm:min-w-44"
            onClick={() => room && leaveRoom(room.id)}
          >
            Leave Lobby
          </button>

          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            {startError && <p className="text-sm text-red-400">{startError}</p>}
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
      <Footer />
    </div>
  );
}
