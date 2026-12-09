import { useState } from "react";
import type { SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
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

  const handlecheck = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checkedValue = e.target.checked;

    setIsprivate(checkedValue);
  };

  async function handleCreate(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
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
      if (!res.ok) throw new Error("error fetching");
      const room = await res.json();
      navigate(`/lobby/${room.room.id}`, {
        state: { inviteCode: room.inviteCode },
      });
    } catch {
      console.log("error hee later");
    }
    console.log({ roomName, players });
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
      className="min-h-screen flex flex-col bg-cover bg-center bg-no-repeat text-white px-4 py-8 sm:px-6"
      style={{ backgroundImage: `url(${img})` }}
    >
      <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-center">
        Create or Join a room
      </h1>

      <p className="mt-2 text-center text-sm sm:text-md font-extrabold">
        Gather your teammates. Only one of you will be a spy !
      </p>
<div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-0 py-8">
        {/* forms */}

        <div className="flex w-full flex-col items-center gap-8 xl:mt-40 xl:flex-row">
          {/* create form */}
          <form
            onSubmit={handleCreate}
            className="mb-6 flex w-full max-w-xl flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-r from-indigo-950 to-slate-900/90 p-5 sm:p-8"
          >
            <div className="flex items-center gap-4">
              <img className="h-20 w-20 shrink-0 sm:h-30 sm:w-30" src={friendsimg} />
              <div className="">
                <h1 className="text-2xl sm:text-3xl font-extrabold">create room</h1>
                <h2 className="flex text-sm text-slate-300">
                  {" "}
                  share the code with your friends
                </h2>
              </div>
            </div>
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex flex-1 flex-col gap-1 min-w-0">
                <label className="text-sm text-slate-300">Room Name</label>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="h-11 rounded-lg border border-slate-700 bg-slate-900 px-3"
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
            <div className="flex flex-1 flex-row justify-between">
              <p className="text-sm text-slate-300">Between 3 and 8 players </p>
              <div className="flex justify-cend ">
                <label className="flex justify-end ml-4 text-sm text-slate-300">
                  private ?
                  <input
                    type="checkbox"
                    className="mt-0.5 ml-2"
                    checked={isprivate}
                    onChange={handlecheck}
                  ></input>
                </label>
              </div>
            </div>
            <button
              type="submit"
              className="flex h-12 items-center justify-center rounded-xl bg-violet-500 font-semibold"
            >
              click here
            </button>
          </form>

          {/* join form */}

          <form
            onSubmit={handleJoin}
            className="flex w-full max-w-xl flex-col gap-4 rounded-2xl border border-lime-400/60 bg-radial from-[#294029] to-[#1e3026]/90 p-5 sm:p-8"
          >
            <div className="flex items-center gap-4">
              <img src={join_icon} className="h-20 w-20 shrink-0 sm:h-30 sm:w-30" />
              <div className="-col">
                <h1 className="flex text-2xl font-bold sm:text-3xl">Join room</h1>
                <h2 className="flex justify-center text-sm text-slate-300">
                  enter the code to join a room
                </h2>
              </div>
            </div>
            <label> type in the Room code</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-11 rounded-lg border border-slate-600 bg-slate-800 px-3"
            ></input>
            <button
              type="submit"
              className="group relative flex h-12 items-center justify-center overflow-hidden rounded-xl bg-lime-300 px-6 font-semibold text-slate-900 duration-500 shadow-lg"
            >
              <div className="translate-x-0 transition  group-hover:-translate-x-[350%]">
                Join room
              </div>
              <div className="absolute translate-x-[350%] transition group-hover:translate-x-0">
                Join room
              </div>
            </button>
            {joinError && <p className="text-sm text-red-300">{joinError}</p>}
          </form>
        </div>
      </div>
    </main>
  );
}
