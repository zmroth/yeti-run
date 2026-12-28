// The slope and the things that move on it by themselves.
// Everything here is worked out from the race's seed and clock, so none of it has to be sent to the browsers.

export const TICK = 30;
export const DT = 1 / TICK;
export const HALF_WIDTH = 400;
export const CELL = 56;

export type Kind = "tree" | "pine" | "rock" | "stump" | "ramp" | "drift";
export interface Obstacle { kind: Kind; x: number; y: number }

// Footprint half-width, half-depth, and the height you must clear to fly over it.
export const SHAPES: Record<Kind, { w: number; d: number; h: number }> = {
  tree: { w: 7, d: 4, h: 30 },
  pine: { w: 9, d: 5, h: 48 },
  rock: { w: 8, d: 4, h: 7 },
  stump: { w: 5, d: 3, h: 5 },
  ramp: { w: 13, d: 4, h: 2 },
  drift: { w: 14, d: 5, h: 3 },
};

const START_CLEAR = 450;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function hash(seed: number, a: number, b: number): number {
  let h = seed ^ Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** At most one obstacle lives in each cell. */
export function obstacleAt(seed: number, cx: number, cy: number): Obstacle | null {
  const y0 = cy * CELL;
  if (y0 < START_CLEAR) return null;
  const h = hash(seed, cx, cy);
  const density = Math.min(0.13 + y0 / 90000, 0.24);
  if ((h & 1023) / 1024 >= density) return null;
  const x = (cx + 0.2 + (0.6 * ((h >>> 10) & 63)) / 63) * CELL;
  if (Math.abs(x) > HALF_WIDTH - 12) return null;
  const y = (cy + 0.2 + (0.6 * ((h >>> 16) & 63)) / 63) * CELL;
  const r = (h >>> 22) / 1024;
  const kind: Kind =
    r < 0.4 ? "tree" : r < 0.56 ? "pine" : r < 0.71 ? "rock" : r < 0.8 ? "stump" : r < 0.95 ? "ramp" : "drift";
  return { kind, x, y };
}

export function obstaclesIn(seed: number, x0: number, y0: number, x1: number, y1: number): Obstacle[] {
  const out: Obstacle[] = [];
  for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++)
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      const o = obstacleAt(seed, cx, cy);
      if (o) out.push(o);
    }
  return out;
}

export interface Mover { kind: "dog" | "boarder"; id: number; x: number; y: number; z: number; dir: number }
export const MOVER_SHAPES = { dog: { w: 7, d: 3, h: 9 }, boarder: { w: 5, d: 3, h: 18 } };

const DOG_GAP = 560, DOG_SPEED = 55, DOG_ROAM = 110;
const BOARDER_GAP = 360, BOARDER_SPEED = 130;

/** Dogs trot back and forth between obstacles. */
function dog(seed: number, i: number, tick: number): Mover | null {
  const h = hash(seed ^ 0x5bd1e995, i, 1);
  if (i < 2 || (h & 255) < 80) return null;
  const y = (i + (0.8 * ((h >>> 8) & 255)) / 255) * DOG_GAP;
  const home = (((h >>> 16) & 255) / 127.5 - 1) * (HALF_WIDTH - 130);
  let lo = home - DOG_ROAM, hi = home + DOG_ROAM;
  for (const o of obstaclesIn(seed, lo - 20, y - 14, hi + 20, y + 10)) {
    if (o.y < y - 14 || o.y > y + 10) continue;
    const gap = SHAPES[o.kind].w + 10;
    if (o.x < home) lo = Math.max(lo, o.x + gap); else hi = Math.min(hi, o.x - gap);
  }
  const span = hi - lo;
  if (span < 50) return null;
  const u = (tick * DT * DOG_SPEED + (h >>> 24)) % (2 * span);
  return { kind: "dog", id: i, x: u < span ? lo + u : hi - (u - span), y, z: 0, dir: u < span ? 1 : -1 };
}

/** Snowboarders weave downhill more slowly than you, and jump clean over whatever is in their way. */
function boarder(seed: number, i: number, tick: number): Mover | null {
  if (i < 3) return null;
  const h = hash(seed ^ 0x1b873593, i, 2), t = tick * DT;
  const y = (i + (0.7 * ((h >>> 8) & 255)) / 255) * BOARDER_GAP + BOARDER_SPEED * t;
  const phase = ((h >>> 24) / 255) * 6.28 + t * 1.3;
  const x = (((h >>> 16) & 255) / 127.5 - 1) * (HALF_WIDTH - 100) + 80 * Math.sin(phase);
  return { kind: "boarder", id: i, x, y, z: 0, dir: Math.cos(phase) < 0 ? -1 : 1 };
}

function hopHeight(seed: number, x: number, y: number): number {
  let z = 0;
  for (const o of obstaclesIn(seed, x - 26, y - 36, x + 26, y + 36)) {
    if (o.kind === "ramp" || o.kind === "drift") continue;
    const along = 1 - ((y - o.y) / 36) ** 2;
    const across = clamp((SHAPES[o.kind].w + 14 - Math.abs(x - o.x)) / 8, 0, 1);
    z = Math.max(z, along * across * (SHAPES[o.kind].h + 6));
  }
  return z;
}

export function moversIn(seed: number, tick: number, x0: number, y0: number, x1: number, y1: number): Mover[] {
  const out: Mover[] = [];
  for (let i = Math.floor(y0 / DOG_GAP) - 1; i <= Math.floor(y1 / DOG_GAP); i++) {
    const m = dog(seed, i, tick);
    if (m && m.x >= x0 && m.x <= x1 && m.y >= y0 && m.y <= y1) out.push(m);
  }
  const drift = BOARDER_SPEED * tick * DT;
  for (let i = Math.floor((y0 - drift) / BOARDER_GAP) - 1; i <= Math.floor((y1 - drift) / BOARDER_GAP); i++) {
    const m = boarder(seed, i, tick);
    if (m && m.x >= x0 && m.x <= x1 && m.y >= y0 && m.y <= y1) { m.z = hopHeight(seed, m.x, m.y); out.push(m); }
  }
  return out;
}
