// Rules that must behave the same on the server and in every browser.
// The server's result always wins; the browser runs the same code so your own skier reacts instantly.
import { DT, HALF_WIDTH, MOVER_SHAPES, SHAPES, moversIn, obstaclesIn } from "./world";
export * from "./world";

export const MAX_PLAYERS = 8;
export const PX_PER_M = 10;
export const WINS_NEEDED = 5;

export const SKI = 0, AIR = 1, CRASH = 2, EATEN = 3, WAITING = 4, CUB = 5; // CUB: an eaten player, now a little yeti
export const NOTHING = 0, SNOWBALL = 1, SNACK = 2, COCOA = 3;
export const SPIN = 1, FLIP = 2; // a left spin is -SPIN

export interface Skier {
  x: number; y: number; z: number; vz: number;
  a: number;       // heading: 0 is straight downhill, positive is right
  speed: number;
  kx: number;      // sideways shove from bumping someone
  st: number; timer: number; safe: number;
  boost: number; hot: boolean;
  assist: number;  // speed bonus the server gives to anyone far behind
  slow: number;    // seconds left covered in snow
  item: number;
  held: number;    // which way steering was held last tick, so a trick needs a fresh press
  big: boolean;    // in the air off a ramp, which is when tricks work
  trick: number; tp: number; // the trick under way and how far through it is, 0 to 1
  queued: number;  // a trick pressed during another one, started as soon as that finishes
  combo: number; pend: number; // tricks and points this jump, only kept if you land it
  style: number;
}

export interface Input { turn: number; boost: boolean; jump: boolean; use: boolean }
export const NEUTRAL: Input = { turn: 0, boost: false, jump: false, use: false };

export function newSkier(x: number, y = 0, st = SKI): Skier {
  return {
    x, y, z: 0, vz: 0, a: 0, speed: 0, kx: 0, st, timer: 0, safe: 0, boost: 1, hot: false, assist: 0,
    slow: 0, item: NOTHING, held: 0, big: false, trick: 0, tp: 0, queued: 0, combo: 0, pend: 0, style: 0,
  };
}

export const BASE_SPEED = 220, TOP_SPEED = 340;
const BOOST = 1.45, ACCEL = 170, BRAKE = 260, TURN_RATE = 3.6, MAX_ANGLE = 1.3;
const GRAVITY = 300, HOP_V = 92, RAMP_V = 180, CRASH_TIME = 1.3, SAFE_TIME = 1.2;
const SPIN_TIME = 0.45, FLIP_TIME = 0.68, CLOSE_ENOUGH = 0.8;
const THROW_RANGE = 640; // reaches the big yeti even at its furthest
const CUB_SPEED = 242, POUNCE_COST = 0.25;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Still in the race as a skier. */
export const isActive = (s: { st: number }) => s.st === SKI || s.st === AIR || s.st === CRASH;
/** Under a player's control, as a skier or as a little yeti. */
export const canMove = (s: { st: number }) => isActive(s) || s.st === CUB;

export function velocity(s: Skier): { vx: number; vy: number } {
  if (s.st === CUB) return { vx: s.speed * Math.sin(s.a), vy: s.speed * Math.cos(s.a) };
  if (s.st !== SKI && s.st !== AIR) return { vx: 0, vy: 0 };
  return { vx: s.speed * Math.sin(s.a) * 1.15 + s.kx, vy: s.speed * Math.cos(s.a) };
}

export function crash(s: Skier): void {
  s.st = CRASH; s.timer = CRASH_TIME;
  s.speed = s.z = s.vz = s.kx = s.trick = s.tp = s.queued = s.combo = s.pend = 0;
  s.hot = s.big = false;
}

