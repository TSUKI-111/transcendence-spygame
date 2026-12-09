import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { avatarSrc } from "../avatars";

type Room = {
  id: string;
  name: string;
  host: { id: number; displayName: string; avatarId: number };
  playersCount: number;
  maxPlayers: number;
  status: string;
  isPrivate: boolean;
  createdAt: string;
};

export default function RoomsPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [state, setState] = useState<"loading" | "error" | "ready">("loading");
  const [input, setInput] = useState<string>("");

  const searchedRooms = rooms.filter(
    (room) =>
      room.name.toLowerCase().includes(input.trim().toLowerCase()) ||
      room.host.displayName.toLowerCase().includes(input.trim().toLowerCase()),
  );

  const navigate = useNavigate();

  async function joinRoom(roomId: string) {
    try {
      const response = await fetch(`/api/rooms/${roomId}/join`, {
        method: "POST",
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to join room");
      }

      navigate(`/lobby/${roomId}`);
    } catch (error) {
      console.error("Join room failed:", error);
    }
  }

  useEffect(() => {
    async function fetchData() {
      try {
        const response = await fetch("/api/rooms");
        if (!response.ok) throw new Error("error fetching");
        setRooms(await response.json());
        setState("ready");
      } catch {
        setState("error");
      }
    }

    fetchData();
  }, []);

  if (state === "loading") return <p>Loading...</p>;
  if (state === "error") return <p>Could not load rooms.</p>;
  if (rooms.length === 0) return <p>No rooms yet.</p>;
  return (
    <main className="flex min-h-screen flex-col gap-4 p-4 text-white sm:p-6 lg:p-8">
      <div>
        <h1 className="text-4xl font-bold sm:text-5xl lg:text-6xl">
          Join a room
        </h1>
        <p className="text-md text-slate-300 mb-4">
          Pick an available room and join the game
        </p>
      </div>

      {/* SEARCH BUTTON  */}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* <div className="flex flex-col"> */}
        <input
          className="w-full rounded border border-violet-500/50 bg-slate-800 p-3 sm:w-[50%] lg:w-[30%]"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search for Room or Host"
        />
        {searchedRooms.length === 0 && (
          <p className="text-red-200 text-center flex items-center">
            ROOM NOT FOUND
          </p>
        )}
        {/* </div> */}
        <button
          onClick={() => navigate("/play")}
          type="button"
          className="group relative h-12 w-full shrink-0 overflow-hidden rounded-md border border-violet-500/50 bg-lime-300 px-6 py-2 font-extrabold text-slate-800 hover:border-violet-500 sm:w-auto"
        >
          <span className="relative z-10 group-hover:text-white ">
            <span className="text-xl font-bold">+</span> Create Room
          </span>
          <span className="absolute inset-0 overflow-hidden rounded-md">
            <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full   rounded-full bg-violet-900 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
          </span>
        </button>
      </div>

      {/* rooms  */}

      <div className="flex flex-col gap-4">
        {searchedRooms.map((room) => (
          <div
            key={room.id}
            className="flex w-full flex-col gap-3 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 sm:flex-row sm:items-center sm:gap-4"
          >
            <img
              src={avatarSrc(room.host.avatarId)}
              className="h-16 w-16 shrink-0 rounded-full border border-slate-500 sm:h-20 sm:w-20"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 ">
                <h2 className="truncate text-xl font-semibold sm:text-2xl">
                  {room.name}
                </h2>
                <p
                  className={
                    room.playersCount === room.maxPlayers
                      ? "border border-red-700/50 bg-red-900 text-red-200 inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-mono font-medium uppercase rounded-full tracking-wider"
                      : " border-lime-300/40 bg-slate-950 text-lime-300 inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-mono font-medium uppercase rounded-full tracking-wider "
                  }
                >
                  <span
                    className={
                      room.playersCount !== room.maxPlayers
                        ? " h-2 w-2 rounded-full bg-lime-300 "
                        : ""
                    }
                  ></span>
                  {room.playersCount === room.maxPlayers ? "closed" : "open"}
                </p>
              </div>
              <p className="text-sm font-semibold text-slate-300 sm:text-base">
                hosted by{" "}
                <span className="text-violet-300">
                  {" "}
                  {room.host.displayName}{" "}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 flex-row items-center justify-between sm:flex-col sm:items-center">
              <p className="text-xl font-bold">
                {room.playersCount} /{" "}
                <span className="text-lime-300"> {room.maxPlayers} </span>
              </p>
              <p className="text-sm text-slate-300">
                {room.maxPlayers - room.playersCount} places left
              </p>
            </div>
            <button
              onClick={() => joinRoom(room.id)}
              type="button"
              className="group relative h-12 w-full shrink-0 overflow-hidden rounded-md border border-violet-500/50 bg-violet-900/40 px-6 py-2 font-extrabold text-white sm:w-auto"
            >
              <span className="relative z-10 group-hover:text-slate-800 ">
                Join Room
              </span>
              <span className="absolute inset-0 overflow-hidden rounded-md">
                <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full  rounded-full bg-lime-300 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
              </span>
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
