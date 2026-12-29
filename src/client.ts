import {
  AIR, ASLEEP, BIG_YETI, CHASING, COCOA, CRASH, CUB, DT, EATEN, EATING, FLIP, HALF_WIDTH, NOTHING, PX_PER_M, SKI, SNACK, SNOWBALL,
  STUNNED, WAITING, WINS_NEEDED,
  canMove, isActive, moversIn, newSkier, obstaclesIn, pickTarget, stepSkier,
  type GameEvent, type Input, type Mover, type Result, type RosterMsg, type Skier, type Snapshot,
} from "./shared";
import { joinServer, type Link, type Listener, type Win } from "./link";
import { joinPeers } from "./peer";
import { hiss, isMuted, play, startSound, toggleMute } from "./sound";
import { COLORS, sprite } from "./sprites";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>("slope");
const ctx = cv.getContext("2d")!;
const FONT = "'Avenir Next', system-ui, sans-serif";
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

declare const ONLINE: boolean; // set by build.ts
/** True on the public site, which has no server: players connect to each other instead. */
const online = typeof ONLINE !== "undefined" && ONLINE;

// ---- room code and connection ----
/** This browser's own room. It is remembered, so two windows meet without copying a link. */
function ownRoom(): string {
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "BCDFGHJKMNPQRSTVWXZ2456789"[b % 26]).join("");
  try {
    const kept = localStorage.getItem("yeti-run-room") ?? "";
    if (/^[A-Z0-9]{6}$/.test(kept)) return kept;
    localStorage.setItem("yeti-run-room", fresh);
  } catch {}
  return fresh;
}
const params = new URLSearchParams(location.search);
let code = (params.get("room") ?? "").toUpperCase();
if (!/^[A-Z0-9]{4,8}$/.test(code)) {
  code = online ? ownRoom() : "PALS"; // on your own computer or network, everyone meets in the same room
  history.replaceState(null, "", `?room=${code}`);
}

let link: Link | null = null, reconnecting = 0, tries = 0, since = 0;
let room: RosterMsg | null = null;
let snap: Snapshot | null = null;
let snapAt = 0;

// ---- your own player: predicted here, corrected by the server ----
let me: Skier = newSkier(0), prev: Skier = { ...me };
let felt: Skier = { ...me }; // the last state whose sounds and effects have been played
let errX = 0, errY = 0, seq = 0, acc = 0, simTick = 0;
let pending: { seq: number; inp: Input }[] = [];

// ---- everything else: drawn where it should be by now ----
interface Drawn { x: number; y: number; z: number }
const drawn = new Map<number, Drawn>(), ballsDrawn = new Map<number, Drawn>();
let yetiDrawn: Drawn | null = null;
const tracks = new Map<number, { x: number; y: number; on: boolean }[]>();
let puffs: { x: number; y: number; vx: number; vy: number; life: number; size: number }[] = [];
let popups: { x: number; y: number; text: string; color: string; life: number }[] = [];
let cam = { x: 0, y: 0 };

function reset(s: Snapshot) {
  pending = []; errX = errY = 0;
  me = { ...s.you }; prev = { ...me }; felt = { ...me };
  drawn.clear(); ballsDrawn.clear(); tracks.clear();
  puffs = []; popups = []; yetiDrawn = null;
}

function connect(name: string, wins: Win[] = []) {
  since = performance.now();
  const on: Listener = {
    message(m) {
      if (performance.now() - since > 5000) tries = 0;
      if (m.t === "room") { room = m; renderPanel(); } else onSnapshot(m);
    },
    closed(reason, again) {
      // Whoever takes over the room gives everyone their wins back.
      const keep = !room ? wins : room.champion ? [] : room.players.map((p) => ({ name: p.name, wins: p.wins }));
      link = null; room = null; snap = null;
      drawn.clear(); tracks.clear(); yetiDrawn = null;
      hiss(0, 0);
      document.body.classList.remove("racing");
      if (!again || ++tries > 4) return renderPanel(`${reason}. Join again to get back on the slope.`);
      reconnecting = window.setTimeout(() => { reconnecting = 0; connect(name, keep); }, 150 + Math.random() * 900 * tries);
      renderPanel(`${reason}. Reconnecting…`);
    },
    changed: () => renderPanel(),
  };
  link = online ? joinPeers(code, name, wins, on) : joinServer(code, name, on);
}

function onSnapshot(s: Snapshot) {
  const old = snap;
  snap = s;
  snapAt = performance.now();
  if (!old || old.seed !== s.seed || (old.phase !== "countdown" && s.phase === "countdown")) reset(s);

  pending = pending.filter((p) => p.seq > s.ack);
  simTick = s.tick + pending.length;
  const fixed: Skier = { ...s.you };
  if (predicting()) pending.forEach((p, i) => stepSkier(fixed, p.inp, s.seed, s.tick + 1 + i));
  const dx = me.x - fixed.x, dy = me.y - fixed.y;
  if (Math.hypot(dx, dy) > 90) { errX = errY = 0; prev = { ...fixed }; }
  else { errX += dx; errY += dy; prev.x -= dx; prev.y -= dy; prev.z += fixed.z - me.z; }
  if (fixed.st === CUB && me.st !== CUB) hint(coarse ? "You're a little yeti now. Knock skiers over! Tap to pounce." : "You're a little yeti now. Knock skiers over! Space pounces, Shift sprints.", 4500);
  me = fixed;
  ownEffects();

  for (const o of s.others) {
    const was = old?.others.find((p) => p.id === o.id);
    if (was && o.st === CRASH && was.st !== CRASH) { puff(o.x, o.y, 12, 80); play("crash", 0.6 * loudness(o.x, o.y)); }
  }
  for (const e of s.ev) onEvent(e);
  if (old) onChange(old, s);
}

