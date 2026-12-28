import index from "./public/index.html";
import { Room, type Player } from "./src/room";
import { TICK, type Input } from "./src/shared";

interface Conn { room: Room | null; player: Player | null; budget: number; missed: number }
const MAX_ROOMS = 50;

export function startServer({ port = 4870, hostname = "127.0.0.1" } = {}) {
  const rooms = new Map<string, Room>();
  const sockets = new Map<Player, Bun.ServerWebSocket<Conn>>();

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
            rooms.set(code, (room = new Room(code)));
          }
          const player = room.join(m.name);
          if (!player) return ws.close(1013, "This room is full");
          c.room = room;
          c.player = player;
          sockets.set(player, ws);
        } else if (m.t === "in" && c.player && Number.isSafeInteger(m.seq)) {
          const turn = Number.isFinite(m.turn) ? Math.max(-1, Math.min(1, m.turn)) : 0;
          const inp: Input = { turn, boost: m.boost === true, jump: m.jump === true, use: m.use === true };
          c.room!.pushInput(c.player.id, m.seq, inp);
        } else if (m.t === "start" && c.player) {
          c.room!.start();
        }
      },
      close(ws) {
        const { room, player } = ws.data;
        if (!room || !player) return;
        sockets.delete(player);
        room.leave(player.id);
        if (room.players.size === 0) rooms.delete(room.code);
      },
    },
  });

  let next = performance.now(), n = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    if (now - next > 250) next = now; // after a stall, carry on from here instead of fast-forwarding
    while (now >= next) {
      next += 1000 / TICK;
      n++;
      for (const room of rooms.values()) {
        room.step();
        const roster = room.rosterChanged;
        room.rosterChanged = false;
        const send = roster || n % 2 === 0;
        for (const p of room.players.values()) {
          const ws = sockets.get(p);
          if (!ws) continue;
          if (roster) ws.send(JSON.stringify(room.roster(p.id)));
          if (send) ws.send(JSON.stringify(room.snapshot(p)));
        }
        if (send) room.events = [];
      }
      // Once a second: refill message budgets, and drop anyone who has stopped answering (lost Wi-Fi, closed laptop).
      if (n % TICK === 0) for (const ws of [...sockets.values()]) {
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
