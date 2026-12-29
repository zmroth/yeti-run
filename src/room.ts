// One race room. No networking in here, so the rules can be tested directly.
import {
  AIR, ASLEEP, BIG_YETI, CHASING, COCOA, CUB, DT, EATEN, EATING, HALF_WIDTH, MAX_PLAYERS, NEUTRAL, NOTHING, PX_PER_M,
  SKI, SNACK, SNOWBALL, STUNNED, TOP_SPEED, WAITING, WINS_NEEDED,
  crash, isActive, newSkier, obstaclesIn, pickTarget, stepSkier, velocity,
  type GameEvent, type Input, type Phase, type Result, type RosterMsg, type Skier, type Snapshot, type YetiView,
} from "./shared";

export interface Player {
  id: number; name: string; color: number; wins: number; s: Skier;
  queue: { seq: number; inp: Input }[]; last: Input; ack: number;
}
interface Thing { id: number; x: number; y: number }
interface Ball extends Thing { z: number; vx: number; vy: number; by: number; target: number; from: { x: number; y: number }; p: number; secs: number }

export const COUNTDOWN = 3, FINISH_TIME = 2.6, YETI_WAKES = 10, YETI_START = 175, YETI_GAIN = 1.6;
const EAT_TIME = 2.2, SNACK_TIME = 2.4, STUN_TIME = 1.4, SPAWN_GAP = 430, MAX_GAP = 620;
const CUB_AFTER = 1.8, CUB_GAP = 300, TACKLE_REST = 1.2;
const GIFT_ROWS = 520, BALL_SPEED = 520, SLOW_TIME = 2.2;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function cleanName(raw: unknown): string {
  const s = typeof raw === "string" ? raw.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim() : "";
  return [...s].slice(0, 14).join("") || "Skier";
}

export class Room {
  players = new Map<number, Player>();
  phase: Phase = "lobby";
  seed = 1;
  count = 0;
  time = 0;
  tick = 0;
  results: Result[] = [];
  champion = 0;
  rosterChanged = true;
  events: GameEvent[] = [];
  gifts: Thing[] = [];
  snacks: (Thing & { ttl: number })[] = [];
  balls: Ball[] = [];
  yeti: YetiView & { timer: number } = { x: 0, y: -9999, vx: 0, vy: 0, mode: ASLEEP, target: 0, timer: 0 };
  private racers = 0;
  private out: Result[] = [];
  private nextId = 1;
  private nextThing = 1;
  private nextRow = 0;
  private leftWith = new Map<string, number>(); // wins of people who left, in case they come back

  constructor(readonly code: string, private random: () => number = Math.random) {}

  join(name: unknown): Player | null {
    if (this.players.size >= MAX_PLAYERS) return null;
    const all = [...this.players.values()], clean = cleanName(name);
    let color = 0;
    while (all.some((p) => p.color === color)) color++;
    const p: Player = {
      id: this.nextId++, name: clean, color, wins: this.leftWith.get(clean) ?? 0, queue: [], last: NEUTRAL, ack: 0,
      s: newSkier(0, 0, this.phase === "lobby" ? SKI : WAITING),
    };
    this.leftWith.delete(clean);
    this.players.set(p.id, p);
    if (this.phase === "lobby") p.s.x = this.slot(this.players.size - 1);
    this.rosterChanged = true;
    return p;
  }

  /** Carries wins over from a room that lost whoever was running it. */
  remember(wins: { name: string; wins: number }[]): void {
    for (const w of wins) if (w.wins > 0) this.leftWith.set(w.name, w.wins);
  }

