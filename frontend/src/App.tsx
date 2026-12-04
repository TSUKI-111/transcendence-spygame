import { Routes, Route } from "react-router-dom";
import AuthLayout from "./components/AuthLayout";
import AppLayout from "./components/AppLayout";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import HomePage from "./pages/HomePage";
import RoomsPage from "./pages/RoomsPage";
import LobbyPage from "./pages/LobbyPage";
import GamePage from "./pages/GamePage";
import PlayPage from "./pages/PlayPage";
import RequireAuth from "./components/RequireAuth";
import FriendsPage from "./pages/FriendsPage";
import ProfilePage from "./pages/ProfilePage";

export default function App() {
  return (
    <Routes>
      <Route element={<AuthLayout />}></Route>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
      <Route element={<AppLayout />}>
        <Route path="/play" element={<PlayPage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/lobby/:roomId" element={<LobbyPage />} />
        <Route path="/rooms/:roomId/game/:gameId" element={<GamePage />} />
      </Route>
      </Route>
      <Route path="/" element={<HomePage />} />
    </Routes>
  );
}
