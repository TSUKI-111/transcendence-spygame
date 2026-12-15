import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

type PublicUser = {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarId: number | null;
};

type AuthValue = {
  user: PublicUser | null;
  loading: boolean;
  loadUser: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadUser() {
    const res = await fetch("/api/auth/session", { credentials: "same-origin" });
    if (!res.ok) throw new Error("Server unavailable");

    const data = await res.json();
    setUser(data.user);
    if (data.user) localStorage.setItem("authUser", String(data.user.id));
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    function check() {
      loadUser()
        .then(() => setLoading(false))
        .catch(() => {
          if (!stopped) timer = setTimeout(check, 2000);
        });
    }

    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === "authUser") window.location.reload();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function logout() {
  const res = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  if (res.ok || res.status === 401) {
    setUser(null);
    localStorage.removeItem("authUser");
  }
}

  return (
    <AuthContext.Provider value={{ user, loadUser, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("wrap the app in <AuthProvider>");
  return ctx;
}