/** Advance one player by exactly one tick. */
export function stepSkier(s: Skier, inp: Input, seed: number, tick: number): void {
  if (!canMove(s)) return;
  const press = Math.abs(inp.turn) > 0.5 ? Math.sign(inp.turn) : 0;
  const fresh = press !== s.held ? press : 0;
  s.held = press;
  s.slow = Math.max(0, s.slow - DT);
  if (s.st === CUB) return stepCub(s, inp, seed);

  if (s.st === CRASH) {
    s.timer -= DT;
    if (s.timer <= 0) { s.st = SKI; s.safe = SAFE_TIME; s.speed = 60; s.a = 0; }
    return;
  }
  s.safe = Math.max(0, s.safe - DT);

  if (s.st === SKI) {
    if (inp.turn) s.a = clamp(s.a + inp.turn * TURN_RATE * DT, -MAX_ANGLE, MAX_ANGLE);
    else s.a -= s.a * Math.min(1, 1.8 * DT);
    burn(s, inp.boost && s.slow <= 0);
    const target = BASE_SPEED * (0.3 + 0.7 * Math.cos(s.a)) * (s.hot ? BOOST : 1) * (1 + s.assist) * (s.slow > 0 ? 0.45 : 1);
    s.speed += clamp(target - s.speed, -BRAKE * DT, ACCEL * DT);
    if (inp.jump) { s.st = AIR; s.vz = HOP_V; }
  } else if (s.big) doTricks(s, inp.jump ? FLIP : fresh * SPIN);

  s.kx *= 0.86;
  const h = DT / 2; // two half-steps, so nobody passes through a thin rock at full speed
  for (let i = 0; i < 2; i++) {
    const { vx, vy } = velocity(s);
    s.x += vx * h;
    s.y += vy * h;
    if (Math.abs(s.x) > HALF_WIDTH) { s.x = clamp(s.x, -HALF_WIDTH, HALF_WIDTH); s.speed = Math.max(80, s.speed * 0.97); }
    if (s.st === AIR) {
      s.vz -= GRAVITY * h;
      s.z += s.vz * h;
      if (s.z <= 0) land(s);
    }
    if (s.st === CRASH || hitObstacle(s, seed) || hitMover(s, seed, tick)) return;
  }
}

function burn(s: Skier, wanted: boolean): void {
  if (!wanted || s.boost <= 0) s.hot = false;
  else if (s.boost > 0.2) s.hot = true;
  s.boost = clamp(s.boost + (s.hot ? -0.5 : 0.09) * DT, 0, 1);
}

function doTricks(s: Skier, want: number): void {
  if (s.trick) {
    s.tp += DT / (s.trick === FLIP ? FLIP_TIME : SPIN_TIME);
    if (want && s.tp > 0.3) s.queued = want;
    if (s.tp < 1) return;
    finishTrick(s);
  }
  want = s.queued || want;
  s.queued = 0;
  if (want) {
    // A press just before touchdown is someone getting ready to steer, not starting a trick.
    const airLeft = (s.vz + Math.sqrt(s.vz * s.vz + 2 * GRAVITY * s.z)) / GRAVITY;
    if (airLeft > 0.55 * (want === FLIP ? FLIP_TIME : SPIN_TIME)) { s.trick = want; s.tp = 0; }
  }
}

function finishTrick(s: Skier): void {
  s.combo++;
  s.pend += (s.trick === FLIP ? 150 : 100) * s.combo;
  s.trick = s.tp = 0;
}

function land(s: Skier): void {
  if (s.trick && s.tp < CLOSE_ENOUGH) return crash(s);
  if (s.trick) finishTrick(s);
  if (s.combo) {
    s.style += s.pend;
    s.boost = Math.min(1, s.boost + 0.35 * s.combo);
    s.speed = Math.min(TOP_SPEED, s.speed + 30 * s.combo);
  }
  s.st = SKI;
  s.z = s.vz = s.queued = s.combo = s.pend = 0;
  s.big = false;
}

function hitObstacle(s: Skier, seed: number): boolean {
  for (const o of obstaclesIn(seed, s.x - 20, s.y - 10, s.x + 20, s.y + 10)) {
    const f = SHAPES[o.kind];
    if (Math.abs(s.x - o.x) > f.w + 3 || Math.abs(s.y - o.y) > f.d + 2 || s.z > f.h) continue;
    if (o.kind === "ramp") {
      if (s.st === SKI) { s.st = AIR; s.big = true; s.vz = RAMP_V; s.speed = Math.min(s.speed * 1.15, TOP_SPEED); s.boost = Math.min(1, s.boost + 0.15); }
    } else if (o.kind === "drift") {
      if (s.st === SKI) s.speed = Math.max(90, s.speed * 0.94);
    } else if (s.safe <= 0) { crash(s); return true; }
  }
  return false;
}