function onChange(old: Snapshot, s: Snapshot) {
  if (old.phase !== s.phase) {
    document.body.classList.toggle("racing", s.phase !== "lobby");
    if (s.phase === "race") { banner("Go!", 900); play("go"); }
    if (s.phase === "finish" && isActive(s.you)) play("win");
    if (s.phase !== "countdown") renderPanel(); else $("menu").hidden = true;
  }
  if (s.phase === "countdown") {
    const n = Math.max(1, Math.ceil(s.count));
    if (old.phase !== "countdown" || n !== Math.max(1, Math.ceil(old.count))) { banner(String(n), 1100); play("beep"); }
  }
  if (s.phase === "lobby") return;
  if (old.yeti.mode === ASLEEP && s.yeti.mode !== ASLEEP) { banner("The yeti is awake", 1800); play("roar", 0.9); }
  if (old.yeti.mode !== EATING && s.yeti.mode === EATING && s.yeti.target > 0) {
    const mine = s.yeti.target === room?.you;
    puff(s.yeti.x, s.yeti.y, 26, 130);
    banner(mine ? "The yeti got you" : `The yeti got ${nameOf(s.yeti.target)}`, 2000);
    play("chomp", mine ? 1 : 0.6);
    if (mine) play("lose", 0.8);
  }
}

function onEvent(e: GameEvent) {
  const you = room?.you, vol = e.id === you || e.by === you ? 1 : loudness(e.x, e.y);
  if (e.k === "gift" && e.id === you) {
    popup(e.x, e.y, e.item === COCOA ? "Hot cocoa! Full boost" : e.item === SNACK ? "Yeti snack" : "Snowball", "#a02f7f");
    play(e.item === COCOA ? "cocoa" : "gift");
    if (e.item !== COCOA) hintOnce(e.item === SNACK ? "snack" : "ball", `${coarse ? "Tap Use" : "Press E"} to ${e.item === SNACK ? "drop the snack and distract the yeti" : "throw your snowball at whoever is marked in red"}.`);
  } else if (e.k === "throw") { puff(e.x, e.y - 12, 5, 60); play("throw", vol); }
  else if (e.k === "nobody") { if (e.id === you) { popup(e.x, e.y, "No one in range yet", "#59628a"); play("hop", 0.4); } }
  else if (e.k === "dodge") {
    play("throw", vol * 0.6);
    if (e.id === you) popup(e.x, e.y, "Dodged a snowball!", "#2b5fae");
    else if (e.by === you) popup(e.x, e.y, `${nameOf(e.id)} jumped it!`, "#59628a");
  }
  else if (e.k === "snack") { banner("The yeti stopped for a snack", 1800); play("chomp", 0.7); }
  else if (e.k === "hit") {
    puff(e.x, e.y - 8, 26, 130);
    play("splat", vol);
    if (e.id === you) popup(e.x, e.y, `Snowball from ${nameOf(e.by)}!`, "#2b5fae");
    else if (e.by === you) popup(e.x, e.y, e.id === BIG_YETI ? "Stunned the yeti!" : `Hit ${nameOf(e.id)}!`, "#2b5fae");
  } else if (e.k === "tackle") {
    puff(e.x, e.y, 18, 110);
    play("tackle", vol);
    if (e.id === you) banner(`${nameOf(e.by)} knocked you over`, 1500);
    else if (e.by === you) banner(`You knocked ${nameOf(e.id)} over`, 1500);
  }
}

const predicting = () => !!snap && (snap.phase === "race" || snap.phase === "finish") && canMove(snap.you);
const nameOf = (id: number) => room?.players.find((p) => p.id === id)?.name ?? "someone";
const tintOf = (id: number) => COLORS[room?.players.find((p) => p.id === id)?.color ?? 0]!;
const loudness = (x: number, y: number) => clamp(1 - Math.hypot(x - cam.x, y - cam.y) / 420, 0, 1);

// ---- controls ----
const coarse = matchMedia("(pointer: coarse)").matches;
const keys = new Set<string>();
let hop = false, use = false, touchX: number | null = null, touchBoost = false, touchStart = 0;
const typing = () => document.activeElement instanceof HTMLInputElement;
addEventListener("keydown", (e) => {
  if (typing() || e.metaKey || e.ctrlKey || e.altKey) return;
  const racing = snap && snap.phase !== "lobby";
  if (racing && (e.code === "Space" || e.code.startsWith("Arrow"))) e.preventDefault();
  if (racing && !e.repeat) {
    if (["Space", "ArrowUp", "KeyW"].includes(e.code)) hop = true;
    if (["KeyE", "ArrowDown", "KeyS"].includes(e.code)) use = true;
  }
  if (e.code === "KeyM" && !e.repeat) mute();
  if (e.code === "Enter" && !e.repeat && snap?.phase === "lobby" && document.activeElement === document.body) start();
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); touchX = null; touchBoost = false; });
cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); touchX = e.clientX; touchStart = performance.now(); });
cv.addEventListener("pointermove", (e) => { if (touchX !== null) touchX = e.clientX; });
cv.addEventListener("pointerup", () => { if (performance.now() - touchStart < 180) hop = true; touchX = null; });
cv.addEventListener("pointercancel", () => { touchX = null; });
const bb = $("boostBtn");
bb.addEventListener("pointerdown", (e) => { e.preventDefault(); bb.setPointerCapture(e.pointerId); touchBoost = true; });
for (const ev of ["pointerup", "pointercancel"]) bb.addEventListener(ev, () => { touchBoost = false; });
$("itemBtn").addEventListener("pointerdown", (e) => { e.preventDefault(); use = true; });

