import { NavLink, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SubmitEvent } from "react";
import regimg from "../assets/register-agent.png";
import userimg from "../assets/icons/user.png";
import mailimg from "../assets/icons/email.png";
import passimg from "../assets/icons/password.png";
import {AVATARS} from "../avatars.ts"
import { Footer } from "../components/Footer";

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [displayname, setDisplayname] = useState("");
  const [email, setMail] = useState("");
  const [pass1, setPass1] = useState("");
  const [pass2, setPass2] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [avatarId, setAvatarId] = useState(1);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const { user, loading } = useAuth();

  const navigate = useNavigate();

  useEffect(() => {
    if (!avatarPreview) return;
    return () => URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Avatar must be a JPEG, PNG or WebP image");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Avatar must not exceed 2 MB");
      return;
    }
    setError("");
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function Handlesubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();

    if (pass1 !== pass2) {
      setError("Passwords do not match");
      return;
    }

    setSending(true);
    try {
      let body: BodyInit;
      let headers: HeadersInit | undefined;
      if (avatarFile) {
        const form = new FormData();
        form.append("username", username);
        form.append("displayName", displayname);
        form.append("email", email);
        form.append("password", pass1);
        form.append("avatar", avatarFile);
        body = form;
      } else {
        headers = { "Content-type": "application/json" };
        body = JSON.stringify({
          username,
          displayName: displayname,
          email,
          password: pass1,
          avatarId,
        });
      }

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers,
        credentials: "same-origin",
        body,
      });

      if (response.status === 201) {
        navigate("/login");
        return;
      }

      const data = await response.json();
      if (response.status === 429) {
        setError("Too many attempts. Wait a minute and try again.");
      } else {
        setError(
          Array.isArray(data.message) ? data.message.join(", ") : data.message,
        );
      }
    } catch {
      setError("Could not reach the server");
    } finally {
      setSending(false);
    }
  }

  
  if (loading) return <div>Loading...</div>;
  if (user) return <Navigate to="/play" replace />;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-white">
      <div className="flex flex-1">
        <div
          className="hidden flex-col justify-between bg-slate-950 bg-cover bg-top bg-no-repeat p-8 lg:flex lg:w-1/2 xl:p-12"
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

        <div className="flex flex-1 flex-col items-center justify-center px-4 py-8">
          <h1 className="mb-6 text-3xl lg:hidden">
            SPY <span className="text-violet-500">GAME</span>
          </h1>

          <div className="flex w-full max-w-md flex-col rounded-xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6 shadow-lg sm:p-10">
            <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">
              Create an account
            </h2>
            <p className="mb-4 text-slate-300">
              Join the agency to show your skills
            </p>

            <form
              onSubmit={(e) => Handlesubmit(e)}
              className="flex flex-col gap-3"
            >
              <div className="flex items-center gap-2 rounded border border-violet-500/40 bg-slate-950 p-2 focus-within:border-lime-300">
                <img src={userimg} className="h-6 w-6 shrink-0" />
                <input
                  name="username"
                  autoComplete="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  required
                  minLength={3}
                  maxLength={30}
                  pattern="[a-zA-Z0-9_]+"
                  title="Letters, numbers and underscores only"
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <div className="flex items-center gap-2 rounded border border-violet-500/40 bg-slate-950 p-2 focus-within:border-lime-300">
                <img src={userimg} className="h-6 w-6 shrink-0" />
                <input
                  name="displayName"
                  type="text"
                  value={displayname}
                  onChange={(e) => setDisplayname(e.target.value)}
                  placeholder="displayname"
                  required
                  minLength={3}
                  maxLength={20}
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <div className="flex items-center gap-2 rounded border border-violet-500/40 bg-slate-950 p-2 focus-within:border-lime-300">
                <img src={mailimg} className="h-6 w-6 shrink-0" />
                <input
                  name="email"
                  autoComplete="email"
                  type="email"
                  value={email}
                  onChange={(e) => setMail(e.target.value)}
                  placeholder="email address"
                  required
                  maxLength={254}
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <div
                className={`flex items-center gap-2 rounded border bg-slate-950 p-2 ${error ? "border-red-500" : "border-violet-500/40 focus-within:border-lime-300"}`}
              >
                <img src={passimg} className="h-6 w-6 shrink-0" />
                <input
                  name="password"
                  autoComplete="new-password"
                  type="password"
                  value={pass1}
                  onChange={(e) => setPass1(e.target.value)}
                  placeholder="password"
                  required
                  minLength={8}
                  maxLength={128}
                  className="w-full bg-transparent outline-none"
                />
              </div>
              <p className="text-sm text-slate-300">At least 8 characters, with an uppercase letter, a digit and a special character</p>
              <div
                className={`flex items-center gap-2 rounded border bg-slate-950 p-2 ${error ? "border-red-500" : "border-violet-500/40 focus-within:border-lime-300"}`}
              >
                <img src={passimg} className="h-6 w-6 shrink-0" />
                <input
                  name="confirmPassword"
                  autoComplete="new-password"
                  type="password"
                  value={pass2}
                  onChange={(e) => setPass2(e.target.value)}
                  placeholder="confirm password"
                  required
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
                    onClick={() => {
                      setAvatarId(Number(id));
                      setAvatarFile(null);
                      setAvatarPreview(null);
                    }}
                    className={`rounded-full ring-2 ${!avatarFile && avatarId === Number(id) ? "ring-lime-300" : "ring-violet-500/40"}`}
                  >
                    <img
                      src={src}
                      className="h-12 w-12 rounded-full object-cover sm:h-14 sm:w-14"
                    />
                  </button>
                ))}
                <label
                  className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-slate-950 text-2xl font-bold text-violet-300 sm:h-14 sm:w-14 ${
                    avatarPreview
                      ? "ring-2 ring-lime-300"
                      : "border-2 border-dashed border-violet-500/60 hover:border-lime-300"
                  }`}
                >
                  {avatarPreview ? (
                    <img
                      src={avatarPreview}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    "+"
                  )}
                  <input
                    name="avatar"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleFile}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={sending}
                className="mt-2 flex h-12 w-full items-center justify-center rounded-xl border border-slate-900 bg-lime-300 font-extrabold text-slate-900 shadow-lg hover:opacity-90 disabled:opacity-40"
              >
                {sending ? "CREATING..." : "CREATE ACCOUNT"}
              </button>

              <div className="mt-4 h-0.5 w-full bg-slate-600" />
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <p>Already registered?</p>
                <NavLink className="text-violet-300 hover:text-lime-300" to="/login">
                  login here !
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