  leave(id: number): void {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === "race" && isActive(p.s)) this.out.push(this.result(p, false));
    if (p.wins) this.leftWith.set(p.name, p.wins);
    this.players.delete(id);
    this.rosterChanged = true;
    this.checkFinish();
  }

  pushInput(id: number, seq: number, inp: Input): void {
    const p = this.players.get(id);
    if (!p || !(seq > (p.queue.at(-1)?.seq ?? p.ack))) return;
    p.queue.push({ seq, inp });
    // A burst after a network hiccup is skipped, not replayed: everyone gets exactly one step per tick.
    if (p.queue.length > 5) {
      const dropped = p.queue.splice(0, p.queue.length - 2);
      p.ack = dropped.at(-1)!.seq;
      const first = p.queue[0]!;
      first.inp = {
        ...first.inp,
        jump: first.inp.jump || dropped.some((d) => d.inp.jump),
        use: first.inp.use || dropped.some((d) => d.inp.use),
      };
    }
  }

  start(): boolean {
    if (this.phase !== "lobby" || this.players.size === 0) return false;
    if (this.champion) {
      for (const p of this.players.values()) p.wins = 0;
      this.leftWith.clear();
      this.champion = 0;
    }
    this.seed = 1 + Math.floor(this.random() * 0x7ffffffe);
    this.phase = "countdown";
    this.count = COUNTDOWN;
    this.time = this.tick = 0;
    this.out = []; this.results = []; this.events = [];
    this.gifts = []; this.snacks = []; this.balls = [];
    this.nextRow = 900;
    this.racers = this.players.size;
    this.yeti = { x: 0, y: -9999, vx: 0, vy: 0, mode: ASLEEP, target: 0, timer: 0 };
    let i = 0;
    for (const p of this.players.values()) {
      p.s = newSkier(this.slot(i++));
      p.queue = [];
      p.last = NEUTRAL;
    }
    this.rosterChanged = true;
    return true;
  }

  step(): void {
    if (this.phase === "lobby") return;
    if (this.phase === "countdown") {
      this.count -= DT;
      if (this.count <= 0) { this.phase = "race"; this.count = 0; }
      return;
    }
    this.time += DT;
    this.tick++;
    const racing = this.racing();
    const lead = Math.max(...racing.map((p) => p.s.y), 0);
    const rear = Math.min(...racing.map((p) => p.s.y), lead);
    for (const p of this.players.values()) {
      const next = p.queue.shift();
      if (next) { p.last = next.inp; p.ack = next.seq; }
      p.s.assist = p.s.st === CUB ? clamp((rear - p.s.y - 60) / 600, 0, 0.5) : clamp((lead - p.s.y - 100) / 2500, 0, 0.12);
      stepSkier(p.s, next ? p.last : { ...p.last, jump: false, use: false }, this.seed, this.tick);
      if (this.phase !== "race") continue;
      if (next?.inp.use) this.useItem(p);
      if (p.s.st === EATEN && this.racers > 1 && (p.s.timer -= DT) <= 0) this.becomeCub(p, rear);
    }
    this.bump(racing);
    if (this.phase === "race") {
      this.tackle();
      this.stepGifts(lead, rear);
    }
    this.stepBalls();
    this.stepYeti();
    if (this.phase === "finish") {
      this.count -= DT;
      if (this.count <= 0) this.endRound();
    }
  }

  racing(): Player[] {
    return [...this.players.values()].filter((p) => isActive(p.s));
  }

  private slot(i: number): number {
    return (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 34;
  }

  private emit(k: GameEvent["k"], at: { x: number; y: number }, id: number, by = 0, item = 0): void {
    this.events.push({ k, id, by, item, x: r2(at.x), y: r2(at.y) });
  }

  private bump(ps: Player[]): void {
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]!.s, b = ps[j]!.s;
        if (a.st > AIR || b.st > AIR || Math.abs(a.kx) > 30 || Math.abs(b.kx) > 30) continue;
        if (Math.abs(a.x - b.x) > 10 || Math.abs(a.y - b.y) > 7 || Math.abs(a.z - b.z) > 10) continue;
        const dir = a.x === b.x ? (ps[i]!.id < ps[j]!.id ? -1 : 1) : Math.sign(a.x - b.x);
        a.kx = dir * 130;
        b.kx = -dir * 130;
      }
  }

  // ---- little yetis ----
  private becomeCub(p: Player, rear: number): void {
    const { x, y, style } = p.s;
    p.s = Object.assign(newSkier(x, Math.max(y, rear - CUB_GAP), CUB), { style, timer: 0.4 });
  }

  private tackle(): void {
    for (const cub of this.players.values()) {
      if (cub.s.st !== CUB || cub.s.timer > 0) continue;
      const prey = this.racing().find((p) => p.s.st <= AIR && p.s.safe <= 0 && Math.abs(p.s.z - cub.s.z) < 14
        && Math.hypot(p.s.x - cub.s.x, p.s.y - cub.s.y) < 17);
      if (!prey) continue;
      crash(prey.s);
      cub.s.timer = TACKLE_REST;
      this.emit("tackle", prey.s, prey.id, cub.id);
    }
  }

  // ---- gifts, snowballs and snacks ----
  private stepGifts(lead: number, rear: number): void {
    while (this.nextRow < lead + 900) {
      for (let n = 2 + Math.ceil(this.racers / 3); n > 0; n--) {
        let x = 0, y = 0;
        for (let attempt = 0; attempt < 8; attempt++) {
          x = (this.random() * 2 - 1) * (HALF_WIDTH - 40);
          y = this.nextRow + this.random() * 160;
          if (!obstaclesIn(this.seed, x - 24, y - 24, x + 24, y + 24).some((o) => Math.hypot(o.x - x, o.y - y) < 26)) break;
        }
        this.gifts.push({ id: this.nextThing++, x: r2(x), y: r2(y) });
      }
      this.nextRow += GIFT_ROWS;
    }
    const order = this.racing().sort((a, b) => b.s.y - a.s.y);
    this.gifts = this.gifts.filter((g) => {
      const i = order.findIndex(({ s }) => s.st <= AIR && s.z < 20 && Math.abs(s.x - g.x) < 13 && Math.abs(s.y - g.y) < 11);
      if (i >= 0) this.open(order[i]!, order.length > 1 ? i / (order.length - 1) : 0.5);
      return i < 0 && g.y > rear - 500;
    });
  }

  /** `behind` is 0 for the leader and 1 for whoever is last, who gets the more useful things more often. */
  private open(p: Player, behind: number): void {
    const r = this.random(), cocoa = 0.25 + 0.15 * behind, snack = 0.15 + 0.2 * behind;
    const item = p.s.item !== NOTHING || r < cocoa ? COCOA : r < cocoa + snack ? SNACK : SNOWBALL;
    if (item === COCOA) { p.s.boost = 1; p.s.speed = Math.min(TOP_SPEED, p.s.speed + 60); }
    else p.s.item = item;
    this.emit("gift", p.s, p.id, 0, item);
  }

  private useItem(p: Player): void {
    if (!isActive(p.s) || p.s.item === NOTHING) return;
    const { x, y } = p.s;
    if (p.s.item === SNACK) { p.s.item = NOTHING; this.snacks.push({ id: this.nextThing++, x: r2(x), y: r2(y - 8), ttl: 12 }); return; }
    const foes: Thing[] = [...this.players.values()].filter((o) => o !== p && (isActive(o.s) || o.s.st === CUB))
      .map((o) => ({ id: o.id, x: o.s.x, y: o.s.y }));
    if (this.yeti.mode === CHASING) foes.push({ id: BIG_YETI, x: this.yeti.x, y: this.yeti.y });
    const target = pickTarget(p.s, foes);
    if (!target) { this.emit("nobody", p.s, p.id); return; } // keep it until there is someone to throw it at
    p.s.item = NOTHING;
    const secs = clamp(Math.hypot(target.x - x, target.y - y) / BALL_SPEED, 0.35, 0.9);
    this.balls.push({ id: this.nextThing++, x, y, z: 12, vx: 0, vy: 0, by: p.id, target: target.id, from: { x, y }, p: 0, secs });
    this.emit("throw", p.s, target.id, p.id);
  }

  private stepBalls(): void {
    this.snacks = this.snacks.filter((s) => (s.ttl -= DT) > 0);
    this.balls = this.balls.filter((b) => {
      const who = this.players.get(b.target)?.s;
      const at = b.target === BIG_YETI ? this.yeti : who && (isActive(who) || who.st === CUB) ? who : null;
      if (!at) return false; // they left, or the yeti got there first
      // It flies in an arc that always ends at the target, wherever they steer. Only being in the air dodges it.
      b.p = Math.min(1, b.p + DT / b.secs);
      const x = b.from.x + (at.x - b.from.x) * b.p, y = b.from.y + (at.y - b.from.y) * b.p;
      b.vx = (x - b.x) / DT;
      b.vy = (y - b.y) / DT;
      b.x = x;
      b.y = y;
      b.z = 12 + 130 * b.secs * b.p * (1 - b.p);
      if (b.p < 1) return true;
      if (who && who.z > 18) { this.emit("dodge", at, b.target, b.by); return false; }
      if (who) { who.slow = SLOW_TIME; who.hot = false; }
      else if (this.yeti.mode === CHASING) { this.yeti.mode = STUNNED; this.yeti.timer = STUN_TIME; }
      this.emit("hit", at, b.target, b.by);
      return false;
    });
  }

  // ---- the big one ----
  private stepYeti(): void {
    const y = this.yeti;
    y.vx = y.vy = 0;
    if (y.mode === EATING || y.mode === STUNNED) {
      y.timer -= DT;
      if (y.timer <= 0) y.mode = CHASING;
      return;
    }
    if (this.phase !== "race") return;
    const racing = this.racing();
    if (!racing.length) return;
    const last = racing.reduce((m, p) => (p.s.y < m.s.y ? p : m));
    if (y.mode === ASLEEP) {
      if (this.time < YETI_WAKES) return;
      y.mode = CHASING;
      y.x = last.s.x + (this.random() - 0.5) * 200;
      y.y = last.s.y - SPAWN_GAP;
    }
    y.target = last.id;
    if (last.s.y - y.y > MAX_GAP) y.y = last.s.y - MAX_GAP; // never so far back that there is no threat
    const food = this.snacks.filter((s) => Math.hypot(s.x - y.x, s.y - y.y) < 650)
      .sort((a, b) => Math.hypot(a.x - y.x, a.y - y.y) - Math.hypot(b.x - y.x, b.y - y.y))[0];
    const goal = food ?? last.s;
    const dx = goal.x - y.x, dy = goal.y - y.y, dist = Math.hypot(dx, dy) || 1;
    const speed = YETI_START + YETI_GAIN * (this.time - YETI_WAKES);
    const move = Math.min(speed * DT, dist);
    y.vx = (dx / dist) * speed;
    y.vy = (dy / dist) * speed;
    y.x += (dx / dist) * move;
    y.y += (dy / dist) * move;

    const prey = racing.find((p) => Math.hypot(p.s.x - y.x, p.s.y - y.y) < 13 && p.s.z < 24);
    if (prey) {
      crash(prey.s);
      prey.s.st = EATEN;
      prey.s.timer = CUB_AFTER;
      prey.s.item = NOTHING;
      this.out.push(this.result(prey, false));
      this.feed(EAT_TIME, prey.id);
      this.checkFinish();
    } else if (food && dist < 12) {
      this.snacks = this.snacks.filter((s) => s !== food);
      this.feed(SNACK_TIME, 0);
      this.emit("snack", food, 0);
    }
  }

  private feed(seconds: number, target: number): void {
    Object.assign(this.yeti, { mode: EATING, timer: seconds, target, vx: 0, vy: 0 });
  }

  private result(p: Player, won: boolean): Result {
    return { id: p.id, name: p.name, color: p.color, metres: Math.floor(p.s.y / PX_PER_M), style: p.s.style, won, wins: p.wins };
  }

  private checkFinish(): void {
    if (this.phase === "countdown" && this.racers > 1) this.racers = this.players.size;
    if (this.phase !== "race") return;
    if (this.racing().length > (this.racers > 1 ? 1 : 0)) return;
    this.phase = "finish";
    this.count = FINISH_TIME;
  }

  private endRound(): void {
    const winner = this.racing()[0];
    if (winner && this.racers > 1 && ++winner.wins >= WINS_NEEDED) this.champion = winner.id;
    this.results = [...(winner ? [this.result(winner, true)] : []), ...this.out.reverse()];
    this.phase = "lobby";
    this.count = 0;
    this.gifts = []; this.balls = []; this.snacks = [];
    this.rosterChanged = true;
  }

  roster(you: number): RosterMsg {
    return {
      t: "room", code: this.code, you, results: this.results, champion: this.champion,
      players: [...this.players.values()].map(({ id, name, color, wins }) => ({ id, name, color, wins })),
    };
  }

  snapshot(you: Player): Snapshot {
    const { timer: _, ...yeti } = this.yeti;
    return {
      t: "s", phase: this.phase, count: r2(this.count), seed: this.seed, tick: this.tick, ack: you.ack, you: you.s,
      yeti: { ...yeti, x: r2(yeti.x), y: r2(yeti.y), vx: r2(yeti.vx), vy: r2(yeti.vy) },
      gifts: this.gifts.map((g) => [g.id, g.x, g.y]),
      snacks: this.snacks.map((g) => [g.id, g.x, g.y]),
      balls: this.balls.map((b) => [b.id, r2(b.x), r2(b.y), r2(b.z), r2(b.vx), r2(b.vy)]),
      ev: this.events,
      others: [...this.players.values()].filter((p) => p !== you).map(({ id, s }) => {
        const v = velocity(s);
        return {
          id, x: r2(s.x), y: r2(s.y), z: r2(s.z), a: r2(s.a), vx: r2(v.vx), vy: r2(v.vy),
          st: s.st, hot: s.hot, slow: r2(s.slow), trick: s.trick, tp: r2(s.tp),
        };
      }),
    };
  }
}