function mute() { $("mute").textContent = toggleMute() ? "Sound is off" : "Sound is on"; }

function readInput(): Input {
  let turn = Number(keys.has("ArrowRight") || keys.has("KeyD")) - Number(keys.has("ArrowLeft") || keys.has("KeyA"));
  if (touchX !== null) {
    const from = touchX - ((me.x - cam.x) * scale + innerWidth / 2);
    if (me.st === AIR && me.big) turn = performance.now() - touchStart < 180 ? 0 : Math.sign(from); // a quick tap is a flip, not a spin
    else turn = Math.round(clamp((clamp(from / (innerWidth * 0.28), -1.2, 1.2) - me.a) * 5, -1, 1) * 100) / 100;
  }
  const inp = { turn, boost: touchBoost || keys.has("ShiftLeft") || keys.has("ShiftRight"), jump: hop, use };
  hop = use = false;
  return inp;
}

let tricksDone = 0;
function tick() {
  if (!predicting() || !link?.open) return;
  const inp = readInput();
  seq++;
  simTick++;
  link.send({ t: "in", seq, ...inp });
  pending.push({ seq, inp });
  if (pending.length > 45) pending.shift();
  prev = { ...me };
  stepSkier(me, inp, snap!.seed, simTick);
  ownEffects();
}

/** Sounds and snow for what your own player just did, whether this browser or the server saw it first. */
function ownEffects() {
  const was = felt;
  felt = { ...me };
  if (me.st === CRASH && isActive(was) && was.st !== CRASH) {
    if (was.trick) popup(me.x, me.y, "Landed mid-trick!", "#c0342f");
    crashEffect(me.x, me.y);
  }
  if (me.st === AIR && was.st === SKI) {
    play(me.big ? "launch" : "hop");
    if (me.big && tricksDone < 3) hint(coarse ? "Tap to flip, or hold a side to spin" : "Space to flip, ← → to spin", 1100);
  }
  if (me.combo > was.combo && me.st === AIR) play("trick");
  if (me.st === SKI && was.st === AIR) {
    play("land", was.big ? 0.9 : 0.5);
    puff(me.x, me.y, was.big ? 8 : 3, 50);
    if (me.style > was.style) {
      tricksDone++;
      const n = was.combo + (was.trick ? 1 : 0);
      popup(me.x, me.y, `${n > 1 ? `${n} tricks! ` : ""}+${me.style - was.style}`, "#b4530a");
      play("style");
    }
  }
  if (me.st === CUB && me.z > 0 && was.z === 0) play("hop", 0.8);
  if (me.st === CUB && me.speed < was.speed * 0.7 && me.timer <= 0) { puff(me.x, me.y, 6, 60); play("land"); }
  if (me.st === SKI && (Math.abs(me.a) > 0.7 || me.hot)) puff(me.x - Math.sign(me.a) * 5, me.y, 1, 30);
}

function crashEffect(x: number, y: number) { puff(x, y, 16, 90); play("crash"); }

// ---- drawing ----
let scale = 2, W = 0, H = 0;
function resize() {
  const dpr = devicePixelRatio || 1;
  cv.width = Math.round(innerWidth * dpr);
  cv.height = Math.round(innerHeight * dpr);
  scale = clamp(Math.round(innerHeight / 180) / 2, 1.6, 4);
  W = innerWidth / scale;
  H = innerHeight / scale;
}
addEventListener("resize", resize);
resize();

function puff(x: number, y: number, n: number, force: number) {
  for (let i = 0; i < n && puffs.length < 160; i++) {
    const a = Math.random() * 6.28, v = force * (0.3 + Math.random() * 0.7);
    puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 15, life: 0.35 + Math.random() * 0.35, size: 1 + Math.round(Math.random() * 2) });
  }
}
function popup(x: number, y: number, text: string, color: string) { popups.push({ x, y: y - 26, text, color, life: 1.4 }); }

function glide(d: Drawn | undefined, x: number, y: number, z: number, vx: number, vy: number, lead: number, dt: number): Drawn {
  const tx = x + vx * lead, ty = y + vy * lead;
  if (!d || Math.hypot(d.x - tx, d.y - ty) > 160) return { x: tx, y: ty, z };
  const k = 1 - Math.exp(-14 * dt);
  d.x += vx * dt; d.y += vy * dt;
  d.x += (tx - d.x) * k; d.y += (ty - d.y) * k; d.z += (z - d.z) * Math.min(1, 25 * dt);
  return d;
}

interface Body { id: number; x: number; y: number; z: number; a: number; st: number; safe: number; slow: number; trick: number; tp: number }

let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc = Math.min(acc + dt, DT * 4);
  while (acc >= DT) { acc -= DT; tick(); }
  draw(dt, now);
}

