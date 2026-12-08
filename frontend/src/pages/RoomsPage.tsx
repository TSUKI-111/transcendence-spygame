import { useEffect, useState } from "react";
import img from "../assets/headquart.webp";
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
    <main className="flex flex-col gap-4 p-8 text-white">
      <div>
        <h1 className="text-6xl font-bold">Join a room</h1>
        <p className="text-md text-slate-300 mb-4">
          Pick an available room and join the game
        </p>
      </div>

      {/* SEARCH BUTTON  */}

      <div className="flex justify-between">
        {/* <div className="flex flex-col"> */}
        <input
          className="border border-violet-500/50 rounded w-[30%] p-3 bg-slate-800 "
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search for Room or Host"
        />
        {searchedRooms.length === 0 && (
          <p className="text-red-200 text-center flex items-center">ROOM NOT FOUND</p>
        )}
        {/* </div> */}
        <button
              onClick={() => navigate("/play")}
              type="button"
              className="group relative h-12 overflow-hidden text-slate-800 font-extrabold text-md overflow-x-hidden hover:border-violet-500 border rounded-md bg-lime-300 text-black border-violet-500/50 px-8 py-2 text-black"
            >
              <span className="relative z-10 group-hover:text-white ">
              <span className="text-xl font-bold">+</span>  Create Room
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
            className="flex items-center w-full gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4"
          >
            <img
              src={avatarSrc(room.host.avatarId)}
              className=" rounded-full border border-slate-500 h-20 w-20 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 ">
                <h2 className="truncate  font-semibold text-2xl ">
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
              <p className="text-sm text-slate-300 font-semibold text-xl ">
                hosted by{" "}
                <span className="text-violet-300">
                  {" "}
                  {room.host.displayName}{" "}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-center">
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
              className="group relative h-12 overflow-hidden text-slate-800 font-extrabold text-md overflow-x-hidden border rounded-md bg-violet-900/40 border-violet-500/50 px-8 py-2 text-white"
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
