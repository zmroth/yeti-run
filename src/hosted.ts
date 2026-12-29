// A room with people connected to it. server.ts runs these, and so does a player's own browser when there is no server.
import { Room, type Player } from "./room";
import { TICK } from "./shared";

export interface Seat {
  /** `skippable` messages are replaced by a newer one moments later, so a slow connection may miss them. */
  send(text: string, skippable: boolean): void;
}

export class HostedRoom extends Room {
  private seats = new Map<Player, Seat>();
  private n = 0;

  seat(name: unknown, seat: Seat): Player | null {
    const p = this.join(name);
    if (p) this.seats.set(p, seat);
    return p;
  }

  override leave(id: number): void {
    const p = this.players.get(id);
    if (p) this.seats.delete(p);
    super.leave(id);
  }

  /** A message from a player. Nothing in it is trusted. */
  hear(p: Player, m: any): void {
    if (m.t === "start") this.start();
    else if (m.t === "in" && Number.isSafeInteger(m.seq)) {
      const turn = Number.isFinite(m.turn) ? Math.max(-1, Math.min(1, m.turn)) : 0;
      this.pushInput(p.id, m.seq, { turn, boost: m.boost === true, jump: m.jump === true, use: m.use === true });
    }
  }

  /** One tick, then tell everyone what changed. */
  run(): void {
    this.step();
    const roster = this.rosterChanged, send = roster || ++this.n % 2 === 0;
    this.rosterChanged = false;
    for (const [p, seat] of this.seats) {
      if (roster) seat.send(JSON.stringify(this.roster(p.id)), false);
      if (send) seat.send(JSON.stringify(this.snapshot(p)), true);
    }
    if (send) this.events = [];
  }
}

/** Says how many ticks are due. Timers are never exact, so this catches up on small delays. */
export class Clock {
  private next: number;
  constructor(now: number) { this.next = now; }
  due(now: number): number {
    if (now - this.next > 250) this.next = now; // after a stall, carry on from here instead of fast-forwarding
    let n = 0;
    for (; now >= this.next; n++) this.next += 1000 / TICK;
    return n;
  }
}
