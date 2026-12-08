import type { Message, ChatHistory } from "../types/game";
import { useEffect, useState } from "react";
import { socket } from "../socket";
import type { SubmitEvent } from "react";
import { useRef } from "react";

type Props = {
  roomId: string | undefined;
  meId: number;
}


export function ChatBox({ roomId, meId }:Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cont, setCont] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLLIElement>(null);

  type chatError = { code: string; message: string };

  useEffect(() => {
    function onMessageReceived(payload: Message) {
      setMessages((prev) => [...prev, payload]);
    }

    function onHistoryReceived(payload: ChatHistory) {
      setMessages(payload.messages);
    }

    function onErrorReceived(payload: chatError) {
      setError(payload.message);
    }
    socket.on("chat.message", onMessageReceived);
    socket.on("chat.history", onHistoryReceived);
    socket.on("chat.error", onErrorReceived);

    socket.emit("chat.get_history", { roomId });

    return () => {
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
    if (!cont) return;
    socket.emit("chat.send_message", { roomId, content: cont });
    setCont("");
  }

  return (
    <div className="flex h-80 w-full min-w-0 flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 xl:h-[75vh] xl:w-1/3">
      <h1 className="font-bold">Room chat</h1>
      <ul className="flex h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {messages.map((msg) => (
          <li key={msg.id} className="flex min-w-0 flex-col break-words">
            <span className={"font-semibold" + (msg.userId === meId ? " text-green-400" : " text-violet-600")}>
              {msg.displayName}:{" "}
            </span>
            {msg.content}
          </li>
        ))}
        <li ref={bottomRef} />
      </ul>
      <form onSubmit={(e) => HandleSent(e)} className="flex gap-2">
        <input
          value={cont}
          onChange={(e) => {
            setCont(e.target.value);
          }}
          placeholder="chat here"
          className="h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3"
        ></input>
        <button
          type="submit"
          className="h-11 shrink-0 rounded-lg bg-violet-500 px-3 font-semibold sm:px-4"
        >
          {" "}
          send
        </button>
      </form>
        {error && <p className="text-sm text-red-400 break-words">{error}</p>}
    </div>
  );
}
