import { NavLink, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SubmitEvent } from "react";
import regimg from "../assets/register-agent.png";
import userimg from "../assets/icons/user.png";
import mailimg from "../assets/icons/email.png";
import passimg from "../assets/icons/password.png";
import {AVATARS} from "../avatars.ts"

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [displayname, setDisplayname] = useState("");
  const [email, setMail] = useState("");
  const [pass1, setPass1] = useState("");
  const [pass2, setPass2] = useState("");
  const [error, setError] = useState("");
  const [avatarId, setAvatarId] = useState(1);
  const { user, loading } = useAuth();

  const navigate = useNavigate();

  async function Handlesubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    if (pass1 !== pass2) {
      setError("Passwords do not match");
      return;
    }

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          username,
          displayName: displayname,
          email,
          password: pass1,
          avatarId,
        }),
      });

      if (response.status === 201) {
        navigate("/login");
        return;
      }

      const data = await response.json();
      if (response.status === 409) {
        setError("Username or email already used");
      } else {
        setError(
          Array.isArray(data.message) ? data.message.join(", ") : data.message,
        );
      }
    } catch {
      setError("Could not reach the server");
    }
  }

  
  if (loading) return <div>Loading...</div>;
  if (user) return <Navigate to="/play" replace />;

  return (
    <div className="flex min-h-screen bg-slate-950 text-white">
      {/* left side panel — large screens only */}
      <div
        className="hidden flex-col justify-between bg-slate-950 bg-cover bg-center bg-no-repeat p-8 lg:flex lg:w-1/2 xl:p-12"
        style={{ backgroundImage: `url(${regimg})` }}
      >
        <h1 className="text-4xl">
          SPY <span className="text-violet-500">GAME</span>
        </h1>
        <div className="flex max-w-xl flex-col">
          <h1 className="mb-6 text-5xl font-extrabold leading-tight xl:text-6xl">
            JOIN <br />
            <span className="text-lime-400">THE AGENCY</span>
          </h1>
          <p className="text-purple-200">Strangers today.</p>
          <p className="text-purple-200">May become allies tomorrow.</p>
        </div>
      </div>

      {/* register form */}
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
        <h1 className="mb-6 text-3xl lg:hidden">
          SPY <span className="text-violet-500">GAME</span>
        </h1>

        <div className="flex w-full max-w-md flex-col rounded-xl border border-slate-700 p-6 shadow-lg sm:p-10">
          <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">
            Create an account
          </h2>
          <p className="mb-4 text-gray-400">
            Join the agency to show your skills
          </p>

          <form
            onSubmit={(e) => Handlesubmit(e)}
            className="flex flex-col gap-3"
          >
            <div className="flex items-center gap-2 rounded border border-slate-700 bg-slate-900 p-2">
              <img src={userimg} className="h-6 w-6 shrink-0" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                className="w-full bg-transparent outline-none"
              />
            </div>
            <div className="flex items-center gap-2 rounded border border-slate-700 bg-slate-900 p-2">
              <img src={userimg} className="h-6 w-6 shrink-0" />
              <input
                type="text"
                value={displayname}
                onChange={(e) => setDisplayname(e.target.value)}
                placeholder="displayname"
                className="w-full bg-transparent outline-none"
              />
            </div>
            <div className="flex items-center gap-2 rounded border border-slate-700 bg-slate-900 p-2">
              <img src={mailimg} className="h-6 w-6 shrink-0" />
              <input
                type="email"
                value={email}
                onChange={(e) => setMail(e.target.value)}
                placeholder="email address"
                className="w-full bg-transparent outline-none"
              />
            </div>
            <div
              className={`flex items-center gap-2 rounded border bg-slate-900 p-2 ${error ? "border-red-500" : "border-slate-700"}`}
            >
              <img src={passimg} className="h-6 w-6 shrink-0" />
              <input
                type="password"
                value={pass1}
                onChange={(e) => setPass1(e.target.value)}
                placeholder="password"
                className="w-full bg-transparent outline-none"
              />
            </div>
            <div
              className={`flex items-center gap-2 rounded border bg-slate-900 p-2 ${error ? "border-red-500" : "border-slate-700"}`}
            >
              <img src={passimg} className="h-6 w-6 shrink-0" />
              <input
                type="password"
                value={pass2}
                onChange={(e) => setPass2(e.target.value)}
                placeholder="confirm password"
                className="w-full bg-transparent outline-none"
              />
            </div>

            {error && <p className="text-sm text-red-400">{error}</p>}

            <p className="mt-2 text-sm text-slate-300">Choose your avatar</p>
            <div className="grid grid-cols-4 justify-items-center gap-3">
              {Object.entries(AVATARS).map(([id, src]) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => setAvatarId(Number(id))}
                  className={`rounded-full ring-2 ${avatarId === Number(id) ? "ring-violet-500" : "ring-slate-600"}`}
                >
                  <img
                    src={src}
                    className="h-12 w-12 rounded-full object-cover sm:h-14 sm:w-14"
                  />
                </button>
              ))}
            </div>

            <button
              type="submit"
              className="mt-2 flex h-12 w-full items-center justify-center rounded-xl border border-slate-900 bg-violet-500 font-semibold shadow-lg"
            >
              CREATE ACCOUNT
            </button>

            <div className="mt-4 h-0.5 w-full bg-slate-600" />
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <p>Already registered?</p>
              <NavLink className="text-violet-500" to="/login">
                login here !
              </NavLink>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
