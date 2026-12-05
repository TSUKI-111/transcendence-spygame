import type { Message, ChatHistory } from "../types/game";
import { useEffect, useState } from "react";
import { socket } from "../socket";
import type { SubmitEvent } from "react";


export function ChatBox({ roomId }: { roomId: string | undefined }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cont, setCont] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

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


  function HandleSent(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cont) return;
    socket.emit("chat.send_message", { roomId, content: cont });
    setCont("");
  }

  return (
    <div className="flex w-full flex-col gap-4 rounded-2xl border border-violet-500/50 bg-linear-to-b from-indigo-950 to-slate-900 p-4 xl:w-1/3">
      <h1 className="font-bold">Room chat</h1>
      <ul>
        {messages.map((msg) => (
          <div className="flex flex-col">
            <p> {msg.displayName} :</p>
            <p> {msg.content}</p>
          </div>
        ))}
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
        <button type="submit" className="h-11 rounded-lg bg-violet-500 px-4 font-semibold">
          {" "}
          send
        </button>
        {error && <p> error message {error}</p>}
      </form>
    </div>
  );
}
