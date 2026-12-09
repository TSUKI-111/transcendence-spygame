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
      className="flex flex-col min-h-screen bg-slate-950 text-white bg-cover bg-center bg-no-repeat"
      style={{ backgroundImage: `url(${img})` }}
    >
      <div className="flex justify-between">
        {/* Title 
        
        */}

        <div className="flex w-full items-center justify-between p-6">
          <h1 className="text-5xl ">
            SPY <span className="text-violet-500"> GAME </span>{" "}
          </h1>
          <div className="flex item-center gap-6 text-sm text-slate-300">
            <p className="hover:text-white"> Home </p>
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
          </div>
          <div>
            <button
              id="login"
              onClick={() => navigate("/login")}
              type="button"
              className="group relative w-30 mr-6 mt-2 h-10 overflow-hidden overflow-x-hidden rounded-full bg-gray-500 px-8 py-2 text-neutral-50"
            >
              <span className="relative z-10 group-hover:text-slate-600">LOGIN</span>
              <span className="absolute inset-0 overflow-hidden rounded-md">
                <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
              </span>
            </button>

            <button
              onClick={() => navigate("/register")}
              type="button"
              className="group relative w-30 mt-2 h-10 overflow-hidden overflow-x-hidden rounded-full bg-purple-500 px-8 py-2 text-neutral-50"
            >
              <span className="relative z-10 group-hover:text-slate-600">Register</span>
              <span className="absolute inset-0 overflow-hidden rounded-md">
                <span className="absolute left-0 aspect-square w-full origin-center -translate-x-full rounded-full bg-lime-300 transition-all duration-500 group-hover:-translate-x-0 group-hover:scale-150"></span>
              </span>
            </button>
          </div>
        </div>

        {/* Middle text  */}
      </div>
      <div className="relative max-w-xl">
        <h1 className="text-6xl font-extrabold leading-tight mt-20 mb-8">
          EVERY WORD <br /> CAN MAKE YOU <br />
          <span className="text-lime-400">THE SUSPECT</span>
        </h1>
        <p>A social deduction game where a spy hides amongst you</p>
        <p className="text-purple-400">
          3 to 8 players | 1 spy | fast and intense games
        </p>
      </div>

      {/* BOTTOM BOXES */}

      {/* CLUE BOX  */}

      <div className="grid grid-cols-3 gap-4 m-2 p-3 mt-6 justify-between flex-1 items-end mb-20">
        <div className=" p-5 rounded-2xl bg-slate-900/90 border border-slate-800/80 ">
          <div className="flex ">
            <img src={clue_icn} className="h-20 w-20 mr-3" />
            <div className="flex flex-col mt-2 ml-4">
              <h1 className=" flex font-extrabold text-2xl "> Clues </h1>
              <p> find the secret word</p>
            </div>
          </div>
        </div>

        {/* Discussion box */}

        <div className=" p-5 rounded-2xl bg-slate-900/90 border border-slate-800/80 ">
          <div className="flex">
            <img src={chat_icn} className="h-20 w-20 mr-3" />
            <div className="flex flex-col mt-2 ml-4">
              <h1 className=" flex font-extrabold text-2xl ">Discussion </h1>
              <p> Analyse other players </p>
            </div>
          </div>
        </div>

        {/* vote box */}

        <div className=" p-5 rounded-2xl bg-slate-900/90 border border-slate-800/80 ">
          <div className="flex">
            <img src={vote_icn} className="h-20 w-20 mr-3" />
            <div className="flex flex-col mt-2 ml-4">
              <h1 className=" flex font-extrabold text-2xl "> Vote </h1>
              <p> find the spy before he wins </p>
            </div>
          </div>
        </div>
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
