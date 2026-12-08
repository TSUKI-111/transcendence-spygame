import type { ReactNode } from "react";

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="flex max-h-[80vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-6 text-white">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">{title}</h1>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-slate-700 px-3 hover:bg-slate-800"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}