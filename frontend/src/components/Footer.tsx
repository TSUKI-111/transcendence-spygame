import { useState } from "react";
import { Modal } from "./Modal";
import { HowToPlay } from "./Howtoplay";
import { TermsContent, PrivacyContent } from "./TermsAndCond";

export function Footer() {
  const [openModal, setOpenModal] = useState<"how" | "terms" | "privacy" | null>(null);

  return (
    <>
      <footer className="mt-auto flex flex-col items-center justify-between gap-2 border-t border-slate-800/80 bg-slate-900/70 px-8 py-4 text-sm text-slate-400 xl:flex-row">
        <div className="flex items-center gap-6">
          <button type="button" onClick={() => setOpenModal("how")} className="hover:text-white">
            How to play
          </button>
          <button type="button" onClick={() => setOpenModal("terms")} className="hover:text-white">
            Terms
          </button>
          <button type="button" onClick={() => setOpenModal("privacy")} className="hover:text-white">
            Privacy
          </button>
        </div>
      </footer>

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
    </>
  );
}