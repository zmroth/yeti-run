// Playing without a server. The first browser into a room runs the race, and the others connect straight to it.
// A public PeerJS go-between introduces them to each other. The race itself never passes through it.
import { Clock, HostedRoom } from "./hosted";
import type { Link, Listener, Win } from "./link";
import type { Player } from "./room";
import { TICK } from "./shared";

declare const BROKER: string; // filled in by build.ts

const VERSION = 1; // raise this when messages change, so that an old tab never meets a new one
const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun.cloudflare.com:3478" }] };
const SILENCE = 12_000, HOST_SILENCE = 5_000, CONNECT_TIME = 14_000;
const roomId = (code: string) => `yeti-run-${VERSION}-${code}`;
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

// ---- the go-between ----
// Messages have the same shape as the PeerJS library's, because the public go-between hangs up on anything else.
interface Note { type: string; src?: string; payload?: any }
interface Line { send(type: string, dst: string, payload: unknown): void; close(): void }
/** Holds a name at the go-between. Calls back with its messages, and with DOWN once if it is lost or never answers. */
function openLine(id: string, token: string, hear: (m: Note, line: Line) => void): Line {
  const ws = new WebSocket(`${BROKER}/peerjs?key=peerjs&id=${id}&token=${token}&version=1.5.5`);
  let over = false;
  const stop = () => { over = true; clearInterval(beat); clearTimeout(slow); ws.close(); };
  const down = () => { if (!over) { stop(); hear({ type: "DOWN" }, line); } };
  const line: Line = {
    send: (type, dst, payload) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, dst, payload })); },
    close: stop,
  };
  const beat = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
  const slow = setTimeout(down, 7000);
  ws.onclose = ws.onerror = down;
  ws.onmessage = (e) => {
    if (over) return;
    let m: Note;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m?.type === "OPEN") clearTimeout(slow);
    if (m?.type === "ERROR") return down();
    if (m?.type === "ID-TAKEN") stop();
    if (m) hear(m, line);
  };
  return line;
}

/** Calls back about 120 times a second. A worker does the timing because browsers slow down timers in a hidden tab. */
function ticker(fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),8)"], { type: "text/javascript" }));
    const w = new Worker(url);
    w.onmessage = fn;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const t = setInterval(fn, 8);
    return () => clearInterval(t);
  }
}

// ---- joining ----
export function joinPeers(code: string, name: string, wins: Win[], on: Listener): Link {
  let link: Link | null = null, closed = false;
  const token = secret();
  const first = openLine(roomId(code), token, (m, line) => {
    if (closed) return;
    if (link) return (link as Host).hear?.(m);
    if (m.type === "OPEN") link = runRoom(code, name, wins, token, line, on);
    else if (m.type === "ID-TAKEN") link = visitRoom(code, name, on);
    else if (m.type === "DOWN") link = runRoom(code, name, wins, token, null, on); // racing alone still works
  });
  return {
    get open() { return link?.open ?? false; },
    get hosting() { return link?.hosting ?? false; },
    get alone() { return link?.alone ?? false; },
    send: (m) => link?.send(m),
    close() { closed = true; first.close(); link?.close(); },
  };
}

// ---- running the room ----
interface Host extends Link { hear?(m: Note): void }
interface Guest { pc: RTCPeerConnection; channel: RTCDataChannel | null; player: Player | null; ready: Promise<void>; budget: number; heard: number }

