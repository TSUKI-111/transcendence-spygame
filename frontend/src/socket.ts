import { io } from "socket.io-client";

export const socket = io({
  withCredentials: true,
  autoConnect: false,
  transports: ["websocket"],
});

socket.on("connect", () => console.log("socket connected", socket.id));
socket.on("connect_error", (err: Error) => console.log("socket error:", err.message));