function hitMover(s: Skier, seed: number, tick: number): boolean {
  if (s.safe > 0) return false;
  for (const m of moversIn(seed, tick, s.x - 14, s.y - 8, s.x + 14, s.y + 8)) {
    const f = MOVER_SHAPES[m.kind];
    if (Math.abs(s.x - m.x) > f.w + 3 || Math.abs(s.y - m.y) > f.d + 2 || s.z > m.z + f.h || m.z > s.z + 14) continue;
    crash(s);
    return true;
  }
  return false;
}

/** Little yetis run rather than ski: they can turn back uphill, stumble on trees and pounce. */
function stepCub(s: Skier, inp: Input, seed: number): void {
  if (s.timer > 0) { s.timer -= DT; s.speed = 0; return; }
  s.safe = Math.max(0, s.safe - DT);
  if (inp.turn) s.a = clamp(s.a + inp.turn * 4.2 * DT, -2.5, 2.5);
  else s.a -= s.a * Math.min(1, 1.2 * DT);
  burn(s, inp.boost);
  const target = CUB_SPEED * (s.hot ? 1.25 : 1) * (1 + s.assist) * (s.slow > 0 ? 0.5 : 1);
  s.speed += clamp(target - s.speed, -BRAKE * DT, 260 * DT);
  if (inp.jump && s.z === 0 && s.boost >= POUNCE_COST) { s.boost -= POUNCE_COST; s.vz = 95; s.speed = Math.max(s.speed, 330); }
  const { vx, vy } = velocity(s);
  s.x = clamp(s.x + vx * DT, -HALF_WIDTH, HALF_WIDTH);
  s.y += vy * DT;
  if (s.vz || s.z) {
    s.vz -= GRAVITY * DT;
    s.z += s.vz * DT;
    if (s.z <= 0) s.z = s.vz = 0;
  }
  if (s.safe > 0) return;
  for (const o of obstaclesIn(seed, s.x - 20, s.y - 10, s.x + 20, s.y + 10)) {
    const f = SHAPES[o.kind];
    if ((o.kind !== "tree" && o.kind !== "pine") || s.z > f.h) continue;
    if (Math.abs(s.x - o.x) > f.w + 3 || Math.abs(s.y - o.y) > f.d + 3) continue;
    s.speed = Math.max(110, s.speed * 0.5);
    s.safe = 0.7;
  }
}

/** Who a snowball would go for: the nearest target, preferring those ahead of you or right on top of you. */
export function pickTarget<T extends { x: number; y: number }>(me: { x: number; y: number }, foes: T[]): T | null {
  let best: T | null = null, bestCost = Infinity;
  for (const f of foes) {
    const d = Math.hypot(f.x - me.x, f.y - me.y);
    if (d > THROW_RANGE) continue;
    const cost = f.y > me.y || d < 130 ? d : d * 1.5;
    if (cost < bestCost) { best = f; bestCost = cost; }
  }
  return best;
}

// ---- messages from server to browser ----
export type Phase = "lobby" | "countdown" | "race" | "finish";
export const ASLEEP = 0, CHASING = 1, EATING = 2, STUNNED = 3;
export const BIG_YETI = -1; // stands in for a player id
export interface OtherView {
  id: number; x: number; y: number; z: number; a: number; vx: number; vy: number;
  st: number; hot: boolean; slow: number; trick: number; tp: number;
}
export interface YetiView { x: number; y: number; vx: number; vy: number; mode: number; target: number }
export interface GameEvent { k: "gift" | "throw" | "nobody" | "hit" | "dodge" | "tackle" | "snack"; id: number; by: number; item: number; x: number; y: number }
export interface Snapshot {
  t: "s"; phase: Phase; count: number; seed: number; tick: number; ack: number; you: Skier; others: OtherView[]; yeti: YetiView;
  gifts: [id: number, x: number, y: number][];
  snacks: [id: number, x: number, y: number][];
  balls: [id: number, x: number, y: number, z: number, vx: number, vy: number][];
  ev: GameEvent[];
}
export interface Result { id: number; name: string; color: number; metres: number; style: number; won: boolean; wins: number }
export interface RosterMsg {
  t: "room"; code: string; you: number; champion: number; results: Result[];
  players: { id: number; name: string; color: number; wins: number }[];
}
