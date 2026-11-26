import { DurableObject } from "cloudflare:workers";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_TTL_MS = 10 * 60 * 1000;
const VALID_CLASSES = new Set(["knight", "mage", "sniper"]);
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function newRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => CODE_CHARS[byte % CODE_CHARS.length]).join("");
}

function parseMessage(message) {
  if (typeof message !== "string" || message.length > 1024) return null;
  try {
    return JSON.parse(message);
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/rooms" && request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const code = newRoomCode();
        const room = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(code));
        const response = await room.fetch("https://room.internal/claim", {
          method: "POST",
        });
        if (response.status === 201) return jsonResponse({ code }, 201);
      }
      return jsonResponse({ error: "Could not create a room. Try again." }, 503);
    }

    const match = url.pathname.match(/^\/ws\/([A-Z2-9]{8})$/);
    if (match && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const room = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(match[1]));
      return room.fetch(request);
    }

    return jsonResponse({ error: "Not found" }, 404);
  },
};

export class GameRoom extends DurableObject {
  async fetch(request) {
    if (new URL(request.url).pathname === "/claim" && request.method === "POST") {
      const createdAt = await this.ctx.storage.get("createdAt");
      const sockets = this.ctx.getWebSockets();
      if (createdAt && Date.now() - createdAt < ROOM_TTL_MS) {
        return new Response(null, { status: 409 });
      }
      if (sockets.length > 0) return new Response(null, { status: 409 });

      await this.ctx.storage.deleteAll();
      await this.ctx.storage.put("createdAt", Date.now());
      return new Response(null, { status: 201 });
    }

    const createdAt = await this.ctx.storage.get("createdAt");
    if (!createdAt || Date.now() - createdAt >= ROOM_TTL_MS) {
      return new Response("Room not found or expired", { status: 404 });
    }
    if (await this.ctx.storage.get("started")) {
      return new Response("This match has already started", { status: 409 });
    }

    const sockets = this.ctx.getWebSockets();
    if (sockets.length >= 2) return new Response("Room is full", { status: 409 });

    const occupiedSeats = new Set(
      sockets.map((socket) => socket.deserializeAttachment()?.playerIndex),
    );
    const playerIndex = occupiedSeats.has(0) ? 1 : 0;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerIndex, kind: null });
    server.send(JSON.stringify({ type: "welcome", playerIndex }));
    const connectedSockets = this.ctx.getWebSockets();
    this.broadcast({
      type: "lobby",
      players: connectedSockets.length,
      ready: connectedSockets.filter((socket) => socket.deserializeAttachment()?.kind).length,
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, message) {
    const data = parseMessage(message);
    if (!data || typeof data.type !== "string") {
      socket.send(JSON.stringify({ type: "error", message: "Invalid message" }));
      return;
    }

    const attachment = socket.deserializeAttachment();
    if (!attachment) {
      socket.close(1011, "Missing player session");
      return;
    }

    if (data.type === "ready") {
      if (!VALID_CLASSES.has(data.kind)) {
        socket.send(JSON.stringify({ type: "error", message: "Invalid class" }));
        return;
      }
      if (await this.ctx.storage.get("started")) return;
      socket.serializeAttachment({ ...attachment, kind: data.kind });
      const sockets = this.ctx.getWebSockets();
      const readySockets = sockets.filter(
        (item) => VALID_CLASSES.has(item.deserializeAttachment()?.kind),
      );
      this.broadcast({
        type: "lobby",
        players: sockets.length,
        ready: readySockets.length,
      });

      if (sockets.length === 2 && readySockets.length === 2) {
        await this.ctx.storage.put("started", true);
        const classes = [];
        for (const item of readySockets) {
          const player = item.deserializeAttachment();
          classes[player.playerIndex] = player.kind;
        }
        this.broadcast({ type: "game_start", classes });
      }
      return;
    }

    if (data.type === "input") {
      if (!(await this.ctx.storage.get("started")) || (await this.ctx.storage.get("finished"))) {
        return;
      }
      const input = data.input;
      if (
        !input ||
        typeof input !== "object" ||
        ["left", "right", "jump", "attack", "skill"].some(
          (key) => typeof input[key] !== "boolean",
        )
      ) {
        socket.send(JSON.stringify({ type: "error", message: "Invalid input" }));
        return;
      }
      this.broadcast(
        { type: "input", playerIndex: attachment.playerIndex, input },
        socket,
      );
      return;
    }

    if (data.type === "finish") {
      if (!(await this.ctx.storage.get("started"))) return;
      if (data.winner !== null && data.winner !== 0 && data.winner !== 1) {
        socket.send(JSON.stringify({ type: "error", message: "Invalid result" }));
        return;
      }
      if (await this.ctx.storage.get("finished")) return;
      await this.ctx.storage.put("finished", true);
      this.broadcast({ type: "game_over", winner: data.winner });
      return;
    }

    socket.send(JSON.stringify({ type: "error", message: "Unknown message type" }));
  }

  webSocketClose(socket, code, reason) {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      socket.close(code, reason);
    } else {
      socket.close();
    }
    this.broadcast({ type: "peer_left" }, socket);
  }

  webSocketError(socket) {
    socket.close(1011, "WebSocket error");
    this.broadcast({ type: "peer_left" }, socket);
  }

  broadcast(message, except = null) {
    const payload = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket !== except && socket.readyState === WebSocket.OPEN) {
        socket.send(payload);
      }
    }
  }
}
