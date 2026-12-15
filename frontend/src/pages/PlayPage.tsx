import { useEffect, useState } from "react";
import type { SubmitEvent } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getCurrentRoom, clearCurrentRoom } from "../currentRoom";
import type { Room } from "../types/game";
import img from "../assets/headquart.webp";
import friendsimg from "../assets/icons/friends.png";
import join_icon from "../assets/icons/join_room_icon2.png";

export default function RoomsPage() {
  const navigate = useNavigate();
  const [roomName, setRoomName] = useState("");
  const [players, setPlayers] = useState(6);
  const [code, setCode] = useState("");
  const [isprivate, setIsprivate] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const { user } = useAuth();
  const [rejoinPath, setRejoinPath] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const saved = getCurrentRoom(user.id);
    if (!saved) return;
    fetch(`/api/rooms/${saved.roomId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((room: Room | null) => {
        if (room && room.players.some((p) => p.id === user.id)) {
          setRejoinPath(saved.path);
        } else {
          clearCurrentRoom(user.id);
        }
      })
      .catch(() => {});
  }, [user]);

  const handlecheck = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checkedValue = e.target.checked;

    setIsprivate(checkedValue);
  };

  async function handleCreate(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: roomName,
          maxPlayers: players,
          is_private: isprivate,
        }),
      });
      if (!res.ok) {
        if (res.status === 400) setCreateError("Room name must be 3 to 30 characters");
        if (res.status === 409) {
          setCreateError("You are already in an active room");
        } else if (res.status !== 400) {
          setCreateError("Could not create the room");
        }
        return;
      }
      const room = await res.json();
      navigate(`/lobby/${room.room.id}`, {
        state: { inviteCode: room.inviteCode },
      });
    } catch {
      setCreateError("Could not reach the server");
    }
  }

  async function handleJoin(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const inviteCode = code.trim().toUpperCase();
    if (inviteCode === "") return;
    setJoinError(null);
    try {
      const res = await fetch("/api/rooms/join-by-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to join room");
      }
      const room = await res.json();
      navigate(`/lobby/${room.id}`);
    } catch (error) {
      setJoinError((error as Error).message);
    }
  }

  return (
    <main
      className="relative isolate flex-1 flex flex-col bg-cover bg-center bg-no-repeat text-white px-4 py-8 sm:px-6 "
      style={{ backgroundImage: `url(${img})` }}
    >
      <div className="absolute inset-0 bg-slate-950/80" />
      <div className="relative z-10">
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-center">
          Create or Join a room
        </h1>

        <p className="mt-2 text-center text-sm sm:text-md font-extrabold">
          Gather your teammates. Only one of you will be a spy !
        </p>
        <div className="mx-auto flex  w-full max-w-5xl flex-col gap-6 px-0 py-8 xl:mt-40">

          <div className="grid w-full grid-cols-1 items-stretch gap-6 xl:grid-cols-2">
            <form
              onSubmit={handleCreate}
              className="flex w-full max-w-xl flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950/95 to-slate-900/95 p-5 sm:p-8"
            >
              <div className="flex items-center gap-4">
                <div className="border border-violet-800 bg-violet-800 h-15 w-15 shrink-0 sm:h-20 sm:w-20 rounded-full ">
                  <img className="" src={friendsimg} />
                </div>
                <div className="">
                  <h1 className="text-2xl sm:text-3xl font-extrabold">
                    Create Room
                  </h1>
                  <h2 className="flex text-sm text-slate-300">
                    {" "}
                    share the code with your friends
                  </h2>
                </div>
                {rejoinPath && (
                  <button
                    type="button"
                    onClick={() => navigate(rejoinPath)}
                    className="ml-auto shrink-0 rounded-full border border-lime-300/60 px-4 py-2 text-sm font-semibold text-lime-300 hover:bg-lime-300 hover:text-slate-900"
                  >
                    Rejoin room
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex flex-1 flex-col gap-1 min-w-0">
                  <label className="text-sm  text-violet-300">Room Name</label>
                  <input
                    name="roomName"
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    required
                    minLength={3}
                    maxLength={30}
                    className="h-11 rounded-lg border bg-slate-950 border-violet-500/40 focus:border-lime-300 focus:ring-1 focus:ring-lime-300 px-3"
                  ></input>
                </div>

                <select
                  value={players}
                  onChange={(e) => setPlayers(Number(e.target.value))}
                  className="h-11 w-full self-end rounded-lg border border-slate-700 bg-slate-900 px-3 sm:w-auto"
                >
                  {Array.from({ length: 6 }, (_, i) => (
                    <option className="bg-slate-800" key={i + 1} value={i + 3}>
                      {i + 3} players
                    </option>
                  ))}
                </select>
              </div>
              {createError && (
                <p className="text-sm text-red-300">{createError}</p>
              )}
              <div className="border-t border-violet-500/20"></div>

              <div className="flex flex-1 items-center justify-between gap-2">
                <p className="text-sm text-slate-300">
                  Between 3 and 8 players
                </p>

                <label className="flex shrink-0 items-center gap-2 text-sm text-violet-300">
                  Private?
                  <input
                    name="isPrivate"
                    type="checkbox"
                    className="h-4 w-4"
                    checked={isprivate}
                    onChange={handlecheck}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="group relative mt-2 h-12 overflow-hidden hover:text-black overflow-x-hidden rounded-full bg-violet-800 px-8 py-2 text-white"
              >
                <span className="relative z-10">Create Room</span>
                <span className="absolute inset-0 overflow-hidden rounded-full">
                  <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
                </span>
              </button>
            </form>


            <form
              onSubmit={handleJoin}
              className="flex w-full max-w-xl  flex-col gap-4 rounded-2xl border border-lime-300/50 bg-linear-to-b from-indigo-950/95 to-slate-900/95 p-5 sm:p-8"
            >
              <div className="flex items-center gap-4">
                <div className="border border-lime-300/50 bg-linear-to-b from-indigo-950/95 to-slate-900/95 h-15 w-15 shrink-0 sm:h-20 sm:w-20 rounded-full ">
                  <img className="w-[80%] h-[80%] mt-1.5" src={join_icon} />
                </div>
                <div className="">
                  <h1 className="text-2xl sm:text-3xl font-extrabold">
                    Join room
                  </h1>
                  <h2 className="flex justify-center text-sm text-slate-300">
                    enter the code to join a room
                  </h2>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-violet-300 text-sm">
                  Room Invite Code
                </label>
                <input
                  name="inviteCode"
                  autoComplete="off"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  maxLength={8}
                  pattern="[A-HJ-NP-Za-hj-np-z2-9]{8}"
                  title="8 characters, as shown in the invite code"
                  className="h-11 rounded-lg border bg-slate-950 border-violet-500/40 focus:border-lime-300 focus:ring-1 focus:ring-lime-300 px-3"
                ></input>
              </div>
              {joinError && <p className="text-sm text-red-300">{joinError}</p>}
              <div className="border-t border-violet-500/20"></div>
              <div className="flex flex-row justify-between">
                <p className="text-sm"> No code ?</p>
                <NavLink
                  key="rooms"
                  to={"/rooms"}
                  className="text-sm text-lime-300 font-semibold"
                >
                  View Rooms
                </NavLink>
              </div>

              <button
                type="submit"
                className="group relative mt-2 h-12  overflow-hidden overflow-x-hidden hover:text-white rounded-full bg-lime-300 px-8 py-2 text-slate-900"
              >
                <span className="relative z-10 ">Join room</span>
                <span className="absolute inset-0 overflow-hidden rounded ">
                  <span className="absolute left-0 aspect-square w-full  origin-center -translate-x-full rounded-full bg-violet-800 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
