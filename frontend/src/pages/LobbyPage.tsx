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

export default function LobbyPage() {
  const [room, setRoom] = useState<Room | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const location = useLocation();
  const inviteCode = location.state?.inviteCode;
  const { roomId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  async function leaveRoom(roomId: string) {
    try {
      const response = await fetch(`/api/rooms/${roomId}/leave`, {
        method: "POST",
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to leave room");
      }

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

  function Slot({ player }: { player: RoomPlayer | null }) {
    if (player === null) {
      return (
        <div className="flex w-24 flex-col items-center gap-1">
          <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-slate-600 text-slate-400">
            +
          </div>
          <p className="text-xs text-slate-400">waiting</p>
        </div>
      );
    }
    return (
      <div className="flex w-24 flex-col items-center gap-1">
        {/* <img
        src={player.avatarUrl}
        className={`h-20 w-20 rounded-full bg-slate-400 object-cover ring-2 ${player.isHost ? "ring-lime-300" : "ring-violet-500"}`}
      /> */}
        <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-slate-600 text-slate-400">
          +
        </div>
        <p className="text-sm font-semibold">{player.displayName}</p>
        <p className="text-xs text-lime-300">
          {player.id === room?.host.id ? "host" : ""}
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

  if (!room) return <p>Loading room...</p>;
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
    <main className="flex min-h-screen flex-col gap-6 p-8 text-white">
      <div className="flex flex-1 flex-col gap-6 xl:flex-row">
        <div className="flex flex-1 flex-col gap-6">
          <div className="flex items-center gap-3">
            <img src={crownimg} className="h-10 w-10" />
            <h1 className="text-2xl font-bold">{host?.displayName}'s lobby</h1>
          </div>

          <div className="flex items-center justify-between gap-4 ml-auto text-right">
            {isHost &&
              room.isPrivate &&
              (inviteCode ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-4 rounded-xl border border-violet-500/50 bg-slate-900 px-4 py-2">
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
            <div className="text-right">
              <p className="text-xl font-bold">
                {room?.playersCount} / {room?.maxPlayers} players
              </p>
              <p className="text-sm text-slate-300">
                3 players minimum required to start the game
              </p>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center gap-10">
            <div className="flex justify-center gap-16">
              {slots.slice(0, 3).map((slot, i) => (
                <Slot key={i} player={slot} />
              ))}
            </div>
            <div className="flex justify-center gap-12">
              {slots.slice(3).map((slot, i) => (
                <Slot key={i + 3} player={slot} />
              ))}
            </div>
          </div>
        </div>

        <div className="flex w-full flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 xl:w-1/3">
          <h1 className="font-bold">Room chat</h1>
          <p className="flex-1 text-sm text-slate-300">chat will go here</p>
          <form className="flex gap-2">
            <input
              placeholder="chat here"
              className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3"
            ></input>
            <button className="h-11 rounded-lg bg-violet-500 px-4 font-semibold">
              {" "}
              send
            </button>
          </form>
        </div>
      </div>

      <div className="flex gap-4">
        <button
          type="button"
          className="h-12 flex-1 rounded-xl border border-red-500/50 font-semibold text-red-400 hover:bg-rose-700"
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
        {startError && <p className="text-sm text-red-400">{startError}</p>}
      </div>
    </main>
  );
}
