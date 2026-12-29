// How this browser reaches a room: through the game's own server, or straight to another player (peer.ts).
import type { RosterMsg, Snapshot } from "./shared";

export interface Win { name: string; wins: number }
export interface Listener {
  message(m: RosterMsg | Snapshot): void;
  /** `again` means it is worth reconnecting straight away. */
  closed(reason: string, again: boolean): void;
  /** Something other than the race changed, such as whether others can join. */
  changed(): void;
}
export interface Link {
  readonly open: boolean;
  /** This browser is running the room for everyone in it. */
  readonly hosting: boolean;
  /** Nobody else can find this room at the moment. */
  readonly alone: boolean;
  send(m: object): void;
  close(): void;
}

export function joinServer(code: string, name: string, on: Listener): Link {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  const send = (m: object) => ws.send(JSON.stringify(m));
  ws.onopen = () => send({ t: "join", room: code, name });
  ws.onmessage = (e) => on.message(JSON.parse(e.data));
  ws.onclose = (e) => on.closed(e.reason || "The connection dropped", false);
  return { get open() { return ws.readyState === WebSocket.OPEN; }, hosting: false, alone: false, send, close: () => ws.close() };
}
