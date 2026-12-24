import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { Server as SocketIOServer } from "socket.io";
import { PLAYERS, RULES, TEAMS } from "./config.js";
import { AuctionEngine } from "./engine/auctionEngine.js";
import { buildAuditCsv, buildSquadsCsv } from "./engine/exports.js";
import { registerSocketHandlers } from "./sockets/handlers.js";
import { RoomRepository } from "./store/repository.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);
const CLIENT_DIST = path.resolve(__dirname, "../../client/dist");

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "2mb" }));

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
  pingInterval: 10000,
  pingTimeout: 8000,
});

const repository = new RoomRepository();
await repository.init();

const engine = new AuctionEngine({
  repository,
  players: PLAYERS,
  teams: TEAMS,
  rules: RULES,
  onRoomUpdate: (roomId, snapshot) => {
    io.to(roomId).emit("room_state", snapshot);
  },
  onRoomEvent: (roomId, eventName, payload) => {
    io.to(roomId).emit(eventName, payload);
  },
});
engine.bootstrap();

registerSocketHandlers(io, engine);

// --- REST API ---
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    uptime: process.uptime(),
    playersLoaded: PLAYERS.length,
    teamsLoaded: TEAMS.length,
    activeRooms: repository.getAll().length,
  });
});

app.get("/api/meta", (_req, res) => {
  res.json({
    rules: RULES,
    teams: TEAMS,
    players: PLAYERS,
  });
});

app.get("/api/rooms", (_req, res) => {
  res.json({ rooms: engine.listPublicRooms() });
});

app.post("/api/rooms", (req, res) => {
  try {
    const created = engine.createRoom(req.body || {});
    res.status(201).json({ ok: true, ...created });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get("/api/rooms/:roomId", (req, res) => {
  const room = engine.getRoom(req.params.roomId);
  if (!room) return res.status(404).json({ ok: false, error: "Room not found." });
  res.json({ ok: true, room: engine.serializePublicRoom(room) });
});

app.post("/api/rooms/:roomId/verify-admin", (req, res) => {
  const room = engine.getRoom(req.params.roomId);
  if (!room) return res.status(404).json({ ok: false, error: "Room not found." });
  const ok = engine.verifyAdmin(room, req.body?.adminToken);
  res.json({ ok });
});

app.get("/api/rooms/:roomId/export/squads.csv", (req, res) => {
  const room = engine.getRoom(req.params.roomId);
  if (!room) return res.status(404).send("Room not found");
  const csv = buildSquadsCsv(room, engine.playerById);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${room.roomId}-squads.csv"`);
  res.send(csv);
});

app.get("/api/rooms/:roomId/export/audit.csv", (req, res) => {
  const room = engine.getRoom(req.params.roomId);
  if (!room) return res.status(404).send("Room not found");
  const csv = buildAuditCsv(room, engine.playerById);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${room.roomId}-audit-log.csv"`);
  res.send(csv);
});

app.get("/api/rooms/:roomId/results", (req, res) => {
  const room = engine.getRoom(req.params.roomId);
  if (!room) return res.status(404).json({ ok: false, error: "Room not found." });
  res.json({ ok: true, results: room.results });
});

// Serve built React app in production
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) return next();
    res.sendFile(path.join(CLIENT_DIST, "index.html"));
  });
}

server.listen(PORT, () => {
  console.log(`[server] IPL Auction Engine listening on http://localhost:${PORT}`);
  console.log(`[server] Loaded ${PLAYERS.length} players and ${TEAMS.length} franchises.`);
});

const shutdown = async () => {
  engine.shutdown();
  await repository.flush();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
