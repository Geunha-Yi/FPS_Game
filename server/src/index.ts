import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { GameRoom } from "./gameRoom.js";

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(cors());
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*" },
});

const room = new GameRoom(io);
io.on("connection", (socket) => {
  room.attachSocket(socket);
});
room.start();

httpServer.listen(PORT, () => {
  console.log(`Battle royale server listening on :${PORT}`);
});
