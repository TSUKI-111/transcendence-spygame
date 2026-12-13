import type { Message, ChatHistory } from "../types/game";
import { useEffect, useState } from "react";
import { socket } from "../socket";
import type { SubmitEvent } from "react";
import { useRef } from "react";

type Props = {
  roomId: string | undefined;
  meId: number;
  onlineCount?: number;
  stretch?: boolean;
}


export function ChatBox({ roomId, meId, onlineCount, stretch = false }:Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cont, setCont] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLLIElement>(null);

  type chatError = { code: string; message: string };

  useEffect(() => {
    function onMessageReceived(payload: Message) {
      if (payload.roomId !== roomId) return;
      setMessages((prev) => [...prev, payload]);
    }

    function onHistoryReceived(payload: ChatHistory) {
      if (payload.roomId !== roomId) return;
      setMessages(payload.messages);
    }

    function onErrorReceived(payload: chatError) {
      setError(payload.message);
    }
    function loadHistory() {
      socket.emit("chat.get_history", { roomId });
    }

    socket.on("connect", loadHistory);
    socket.on("chat.message", onMessageReceived);
    socket.on("chat.history", onHistoryReceived);
    socket.on("chat.error", onErrorReceived);

    loadHistory();

    return () => {
      socket.off("connect", loadHistory);
      socket.off("chat.message", onMessageReceived);
      socket.off("chat.history", onHistoryReceived);
      socket.off("chat.error", onErrorReceived);
    };
  }, [roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function HandleSent(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = cont.trim();
    if (!text) return;
    setError(null);
    socket.emit("chat.send_message", { roomId, content: text });
    setCont("");
  }

  return (
    <div
      className={`flex h-80 w-full min-w-0 flex-col gap-3 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 xl:w-1/3 ${
        stretch ? "xl:h-full" : "xl:h-[75vh]"
      }`}
    >
      <div className="flex items-center justify-between border-b border-violet-500/20 pb-3">
        <h1 className="font-bold">Room chat</h1>
        {onlineCount !== undefined && (
          <span className="flex items-center gap-1.5 rounded-full border border-lime-300/40 px-2.5 py-0.5 font-mono text-[10px] uppercase text-lime-300">
            <span className="h-1.5 w-1.5 rounded-full bg-lime-300" />
            {onlineCount} online
          </span>
        )}
      </div>

      <ul className="flex h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {messages.map((msg) => {
          const mine = msg.userId === meId;
          return (
            <li
              key={msg.id}
              className={`flex max-w-[85%] min-w-0 flex-col gap-1 rounded-lg border px-3 py-2 text-sm ${
                mine
                  ? "self-end border-violet-500/50 bg-violet-800/40"
                  : "self-start border-slate-800 bg-slate-950/60"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span
                  className={`font-semibold ${mine ? "text-lime-300" : "text-violet-300"}`}
                >
                  {msg.displayName}
                  {mine && " (you)"}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p className="break-words">{msg.content}</p>
            </li>
          );
        })}
        <li ref={bottomRef} />
      </ul>

      <form onSubmit={(e) => HandleSent(e)} className="flex gap-2">
        <input
          value={cont}
          onChange={(e) => setCont(e.target.value)}
          maxLength={300}
          required
          placeholder="Message squad..."
          className="h-11 min-w-0 flex-1 rounded-lg border border-violet-500/40 bg-slate-950 px-3 text-sm focus:border-lime-300 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send message"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-lime-300 font-bold text-slate-900 hover:opacity-90"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M4 4l16 8-16 8 3-8-3-8zM7 12h13" />
          </svg>
        </button>
      </form>
      {error && <p className="break-words text-sm text-red-400">{error}</p>}
    </div>
  );
}
