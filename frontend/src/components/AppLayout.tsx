import { NavLink, Outlet } from "react-router-dom";
import roomsimg from "../assets/icons/rooms.png";
import playimg from "../assets/icons/crown_white.png";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useLocation } from "react-router-dom";
import friendsimg from "../assets/icons/friends.png";
import userimg from "../assets/icons/user.png";
import { useEffect } from "react";
import { socket } from "../socket";
import { Footer } from "../components/Footer";

const links = [
  { to: "/play", label: "Play", img: roomsimg },
  { to: "/rooms", label: "Rooms", img: playimg },
  { to: "/friends", label: "Friends", img: friendsimg },
  { to: "/profile", label: "Profile", img: userimg },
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
    <div className="flex min-h-screen flex-col md:flex-row bg-slate-950 text-white ">
      <aside className="flex w-full flex-row items-center justify-between border-b border-slate-900 bg-slate-950 p-3 md:w-48 md:flex-col md:items-stretch md:justify-start md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:p-4 lg:w-56">
        <h1 className="text-xs md:text-3xl lg:text-4xl whitespace-nowrap">
          SPY <span className="text-violet-500"> GAME </span>{" "}
        </h1>
        <h1 className="hidden md:flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full ring-2 bg-lime-300 bg-lime-300"></span>
          <span className="truncate">{user?.displayName}</span>
        </h1>
        <p className="hidden md:block truncate font-mono text-xs text-violet-300">@{user?.username}</p>
        <nav className="flex flex-row flex-1 justify-center gap-1 mx-2 md:mx-0 md:mt-10 md:flex-col md:justify-start">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end
              onClick={(e) => {
                if (isInLobby) e.preventDefault();
              }}
              className={({ isActive }) =>
                "flex flex-row items-center justify-center gap-2 rounded-lg px-2 py-2 my-1 text-sm md:justify-start md:gap-3 md:px-3 md:w-full " +
                (isActive
                  ? "bg-violet-800 border border-violet-500/60"
                  : "text-slate-300 hover:bg-violet-500")
              }
            >
              <img src={link.img} className="h-6 w-6" />
              <span className="hidden md:inline">{link.label}</span>
            </NavLink>
          ))}
        </nav>
        <button
          onClick={() => { if (!isInLobby) handleLogout(); }}
          className="shrink-0 rounded-lg px-2 py-2 text-sm text-slate-300 bg-fuchsia-900 hover:bg-rose-800 md:mt-auto md:px-3 md:text-left"
        >
          Logout
        </button>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col">
          <Outlet />
        </div>
        {!isInLobby && <Footer />}
      </main>
    </div>
  );
}
