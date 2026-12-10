import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function RequireAuth() {
  const { user, loading } = useAuth();

  if (loading)
    return <p className="min-h-screen bg-slate-950 p-6 text-white">Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}