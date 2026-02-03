const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const WebSocket = require("ws");

const app = express();
app.use(express.json({ limit: "200kb" }));
app.use(express.static(path.join(__dirname, "public")));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// --- In-memory rooms: no DB, no localStorage ---
/**
 * rooms.get(roomId) => {
 *   secret: string,
 *   createdAt: number,
 *   lastSeen: number,
 *   text: string|null,
 *   clients: Set<WebSocket>
 * }
 */
const rooms = new Map();

const ROOM_TTL_MS = 2 * 60 * 1000;      // 2 minutes
const CLEANUP_EVERY_MS = 15 * 1000;     // 15 sec

function now() { return Date.now(); }

function makeRoomId() {
  // 6 chars URL-safe-ish
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no confusing chars
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}
function makeSecret() {
  return crypto.randomBytes(16).toString("hex"); // 32 chars
}

function createRoom() {
  let roomId;
  do { roomId = makeRoomId(); } while (rooms.has(roomId));
  const secret = makeSecret();
  rooms.set(roomId, {
    secret,
    createdAt: now(),
    lastSeen: now(),
    text: null,
    clients: new Set(),
  });
  return { roomId, secret };
}

function getRoom(roomId) {
  const r = rooms.get(roomId);
  if (!r) return null;
  // expire
  if (now() - r.createdAt > ROOM_TTL_MS) {
    rooms.delete(roomId);
    return null;
  }
  r.lastSeen = now();
  return r;
}

function broadcast(roomId, payloadObj) {
  const r = rooms.get(roomId);
  if (!r) return;
  const msg = JSON.stringify(payloadObj);
  for (const ws of r.clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  }
}

// Create room (PC requests)
app.post("/api/room", (req, res) => {
  const { roomId, secret } = createRoom();
  res.json({ roomId, secret });
});

// Phone pushes text
app.post("/api/push", (req, res) => {
  const { roomId, secret, text } = req.body || {};
  if (!roomId || !secret) return res.status(400).json({ ok: false, error: "missing roomId/secret" });
  const r = getRoom(roomId);
  if (!r) return res.status(404).json({ ok: false, error: "room not found/expired" });
  if (secret !== r.secret) return res.status(403).json({ ok: false, error: "bad secret" });

  const t = (typeof text === "string") ? text : "";
  if (t.length === 0) return res.status(400).json({ ok: false, error: "empty text" });

  r.text = t;

  broadcast(roomId, { type: "text", text: t });

  res.json({ ok: true });

  // Optional: auto-close room shortly after first successful delivery
  // setTimeout(() => rooms.delete(roomId), 30 * 1000);
});

// WebSocket for PC live updates
wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const roomId = url.searchParams.get("roomId");
  const secret = url.searchParams.get("secret");

  if (!roomId || !secret) {
    ws.close(1008, "missing params");
    return;
  }
  const r = getRoom(roomId);
  if (!r || r.secret !== secret) {
    ws.close(1008, "bad room/secret");
    return;
  }

  r.clients.add(ws);

  // If already has text, push immediately
  if (r.text) {
    ws.send(JSON.stringify({ type: "text", text: r.text }));
  }

  ws.on("close", () => {
    const rr = rooms.get(roomId);
    if (rr) rr.clients.delete(ws);
  });
});

// Cleanup expired rooms
setInterval(() => {
  const t = now();
  for (const [roomId, r] of rooms.entries()) {
    if (t - r.createdAt > ROOM_TTL_MS) {
      // Close clients
      for (const ws of r.clients) {
        try { ws.close(1001, "expired"); } catch {}
      }
      rooms.delete(roomId);
    }
  }
}, CLEANUP_EVERY_MS);

const PORT = process.env.PORT || 8888;
server.listen(PORT, () => {
  console.log(`Running: http://localhost:${PORT}`);
});