function draw(dt: number, now: number) {
  const t = predicting() ? acc / DT : 1;
  errX *= Math.exp(-12 * dt);
  errY *= Math.exp(-12 * dt);
  const mine: Body = { ...me, id: room?.you ?? 0, x: lerp(prev.x, me.x, t) + errX, y: lerp(prev.y, me.y, t) + errY, z: lerp(prev.z, me.z, t) };

  const live = !!snap && snap.phase !== "lobby";
  const lead = live ? Math.min(0.3, (now - snapAt) / 1000 + pending.length * DT) : 0;
  const bodies: Body[] = [];
  if (snap && snap.you.st !== WAITING) bodies.push(mine);
  const ids = new Set<number>();
  for (const o of snap?.others ?? []) {
    ids.add(o.id);
    if (o.st === WAITING) continue;
    const d = glide(drawn.get(o.id), o.x, o.y, o.z, o.vx, o.vy, lead, dt);
    drawn.set(o.id, d);
    bodies.push({ ...o, ...d, safe: 0 });
  }
  for (const id of drawn.keys()) if (!ids.has(id)) drawn.delete(id);
  if (snap && snap.yeti.mode !== ASLEEP) {
    const y = snap.yeti;
    yetiDrawn = glide(yetiDrawn ?? undefined, y.x, y.y, 0, y.vx, y.vy, lead, dt);
  } else yetiDrawn = null;
  const movers = live && snap!.phase !== "countdown"
    ? moversAt(predicting() ? simTick - 1 + t : snap!.tick + (now - snapAt) / 1000 / DT) : [];

  // Watch your own player, or whoever is most at risk if you are only watching.
  let focus = { x: live ? mine.x : 0, y: mine.y };
  let chaseCam = false;
  if (live && !canMove(snap!.you) && snap!.you.st !== EATEN) {
    const alive = bodies.filter((b) => b.id !== mine.id && isActive(b)).sort((a, b) => a.y - b.y)[0];
    if (alive) { focus = alive; chaseCam = true; }
  }
  const k = chaseCam ? 1 - Math.exp(-5 * dt) : 1;
  const edge = Math.max(0, HALF_WIDTH + 40 - W / 2);
  const cx = clamp(focus.x, -edge, edge), cy = focus.y + H * 0.14;
  cam.x = lerp(cam.x, cx, Math.abs(cam.x - cx) > 900 ? 1 : k);
  cam.y = lerp(cam.y, cy, Math.abs(cam.y - cy) > 1500 ? 1 : k);

  const dpr = devicePixelRatio || 1, px = scale * dpr;
  const snapPx = (v: number) => Math.round(v * px) / px;
  const ox = snapPx(cam.x - W / 2), oy = snapPx(cam.y - H / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#eef3fc";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(px, 0, 0, px, -ox * px, -oy * px);
  ctx.imageSmoothingEnabled = false;
  drawGround(ox, oy);

  for (const b of bodies) leaveTrack(b);
  drawTracks(oy);

  // Everything that stands on the snow, drawn from the top of the screen down.
  const items: { y: number; go: () => void }[] = [];
  const put = (img: HTMLCanvasElement, x: number, y: number, sh: number, lift = 0, size = 1, turn = 0) => {
    ctx.fillStyle = "rgb(92 116 176 / .26)";
    ctx.beginPath(); ctx.ellipse(x + sh * 0.35, y, sh, sh * 0.32, 0, 0, 7); ctx.fill();
    const w = img.width * size, h = img.height * size, left = snapPx(x - w / 2), top = snapPx(y - h + 2 - lift);
    if (!turn) { ctx.drawImage(img, left, top, w, h); return; }
    ctx.save();
    ctx.translate(left + w / 2, top + h / 2);
    ctx.rotate(turn);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  if (snap) for (const o of obstaclesIn(snap.seed, ox - 30, oy - 20, ox + W + 30, oy + H + 60)) {
    const flat = o.kind === "ramp" || o.kind === "drift", img = sprite(o.kind);
    items.push({ y: flat ? -1e9 + o.y : o.y, go: () => flat
      ? ctx.drawImage(img, Math.round(o.x - img.width / 2), Math.round(o.y + 4 - img.height))
      : put(img, Math.round(o.x), Math.round(o.y), o.kind === "pine" ? 13 : o.kind === "tree" ? 10 : 7) });
  }
  for (const side of [-1, 1]) // the forest that marks the edge of the slope
    for (let r = Math.floor((oy - 20) / 26); r <= (oy + H + 60) / 26; r++)
      for (let c = 0; c < 4; c++) {
        const h = Math.imul(r * 31 + c * 977 + side * 7, 2246822519) >>> 0;
        const x = side * (HALF_WIDTH + 26 + c * 30 + (h % 16)), y = r * 26 + ((h >>> 8) % 18);
        if (x > ox - 20 && x < ox + W + 20) items.push({ y, go: () => put(sprite(h & 4096 ? "pine" : "tree"), x, y, 11) });
      }
  const onScreen = (y: number) => y > oy - 40 && y < oy + H + 60;
  const beat = Math.floor(now / 130) % 2 === 1;
  for (const [id, x, y] of snap?.gifts ?? [])
    if (onScreen(y)) items.push({ y, go: () => put(sprite("gift"), x, y, 7, 1.5 + 1.5 * Math.sin(now / 220 + id)) });
  for (const [, x, y] of snap?.snacks ?? []) if (onScreen(y)) items.push({ y, go: () => put(sprite("snack"), x, y, 7) });
  for (const m of movers) items.push({ y: m.y, go: () => m.kind === "dog"
    ? put(sprite(beat ? "dog" : "dog2", m.dir < 0), m.x, m.y, 8)
    : put(sprite("boarder", m.dir < 0), m.x, m.y, 7, m.z) });
  const flying = new Set<number>();
  for (const [id, x, y, z, vx, vy] of snap?.balls ?? []) {
    flying.add(id);
    const d = glide(ballsDrawn.get(id), x, y, z, vx, vy, lead, dt);
    ballsDrawn.set(id, d);
    puff(d.x, d.y - d.z - 5, 1, 14); // a trail, so white on white can be followed
    items.push({ y: 1e9, go: () => put(sprite("ball"), d.x, d.y, 6, d.z, 1.75) });
  }
  for (const id of ballsDrawn.keys()) if (!flying.has(id)) ballsDrawn.delete(id);

  for (const b of bodies) {
    if (b.st === EATEN || (b.safe > 0 && b.st === SKI && Math.floor(now / 90) % 2)) continue;
    items.push({ y: b.y, go: () => {
      if (b.st === CUB) put(sprite("cub", beat, tintOf(b.id)), b.x, b.y, 8, b.z + (beat ? 1 : 0));
      else {
        const { name, flip, turn } = pose(b);
        put(sprite(name, flip, tintOf(b.id)), b.x, b.y, 6, b.z, 1, turn);
      }
      if (b.slow > 0) { // caked in snow
        ctx.fillStyle = "#fff";
        for (const [sx, sy, w] of [[-4, -17, 7], [-6, -12, 4], [1, -10, 5], [-3, -6, 4]] as const) ctx.fillRect(snapPx(b.x + sx), snapPx(b.y + sy - b.z), w, 2);
      }
    } });
  }
  if (yetiDrawn && snap) {
    const y = yetiDrawn, mode = snap.yeti.mode;
    items.push({ y: y.y + 0.5, go: () => {
      if (mode === EATING) put(sprite("yetiChew"), y.x, y.y, 16, beat ? 1 : 0, 1.5);
      else put(sprite("yeti", mode === CHASING && beat), y.x, y.y, 16, mode === CHASING && beat ? 2 : 0, 1.5);
      if (mode === STUNNED) for (let i = 0; i < 4; i++) {
        ctx.fillStyle = "#f2a20c";
        ctx.fillRect(snapPx(y.x + Math.cos(now / 160 + i * 1.57) * 15 - 1), snapPx(y.y - 38 + Math.sin(now / 160 + i * 1.57) * 4), 3, 3);
      }
    } });
  }
  items.sort((a, b) => a.y - b.y).forEach((i) => i.go());

  puffs = puffs.filter((p) => (p.life -= dt) > 0);
  for (const p of puffs) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 70 * dt;
    ctx.fillStyle = "#b9caea"; ctx.fillRect(Math.round(p.x), Math.round(p.y) + 1, p.size, p.size);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
  aim = live && me.item === SNOWBALL && isActive(me) ? findAim(mine, bodies) : null;
  if (aim) drawAim(aim);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (live && me.slow > 0) drawSnowOnScreen(Math.min(1, me.slow));
  drawLabels(bodies, mine.id, live, ox, oy, dt);
  if (live) hud(bodies);
  $("hud").hidden = !live;
  ambience(live, movers, now);
}

/** Dogs and snowboarders between two ticks. */
function moversAt(time: number): Mover[] {
  const a = Math.floor(time), y0 = cam.y - H, y1 = cam.y + H;
  const next = new Map(moversIn(snap!.seed, a + 1, -500, y0 - 20, 500, y1 + 20).map((m) => [m.kind + m.id, m]));
  return moversIn(snap!.seed, a, -500, y0, 500, y1).map((m) => {
    const n = next.get(m.kind + m.id) ?? m;
    return { ...m, x: lerp(m.x, n.x, time - a), y: lerp(m.y, n.y, time - a), z: lerp(m.z, n.z, time - a) };
  });
}

function pose(b: Body): { name: string; flip: boolean; turn: number } {
  if (b.st === CRASH) return { name: "crash", flip: b.a < 0, turn: 0 };
  if (b.st === AIR) {
    if (b.trick === FLIP) return { name: "air", flip: false, turn: (-Math.round(b.tp * 8) * Math.PI) / 4 };
    if (b.trick) {
      const quarter = Math.floor(b.tp * 4) % 4;
      return { name: ["air", "airSide", "airBack", "airSide"][quarter]!, flip: (quarter === 3) !== b.trick < 0, turn: 0 };
    }
    return { name: "air", flip: false, turn: 0 };
  }
  const lean = Math.abs(b.a);
  return { name: lean < 0.2 ? "straight" : lean < 0.85 ? "turn" : "hard", flip: b.a < 0, turn: 0 };
}

function drawGround(ox: number, oy: number) {
  ctx.fillStyle = "#e4ecf9"; // soft rolls in the snow
  for (let gy = Math.floor(oy / 90); gy <= (oy + H) / 90; gy++)
    for (let gx = Math.floor(ox / 150) - 1; gx <= (ox + W) / 150; gx++) {
      const h = Math.imul(gx * 73 + gy * 179, 2654435761) >>> 0;
      ctx.fillRect(gx * 150 + (h % 100), gy * 90 + ((h >>> 8) % 70), 26 + ((h >>> 16) % 50), 2);
    }
  ctx.fillStyle = "#dbe5f6";
  ctx.fillRect(-HALF_WIDTH - 600, oy, 586, H);
  ctx.fillRect(HALF_WIDTH + 14, oy, 600, H);
  if (oy > 40 || !snap) return;
  ctx.fillStyle = "#e5484d";
  ctx.fillRect(-150, 12, 300, 2);
  ctx.fillStyle = "#1d2340";
  for (const x of [-152, 149]) ctx.fillRect(x, -26, 3, 40);
  ctx.fillRect(-152, -36, 304, 13);
  ctx.fillStyle = "#fff"; ctx.font = `800 9px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("YETI RUN", 0, -26.2);
}

function leaveTrack(b: Body) {
  let tr = tracks.get(b.id);
  if (!tr) tracks.set(b.id, (tr = []));
  const end = tr.at(-1);
  if (end && Math.hypot(end.x - b.x, end.y - b.y) < 5) return;
  tr.push({ x: b.x, y: b.y, on: b.st === SKI });
  if (tr.length > 90) tr.shift();
}

function drawTracks(oy: number) {
  ctx.fillStyle = "#c3d2ee";
  for (const tr of tracks.values())
    for (let i = 1; i < tr.length; i++) {
      const p = tr[i - 1]!, q = tr[i]!;
      if (!p.on || !q.on || q.y < oy - 10) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 1.5));
      for (let j = 0; j < n; j++) {
        const x = Math.round(lerp(p.x, q.x, j / n)), y = Math.round(lerp(p.y, q.y, j / n));
        ctx.fillRect(x - 3, y, 1, 2);
        ctx.fillRect(x + 2, y, 1, 2);
      }
    }
}

interface Aim { id: number; x: number; y: number }
let aim: Aim | null = null;
/** Whoever your snowball would go for right now. */
function findAim(mine: Body, bodies: Body[]): Aim | null {
  const foes: Aim[] = bodies.filter((b) => b.id !== mine.id && canMove(b));
  if (yetiDrawn && snap!.yeti.mode === CHASING) foes.push({ id: BIG_YETI, x: yetiDrawn.x, y: yetiDrawn.y });
  return pickTarget(mine, foes);
}

function drawAim(at: Aim) {
  const r = at.id === BIG_YETI ? 22 : 13, cy = at.y - (at.id === BIG_YETI ? 16 : 8);
  ctx.fillStyle = "#e5484d";
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    ctx.fillRect(Math.round(at.x + sx * r) - (sx > 0 ? 5 : 0), Math.round(cy + sy * r), 5, 1.5);
    ctx.fillRect(Math.round(at.x + sx * r) - (sx > 0 ? 1.5 : 0), Math.round(cy + sy * r) - (sy > 0 ? 3.5 : 0), 1.5, 5);
  }
}

/** Snow on your goggles after a hit: thick at the edges, clear in the middle so you can still steer. */
function drawSnowOnScreen(strength: number) {
  const unit = Math.min(innerWidth, innerHeight) / 100;
  for (let i = 0; i < 26; i++) {
    const h = Math.imul(i + 3, 2654435761) >>> 0, angle = (i / 26) * 6.283 + (h % 100) / 400;
    const reach = 0.86 + ((h >>> 8) % 100) / 350, r = unit * (4 + ((h >>> 16) % 100) / 9) * (0.5 + 0.5 * strength);
    const x = innerWidth / 2 + Math.cos(angle) * reach * innerWidth / 2, y = innerHeight / 2 + Math.sin(angle) * reach * innerHeight / 2;
    ctx.globalAlpha = 0.95 * strength;
    ctx.fillStyle = "#c3d2ee"; ctx.beginPath(); ctx.arc(x + 2, y + 4, r, 0, 7); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function label(text: string, x: number, y: number, color: string, size: number) {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.lineWidth = 4; ctx.strokeStyle = "rgb(255 255 255 / .9)"; ctx.lineJoin = "round";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

/** Names, floating scores, and arrows pointing to anyone off screen. */
function drawLabels(bodies: Body[], you: number, live: boolean, ox: number, oy: number, dt: number) {
  ctx.textAlign = "center";
  for (const b of bodies) {
    if (b.st === EATEN || (b.id === you && live)) continue;
    const x = (b.x - ox) * scale, y = (b.y - oy) * scale;
    if (x > 0 && x < innerWidth && y > 0 && y < innerHeight + 20) label(nameOf(b.id), x, y - (22 + b.z) * scale, "#1d2340", 13);
    else if (live) arrow(x, y, tintOf(b.id), aim?.id === b.id);
  }
  if (aim?.id === BIG_YETI) {
    const x = (aim.x - ox) * scale, y = (aim.y - oy) * scale;
    if (x < 0 || x > innerWidth || y < 0) arrow(x, y, "#93a3dd", true);
  }
  popups = popups.filter((p) => (p.life -= dt) > 0);
  for (const p of popups) {
    // Score text keeps up with you instead of being left behind up the hill.
    if (predicting()) p.y += (me.y - prev.y) * (dt / DT);
    p.y -= 14 * dt;
    ctx.globalAlpha = Math.min(1, p.life * 2.5);
    label(p.text, clamp((p.x - ox) * scale, 110, innerWidth - 110), clamp((p.y - oy) * scale, 165, innerHeight - 90), p.color, 21);
    ctx.globalAlpha = 1;
  }
}

function arrow(x: number, y: number, color: string, marked = false) {
  const ex = clamp(x, 26, innerWidth - 26), ey = clamp(y, 26, innerHeight - 26);
  ctx.save();
  ctx.translate(ex, ey);
  if (marked) { ctx.strokeStyle = "#e5484d"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.stroke(); }
  ctx.rotate(Math.atan2(y - ey, x - ex));
  ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath();
  ctx.fillStyle = color; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke(); ctx.fill();
  ctx.restore();
}

const yetiGap = () => (snap && snap.yeti.mode !== ASLEEP && isActive(me) && yetiDrawn ? Math.hypot(me.x - yetiDrawn.x, me.y - yetiDrawn.y) / PX_PER_M : -1);

let hudAt = 0, shownItem = -1;
function hud(bodies: Body[]) {
  $("boost").querySelector("i")!.style.transform = `scaleX(${me.boost})`;
  if (performance.now() - hudAt < 100) return;
  hudAt = performance.now();
  $("boost").hidden = !canMove(me);
  $("distance").querySelector("b")!.textContent = String(Math.max(0, Math.floor(me.y / PX_PER_M)));
  $("style").textContent = me.style ? `${me.style} style` : "";
  const item = isActive(me) ? me.item : NOTHING;
  if (item !== shownItem) {
    shownItem = item;
    $("item").hidden = $("itemBtn").hidden = item === NOTHING;
    if (item !== NOTHING) {
      const g = $("item").querySelector("canvas")!.getContext("2d")!, img = sprite(item === SNACK ? "snack" : "ball");
      g.clearRect(0, 0, 12, 12);
      g.drawImage(img, Math.floor((12 - img.width) / 2), Math.floor((12 - img.height) / 2));
    }
  }
  if (item !== NOTHING) {
    $("item").querySelector("span")!.textContent = item === SNACK ? "Yeti snack" : aim ? `Snowball at ${aim.id === BIG_YETI ? "the yeti" : nameOf(aim.id)}` : "Snowball, no one in range";
    $("item").classList.toggle("idle", item === SNOWBALL && !aim);
  }
  const rank = (b: Body) => (isActive(b) ? 0 : 1);
  $("standings").replaceChildren(...[...bodies].sort((a, b) => rank(a) - rank(b) || b.y - a.y).map((b) => {
    const li = document.createElement("li");
    li.append(nameOf(b.id) + (b.st === CUB ? " (yeti)" : b.id === room?.you ? " (you)" : ""), dot(tintOf(b.id)));
    li.className = b.st === EATEN ? "out" : "";
    return li;
  }));
  const m = $("yetiMeter"), gap = yetiGap();
  m.classList.toggle("on", gap >= 0);
  m.classList.toggle("near", gap >= 0 && gap < 15);
  if (gap >= 0) m.firstElementChild!.textContent = snap!.yeti.mode === STUNNED ? "Yeti stunned" : `Yeti ${Math.round(gap)} m away`;
}

let nextThump = 0, nextRoar = 0;
const barkedAt = new Map<number, number>();
function ambience(live: boolean, movers: Mover[], now: number) {
  hiss(live && me.st === SKI && snap!.phase !== "countdown" ? me.speed / 320 : 0, me.st === SKI ? Math.min(1, Math.abs(me.a)) : 0);
  if (!live) return;
  for (const m of movers) {
    if (m.kind !== "dog" || Math.hypot(m.x - me.x, m.y - me.y) > 110 || now - (barkedAt.get(m.id) ?? -1e9) < 6000) continue;
    barkedAt.set(m.id, now);
    play("bark", 0.6);
  }
  const gap = yetiGap();
  if (gap < 0 || gap > 32 || snap!.yeti.mode !== CHASING) return;
  if (now > nextThump) { nextThump = now + 260 + gap * 26; play("thump", 1 - gap / 45); }
  if (gap < 12 && now > nextRoar) { nextRoar = now + 5000; play("roar", 0.7); }
}

let bannerTimer = 0, hintTimer = 0;
function show(id: string, timer: number, text: string, ms: number): number {
  $(id).textContent = text;
  $(id).classList.add("on");
  clearTimeout(timer);
  return window.setTimeout(() => $(id).classList.remove("on"), ms);
}
function banner(text: string, ms: number) { bannerTimer = show("banner", bannerTimer, text, ms); }
function hint(text: string, ms: number) { hintTimer = show("hint", hintTimer, text, ms); }
const hinted = new Set<string>();
function hintOnce(key: string, text: string) { if (!hinted.has(key)) { hinted.add(key); hint(text, 3200); } }

// ---- lobby panel ----
function dot(color: string) {
  const i = document.createElement("i");
  i.style.setProperty("--c", color);
  return i;
}

function picture(name: string, color: number, w: number, h: number): HTMLCanvasElement {
  const img = sprite(name, false, COLORS[color] ?? COLORS[0]!), c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.setAttribute("aria-hidden", "true");
  c.getContext("2d")!.drawImage(img, Math.floor((w - img.width) / 2), h - img.height);
  return c;
}

interface Person { id: number; name: string; color: number; wins: number }
/** One line of the menu: who, how they did, and how many races they have won. */
function personRow(p: Person, detail: string, look: string, won: boolean, showWins: boolean) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const li = el("li", "", won ? "won" : ""), who = el("div");
  who.append(el("b", p.id === room?.you ? `${p.name} (you)` : p.name));
  if (detail) who.append(el("small", detail));
  li.append(picture(look, p.color, 18, 18), who);
  if (showWins) {
    const wins = el("div", "", "wins"), pips = el("div", "", "pips");
    pips.append(...Array.from({ length: WINS_NEEDED }, (_, i) => el("span", "", i < p.wins ? (won && i === p.wins - 1 ? "on new" : "on") : "")));
    wins.append(el("small", p.wins === 1 ? "1 win" : `${p.wins || "No"} wins`), pips);
    li.append(wins);
  }
  return li;
}

function bestSolo(metres: number): string {
  let best = 0;
  try {
    best = Number(localStorage.getItem("yeti-run-best")) || 0;
    if (metres > best) localStorage.setItem("yeti-run-best", String(metres));
  } catch {}
  return metres > best ? `You made it ${metres} m, your best yet!` : `You made it ${metres} m. Your best is ${best} m.`;
}

const RULE = `First to ${WINS_NEEDED} wins takes the match.`;
let headlineFor = "", headline = ["", ""];
/** The title and the line under it once a race is over. */
function summarize(results: Result[]): string[] {
  const key = JSON.stringify([results, room!.champion]);
  if (key === headlineFor) return headline;
  headlineFor = key;
  const winner = results.find((r) => r.won), first = results[0]!;
  if (!winner) {
    return (headline = results.length > 1 ? ["Nobody got away", RULE]
      : first.id === room!.you ? ["The yeti got you", bestSolo(first.metres)] : [`The yeti got ${first.name}`, `They made it ${first.metres} m.`]);
  }
  const mine = winner.id === room!.you, name = mine ? "You" : winner.name;
  const style = results.reduce((a, b) => (b.style > a.style ? b : a));
  const praise = style.style ? ` Best style: ${style.id === room!.you ? "you" : style.name}, with ${style.style}.` : "";
  const next = Math.max(0, ...room!.players.filter((p) => p.id !== winner.id).map((p) => p.wins));
  return (headline = room!.champion ? [`${name} ${mine ? "win" : "wins"} the match!`, `Final score: ${winner.wins} to ${next}.${praise}`] : [`${name} got away!`, RULE + praise]);
}

let peeking = "";
function peek(name: string) {
  if (peeking === name) return;
  peeking = name;
  const g = $<HTMLCanvasElement>("peek").getContext("2d")!;
  g.clearRect(0, 0, 22, 13);
  g.drawImage(sprite(name), 0, 0);
}

let helpFor: boolean | null = null;
function renderPanel(message = "") {
  const inLobby = !snap || snap.phase === "lobby", results = room?.results ?? [], players = room?.players ?? [];
  const over = results.length > 0;
  $("menu").hidden = !!room && !inLobby;
  $("form").hidden = !!room || reconnecting > 0;
  $<HTMLButtonElement>("join").disabled = !!link;
  $("lobby").hidden = !room;
  const [title, status] = over ? summarize(results) : ["Yeti Run", !room ? `Ski downhill together. The yeti eats whoever falls behind. You're joining room ${code}.`
    : `Room ${code}. ${players.length > 1 ? `Anyone here can start. ${RULE}` : "Race alone, or invite someone to race for wins."}`];
  $("title").textContent = title!;
  $("status").textContent = message || (link && !room ? `Connecting to room ${code}…` : status!);
  $("note").textContent = !room || !online ? "" : link?.alone ? "Can't reach the service that connects players, so it's just you for now. Still trying."
    : link?.hosting && players.length > 1 ? "Your browser is running this room, so keep this tab open." : "";
  $("start").firstElementChild!.textContent = room?.champion ? "New match" : over ? "Race again" : "Start the race";
  peek(over ? "yetiChew" : "yeti");
  if (helpFor !== over) { helpFor = over; $<HTMLDetailsElement>("help").open = !over; } // only when the screen changes, so it stays as you left it

  const here = new Map(players.map((p) => [p.id, p])), raced = new Set(results.map((r) => r.id));
  const showWins = players.length > 1 || results.length > 1;
  $("people").replaceChildren(
    ...results.map((r) => personRow({ ...r, wins: here.get(r.id)?.wins ?? r.wins }, `${r.metres} m${r.style ? `, ${r.style} style` : ""}${here.has(r.id) ? "" : ", left"}`, r.won ? "air" : "cub", r.won, showWins)),
    ...players.filter((p) => !raced.has(p.id)).map((p) => personRow(p, over ? "In the next race" : "", "straight", false, showWins)),
  );
}

for (const li of document.querySelectorAll<HTMLElement>("[data-art]")) {
  const name = li.dataset.art!, { width, height } = sprite(name, false, COLORS[0]), c = picture(name, 0, width, height);
  c.style.width = `${width * (width > 20 ? 1.75 : 2.25)}px`;
  li.prepend(c);
}

const nameBox = $<HTMLInputElement>("name");
try { nameBox.value = localStorage.getItem("yeti-run-name") ?? ""; } catch {}
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (link || reconnecting) return;
  try { localStorage.setItem("yeti-run-name", nameBox.value); } catch {}
  nameBox.blur();
  startSound();
  tries = 0;
  connect(nameBox.value);
  renderPanel();
});
function start() { $("start").blur(); startSound(); link?.send({ t: "start" }); }
$("start").addEventListener("click", start);
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(location.href); $("copy").textContent = "Link copied"; }
  catch { $("copy").textContent = "Copy it from the address bar"; }
  setTimeout(() => ($("copy").textContent = "Copy invite link"), 1800);
});
$("mute").textContent = isMuted() ? "Sound is off" : "Sound is on";
$("mute").addEventListener("click", () => { mute(); $("mute").blur(); });

// Browsers can keep a page alive after you leave it, which would leave a ghost skier in the race.
addEventListener("pagehide", () => { clearTimeout(reconnecting); link?.close(); });
// Coming back to a page the browser kept: start afresh, since its connection is gone.
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

renderPanel();
nameBox.focus();
requestAnimationFrame(frame);
