import { io } from "socket.io-client";

export const socket = io({
  withCredentials: true,
  autoConnect: false,
  transports: ["websocket"],
});

let retry: ReturnType<typeof setTimeout>;

socket.on("connect_error", () => {
  if (socket.active) return;
  clearTimeout(retry);
  retry = setTimeout(() => socket.connect(), 5000);
});

