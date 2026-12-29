import index from "./public/index.html";
import { Clock, HostedRoom } from "./src/hosted";
import type { Player } from "./src/room";
import { TICK } from "./src/shared";

interface Conn { room: HostedRoom | null; player: Player | null; budget: number; missed: number }
const MAX_ROOMS = 50;

export function startServer({ port = 4870, hostname = "127.0.0.1" } = {}) {
  const rooms = new Map<string, HostedRoom>();
  const sockets = new Set<Bun.ServerWebSocket<Conn>>();

  const server = Bun.serve<Conn>({
    port, hostname, development: false,
    routes: { "/": index },
    fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname !== "/ws") return new Response("Not found", { status: 404 });
      // Only pages served by this game may connect.
      const origin = req.headers.get("origin");
      if (!origin || URL.parse(origin)?.host !== req.headers.get("host")) return new Response("Forbidden", { status: 403 });
      if (srv.upgrade(req, { data: { room: null, player: null, budget: 120, missed: 0 } })) return;
      return new Response("Expected a WebSocket", { status: 426 });
    },
    websocket: {
      maxPayloadLength: 512,
      idleTimeout: 60,
      pong(ws) { ws.data.missed = 0; },
      message(ws, raw) {
        const c = ws.data;
        c.missed = 0;
        if (--c.budget < 0) return ws.close(1008, "Too many messages");
        let m: any;
        try { m = JSON.parse(String(raw)); } catch { return; }
        if (!m || typeof m !== "object") return;

        if (m.t === "join" && !c.player) {
          const code = String(m.room ?? "").toUpperCase();
          if (!/^[A-Z0-9]{4,8}$/.test(code)) return ws.close(1008, "Bad room code");
          let room = rooms.get(code);
          if (!room) {
            if (rooms.size >= MAX_ROOMS) return ws.close(1013, "The server is full");
            rooms.set(code, (room = new HostedRoom(code)));
          }
          const player = room.seat(m.name, { send: (text) => { ws.send(text); } });
          if (!player) return ws.close(1013, "This room is full");
          c.room = room;
          c.player = player;
          sockets.add(ws);
        } else if (c.player) c.room!.hear(c.player, m);
      },
      close(ws) {
        const { room, player } = ws.data;
        if (!room || !player) return;
        sockets.delete(ws);
        room.leave(player.id);
        if (room.players.size === 0) rooms.delete(room.code);
      },
    },
  });

  const clock = new Clock(performance.now());
  let n = 0;
  const loop = setInterval(() => {
    for (let due = clock.due(performance.now()); due > 0; due--) {
      for (const room of rooms.values()) room.run();
      // Once a second: refill message budgets, and drop anyone who has stopped answering (lost Wi-Fi, closed laptop).
      if (++n % TICK === 0) for (const ws of [...sockets]) {
        ws.data.budget = 120;
        if (++ws.data.missed > 10) ws.terminate(); else ws.ping();
      }
    }
  }, 5);

  return { server, rooms, stop: () => { clearInterval(loop); return server.stop(true); } };
}

if (import.meta.main) {
  const hostname = process.env.HOST ?? "127.0.0.1";
  const { server } = startServer({ port: Number(process.env.PORT ?? 4870), hostname });
  console.log(`Yeti Run: http://localhost:${server.port}`);
  if (hostname === "0.0.0.0") console.log("Open to your network: others can use this computer's IP address with the same port.");
}
