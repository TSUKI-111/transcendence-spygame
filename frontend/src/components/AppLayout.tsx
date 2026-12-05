import { NavLink, Outlet } from "react-router-dom";
import roomsimg from "../assets/icons/rooms.png";
import playimg from "../assets/icons/crown.png";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useLocation } from "react-router-dom";
import friendsimg from  "../assets/icons/friends.png"
import userimg from "../assets/icons/user.png"
import { useEffect } from "react";
import { socket } from "../socket";


const links = [
  { to: "/play", label: "Play", img: roomsimg },
  { to: "/rooms", label: "Rooms", img: playimg },
  { to: "/friends", label: "Friends", img: friendsimg },
  { to: "/profile", label: "Profile", img: userimg},
];

export default function AppLayout() {
  const { user, logout } = useAuth();

  useEffect(() => {
  if (user && !socket.connected) socket.connect();
}, [user]);

  const navigate = useNavigate();
  const location = useLocation();
  const isInLobby =
  location.pathname.startsWith("/lobby/") ||
  location.pathname.includes("/game/");

  async function handleLogout() {
    socket.disconnect();
    await logout();
    navigate("/login");
  }

  return (
    <div className="flex min-h-screen bg-slate-950 text-white">
      <aside className="flex w-56 flex-col border-r border-slate-900 bg-slate-950 p-4">
        <h1 className="text-4xl">
          SPY <span className="text-violet-500"> GAME </span>{" "}
        </h1>
        <h1>{user?.displayName}</h1>
        <nav className="flex flex-1 flex-col gap-1 mt-10">
          {links.map((link) => (
            <div key={link.to} className="flex flex-row items-center">
              <img src={link.img} className="h-6 w-6" />
              <NavLink
                to={link.to}
                end
                onClick={(e) => {
                  if (isInLobby) e.preventDefault();
                }}
                className={({ isActive }) =>
                  "rounded-lg px-3 py-2 my-1 w-full ml-1 " +
                  (isActive
                    ? "bg-blue-600"
                    : "text-slate-300 hover:bg-slate-800")
                }
              >
                {link.label}
              </NavLink>
            </div>
          ))}
        </nav>
        <button
          onClick={handleLogout}
          className="rounded-lg px-3 py-2 text-left text-slate-300 bg-fuchsia-900 hover:bg-rose-800"
        >
          Logout
        </button>
      </aside>
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
