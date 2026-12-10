import { useNavigate } from "react-router-dom";
import img from "../assets/detectives-victory.png";
import chat_icn from "../assets/icons/chat_icon.png";
import vote_icn from "../assets/icons/vote_icon.png";
import clue_icn from "../assets/icons/clue_icon.png";
import { TermsContent } from "../components/TermsAndCond";
import { PrivacyContent } from "../components/TermsAndCond";
import { useState } from "react";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { Navigate } from "react-router-dom";

import { HowToPlay } from "../components/Howtoplay";

export default function HomePage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();


  const [openModal, setOpenModal] = useState<
    "how" | "terms" | "privacy" | null
  >(null);
if (loading) {
  return <div>Loading...</div>;
}

if (user) {
  return <Navigate to="/play" replace />;
}



  return (
    <div
      className="flex min-h-screen flex-col bg-slate-950 bg-cover bg-center bg-no-repeat text-white"
      style={{ backgroundImage: `url(${img})` }}
    >
      {/* top bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
        <h1 className="order-1 text-3xl sm:text-5xl">
          SPY <span className="text-violet-500">GAME</span>
        </h1>

        <nav className="order-3 flex w-full items-center justify-center gap-6 text-sm text-slate-300 md:order-2 md:w-auto">
          <p className="hover:text-white">Home</p>
          <button
            type="button"
            onClick={() => setOpenModal("how")}
            className="hover:text-white"
          >
            How to play
          </button>
          <button
            type="button"
            onClick={() => setOpenModal("terms")}
            className="hover:text-white"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => setOpenModal("privacy")}
            className="hover:text-white"
          >
            Privacy
          </button>
        </nav>

        <div className="order-2 flex gap-2 sm:gap-4 md:order-3">
          <button
            id="login"
            onClick={() => navigate("/login")}
            type="button"
            className="group relative h-10 overflow-hidden rounded-full bg-gray-500 px-4 text-sm text-neutral-50 sm:px-8 sm:text-base"
          >
            <span className="relative z-10 group-hover:text-slate-600">
              LOGIN
            </span>
            <span className="absolute inset-0 overflow-hidden rounded-full">
              <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:translate-x-0 group-hover:scale-150"></span>
            </span>
          </button>

          <button
            onClick={() => navigate("/register")}
            type="button"
            className="group relative h-10 overflow-hidden rounded-full bg-purple-500 px-4 text-sm text-neutral-50 sm:px-8 sm:text-base"
          >
            <span className="relative z-10 group-hover:text-slate-600">
              Register
            </span>
            <span className="absolute inset-0 overflow-hidden rounded-full">
              <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:translate-x-0 group-hover:scale-150"></span>
            </span>
          </button>
        </div>
      </header>

      {/* hero */}
      <div className="max-w-xl px-6">
        <h1 className="mt-10 mb-6 text-4xl font-extrabold leading-tight sm:mt-20 sm:mb-8 sm:text-5xl lg:text-6xl">
          EVERY WORD <br /> CAN MAKE YOU <br />
          <span className="text-lime-400">THE SUSPECT</span>
        </h1>
        <p>A social deduction game where a spy hides amongst you</p>
        <p className="text-purple-400">
          3 to 8 players | 1 spy | fast and intense games
        </p>
      </div>

      {/* feature boxes */}
      <div className="mt-8 grid flex-1 grid-cols-1 items-end gap-4 px-6 pb-10 md:grid-cols-3">
        {[
          { icon: clue_icn, title: "Clues", text: "find the secret word" },
          { icon: chat_icn, title: "Discussion", text: "Analyse other players" },
          { icon: vote_icn, title: "Vote", text: "find the spy before he wins" },
        ].map((box) => (
          <div
            key={box.title}
            className="flex items-center gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/90 p-4 sm:p-5"
          >
            <img src={box.icon} className="h-14 w-14 shrink-0 sm:h-20 sm:w-20" />
            <div>
              <h2 className="text-xl font-extrabold sm:text-2xl">
                {box.title}
              </h2>
              <p className="text-sm sm:text-base">{box.text}</p>
            </div>
          </div>
        ))}
      </div>

      {openModal === "how" && (
        <Modal title="How to play" onClose={() => setOpenModal(null)}>
          <HowToPlay />
        </Modal>
      )}
      {openModal === "terms" && (
        <Modal title="Terms of service" onClose={() => setOpenModal(null)}>
          <TermsContent />
        </Modal>
      )}
      {openModal === "privacy" && (
        <Modal title="Privacy policy" onClose={() => setOpenModal(null)}>
          <PrivacyContent />
        </Modal>
      )}
    </div>
  );
}