function runRoom(code: string, name: string, wins: Win[], token: string, line: Line | null, on: Listener): Host {
  const room = new HostedRoom(code), guests = new Map<string, Guest>();
  room.remember(wins);
  const me = room.seat(name, { send: (text) => on.message(JSON.parse(text)) })!;
  let over = false, replaced = false, wait = 5, retryIn = wait, n = 0;

  function drop(id: string) {
    const g = guests.get(id);
    if (!g) return;
    guests.delete(id);
    if (g.player) room.leave(g.player.id);
    g.pc.close();
  }

  function welcome(id: string, connectionId: string, sdp: string) {
    drop(id);
    if (guests.size >= 20) return;
    const pc = new RTCPeerConnection(ICE);
    const g: Guest = { pc, channel: null, player: null, ready: Promise.resolve(), budget: 120, heard: performance.now() };
    guests.set(id, g);
    const mine = (fn: () => void) => () => { if (guests.get(id) === g) fn(); };
    pc.onicecandidate = (e) => { if (e.candidate) line?.send("CANDIDATE", id, { candidate: e.candidate, type: "data", connectionId }); };
    pc.onconnectionstatechange = mine(() => { if (pc.connectionState === "failed") drop(id); });
    pc.ondatachannel = ({ channel }) => {
      g.channel = channel;
      channel.onclose = mine(() => drop(id));
      channel.onmessage = ({ data }) => {
        if (guests.get(id) !== g) return;
        g.heard = performance.now();
        if (--g.budget < 0) return drop(id);
        if (typeof data !== "string" || data.length > 512) return;
        let m: any;
        try { m = JSON.parse(data); } catch { return; }
        if (!m || typeof m !== "object") return;
        if (g.player) return room.hear(g.player, m);
        if (m.t !== "join") return;
        g.player = room.seat(m.name, {
          send(text, skippable) { if (channel.readyState === "open" && !(skippable && channel.bufferedAmount > 60_000)) channel.send(text); },
        });
        if (!g.player) { channel.send('{"t":"full"}'); setTimeout(mine(() => drop(id)), 1000); }
      };
    };
    g.ready = (async () => {
      await pc.setRemoteDescription({ type: "offer", sdp });
      await pc.setLocalDescription();
      line?.send("ANSWER", id, { sdp: pc.localDescription, type: "data", connectionId });
    })();
    g.ready.catch(mine(() => drop(id)));
  }

  function hear(m: Note) {
    if (over) return;
    if (m.type === "OPEN") { wait = 5; replaced = false; on.changed(); }
    else if (m.type === "DOWN") { line = null; retryIn = wait; on.changed(); }
    else if (m.type === "ID-TAKEN") { line = null; replaced = true; retryIn = wait; on.changed(); }
    else if (m.type === "OFFER" && m.src && typeof m.payload?.sdp?.sdp === "string") welcome(m.src, String(m.payload.connectionId), m.payload.sdp.sdp);
    else if (m.type === "CANDIDATE" && m.src && m.payload?.candidate) {
      const g = guests.get(m.src);
      g?.ready.then(() => g.pc.addIceCandidate(m.payload.candidate)).catch(() => {});
    }
  }

  function everySecond() {
    const now = performance.now();
    for (const [id, g] of [...guests]) { g.budget = 120; if (now - g.heard > SILENCE) drop(id); }
    // The others carried on without this browser while it was asleep: go and join them.
    if (replaced && room.players.size === 1 && room.phase === "lobby") { close(); return on.closed("Your friends moved on", true); }
    if (!line && --retryIn <= 0) { wait = Math.min(60, wait * 2); line = openLine(roomId(code), token, hear); }
  }

  const clock = new Clock(performance.now());
  const stop = ticker(() => {
    for (let due = clock.due(performance.now()); due > 0 && !over; due--) { room.run(); if (++n % TICK === 0) everySecond(); }
  });

  function close() {
    over = true;
    stop();
    line?.close();
    for (const g of guests.values()) { if (g.channel?.readyState === "open") g.channel.send('{"t":"bye"}'); g.pc.close(); }
    guests.clear();
  }
  return { get open() { return !over; }, hosting: true, get alone() { return !line; }, send: (m) => room.hear(me, m), close, hear };
}

// ---- joining someone else's room ----
function visitRoom(code: string, name: string, on: Listener): Link {
  const pc = new RTCPeerConnection(ICE), channel = pc.createDataChannel("race"), host = roomId(code), connectionId = `dc_${secret().slice(0, 11)}`;
  let over = false, joined = false, heard = performance.now(), ready: Promise<void> = new Promise(() => {});
  const close = () => { over = true; clearTimeout(slow); clearInterval(pulse); line.close(); pc.close(); };
  const end = (reason: string, again: boolean) => { if (!over) { close(); on.closed(reason, again); } };

  channel.onopen = () => channel.send(JSON.stringify({ t: "join", name }));
  channel.onclose = () => end("Whoever was running the room left", joined);
  channel.onmessage = ({ data }) => {
    if (over) return;
    const m = JSON.parse(data);
    if (m.t === "full") return end("This room is full", false);
    if (m.t === "bye") return end("Whoever was running the room left", true);
    if (!joined) { joined = true; clearTimeout(slow); setTimeout(() => line.close(), 5000); }
    heard = performance.now();
    on.message(m);
  };
  pc.onicecandidate = (e) => { if (e.candidate) line.send("CANDIDATE", host, { candidate: e.candidate, type: "data", connectionId }); };
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") end("Couldn't connect to whoever is running this room", joined); };

  const line = openLine(`yeti-run-guest-${secret()}`, secret(), async (m) => {
    if (over) return;
    if (m.type === "OPEN") {
      await pc.setLocalDescription();
      line.send("OFFER", host, { sdp: pc.localDescription, type: "data", connectionId, label: connectionId, reliable: true, serialization: "json" });
    } else if (m.type === "DOWN") { if (!joined) end("Couldn't reach the service that connects players", false); }
    else if (m.src !== host) return;
    else if (m.type === "ANSWER") { ready = pc.setRemoteDescription({ type: "answer", sdp: String(m.payload?.sdp?.sdp) }); ready.catch(() => end("Couldn't connect to whoever is running this room", false)); }
    else if (m.type === "CANDIDATE") ready.then(() => pc.addIceCandidate(m.payload.candidate)).catch(() => {});
    else if (m.type === "EXPIRE" || m.type === "LEAVE") { if (!joined) end("Whoever was running the room left", true); }
  });
  const slow = setTimeout(() => end("Couldn't connect to whoever is running this room. Some networks block direct connections", false), CONNECT_TIME);
  const pulse = setInterval(() => {
    if (channel.readyState === "open") channel.send('{"t":"hi"}'); // keeps your place while the tab is hidden
    if (joined && performance.now() - heard > HOST_SILENCE) end("Whoever was running the room dropped out", true);
  }, 1000);
  return { get open() { return channel.readyState === "open"; }, hosting: false, alone: false, send: (m) => { if (channel.readyState === "open") channel.send(JSON.stringify(m)); }, close };
}
