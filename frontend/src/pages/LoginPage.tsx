import { useState } from "react";
import { NavLink, Navigate } from "react-router-dom";
import type { SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
import loginimg from "../assets/login-agent.png";
import mailimg from "../assets/icons/email.png";
import passimg from "../assets/icons/password.png";
import { useAuth } from "../context/AuthContext";
import { Footer } from "../components/Footer";

export default function LoginPage() {
  const [email, setMail] = useState("");
  const [password, setPass] = useState("");
  const [errMsg, setErrorMsg] = useState("");

  const { user, loading, loadUser } = useAuth();

  const navigate = useNavigate();
  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });
      if (res.status === 200) {
        await loadUser();
        navigate("/play");
        return;
      }
      const data = await res.json();
      if (res.status === 401) {
        setErrorMsg("Incorrect email or password");
      } else if (res.status === 429) {
        setErrorMsg("Too many attempts. Wait a minute and try again.");
      } else {
        setErrorMsg(
          Array.isArray(data.message) ? data.message.join(", ") : data.message,
        );
      }
    } catch {
      setErrorMsg("Could not reach the server");
    }
  }


  if (loading) return <div>Loading...</div>;
  if (user) return <Navigate to="/play" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-white">
      <div className="flex flex-1">
        <div
          className="hidden flex-col justify-between bg-slate-950 bg-cover bg-top bg-no-repeat p-8 lg:flex lg:w-1/2 xl:p-12"
          style={{ backgroundImage: `url(${loginimg})` }}
        >
          <h1 className="text-4xl">
            SPY <span className="text-violet-500">GAME</span>
          </h1>
          <div className="flex max-w-xl flex-col">
            <h1 className="mb-6 text-5xl font-extrabold leading-tight xl:text-6xl">
              OBSERVE
              <br /> DISCUSS <br />
              <span className="text-lime-400">UNMASK</span>
            </h1>
            <p>A social deduction game where a spy hides amongst you</p>
            <p className="text-purple-400">
              3 to 8 players | 1 spy | fast and intense games
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <h1 className="mb-6 text-3xl lg:hidden">
            SPY <span className="text-violet-500">GAME</span>
          </h1>

          <div className="flex w-full max-w-md flex-col rounded-xl border border-slate-700 p-6 shadow-lg sm:p-10">
            <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">
              Welcome back!
            </h2>
            <p className="mb-4 text-gray-400">
              Reconnect to continue the investigation.
            </p>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div
                className={`flex items-center gap-2 rounded border bg-slate-900 p-2 ${errMsg ? "border-red-500" : "border-slate-700"}`}
              >
                <img src={mailimg} className="h-6 w-6 shrink-0" />
                <input
                  name="email"
                  autoComplete="email"
                  type="email"
                  placeholder="Email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setMail(e.target.value)}
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <div
                className={`flex items-center gap-2 rounded border bg-slate-900 p-2 ${errMsg ? "border-red-500" : "border-slate-700"}`}
              >
                <img src={passimg} className="h-6 w-6 shrink-0" />
                <input
                  name="password"
                  autoComplete="current-password"
                  type="password"
                  placeholder="Password"
                  required
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPass(e.target.value)}
                  className="w-full bg-transparent outline-none"
                />
              </div>

              {errMsg && <p className="text-sm text-red-400">{errMsg}</p>}

              <button
                type="submit"
                className="mt-2 flex h-12 w-full items-center justify-center rounded-xl border border-slate-900 bg-violet-500 font-semibold shadow-lg"
              >
                LOGIN
              </button>

              <div className="mt-4 h-0.5 w-full bg-slate-600" />
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <p>Not registered yet?</p>
                <NavLink className="text-violet-500" to="/register">
                  register here !
                </NavLink>
              </div>
            </form>
          </div>
        </div>
      </div>
      <Footer />
    </div>
  );
}
