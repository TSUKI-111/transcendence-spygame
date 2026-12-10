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
        <div className="flex flex-col items-center gap-1">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-slate-600 text-slate-400 sm:h-20 sm:w-20 xl:h-32 xl:w-32">
            +
          </div>
          <p className="text-xs text-slate-400">waiting</p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-1">
        <img
          src={avatarSrc(player.avatarId)}
          className={`h-16 w-16 rounded-full object-cover ring-2 sm:h-20 sm:w-20 xl:h-32 xl:w-32 ${
            player.id === room?.host.id ? "ring-lime-300" : "ring-violet-500"
          }`}
        />
        <p className="max-w-20 break-words text-center text-sm font-semibold">
          {player.displayName}
        </p>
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
    <main className="flex min-h-screen flex-col gap-4 p-4 text-white sm:gap-6 sm:p-6 lg:p-8">
      <div className="flex flex-1 flex-col gap-6 xl:flex-row">
        <div className="flex flex-1 flex-col gap-6">
          <div className="flex items-center gap-3">
            <img src={crownimg} className="h-8 w-8 shrink-0 sm:h-10 sm:w-10" />
            <h1 className="text-xl font-bold sm:text-2xl">
              {host?.displayName}'s lobby
            </h1>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            {isHost &&
              room.isPrivate &&
              (inviteCode ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-violet-500/50 bg-slate-900 px-4 py-2">
                    <div>
                      <p className="text-xs text-slate-300">lobby's code</p>
                      <p className="font-mono text-lg">{inviteCode}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(inviteCode)}
                      className="h-10 rounded-lg border border-slate-700 px-3 text-sm"
                    >
                      copy
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    This code is only shown once. If you refresh, it is lost.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-slate-400">
                  The invite code was only shown at creation and can't be
                  displayed again.
                </p>
              ))}
            <div className="text-left sm:text-right">
              <p className="text-xl font-bold">
                {room?.playersCount} / {room?.maxPlayers} players
              </p>
              <p className="text-sm text-slate-300">
                3 players minimum required to start the game
              </p>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center gap-8 py-6 sm:gap-10">
            <div className="flex w-full flex-wrap justify-center gap-x-6 gap-y-8 sm:gap-x-12">
              {slots.slice(0, 3).map((slot, i) => (
                <Slot key={i} player={slot} />
              ))}
            </div>

            <div className="flex w-full flex-wrap justify-center gap-x-6 gap-y-8 sm:gap-x-12">
              {slots.slice(3).map((slot, i) => (
                <Slot key={i + 3} player={slot} />
              ))}
            </div>
          </div>
        </div>

        <ChatBox roomId={roomId} meId={user.id} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
        <button
          type="button"
          className="h-12 flex-1 rounded-xl border border-red-500/50 font-semibold text-red-400 hover:text-red-50 hover:bg-rose-700"
          onClick={() => room && leaveRoom(room.id)}
        >
          Leave
        </button>
        <button
          type="button"
          disabled={!canStart}
          onClick={startGame}
          className="h-12 flex-1 rounded-xl bg-lime-300 font-semibold text-slate-900 disabled:opacity-40"
        >
          {isHost
            ? starting
              ? "Starting..."
              : "Start game"
            : "Waiting for host"}
        </button>
        {startError && (
          <p className="text-sm text-red-400 sm:self-center">{startError}</p>
        )}
      </div>
    </main>
  );
}
