import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { startServer } from "../server";
import { buildSite } from "../build";
import { COUNTDOWN, FINISH_TIME, Room, YETI_WAKES, cleanName } from "../src/room";
import {
  AIR, BIG_YETI, CHASING, COCOA, CRASH, CUB, EATEN, EATING, FLIP, HALF_WIDTH, MAX_PLAYERS, NEUTRAL, NOTHING, SKI, SNACK, SNOWBALL,
  STUNNED, TICK, WAITING, WINS_NEEDED,
  moversIn, newSkier, obstacleAt, obstaclesIn, pickTarget, stepSkier, type Input, type Kind, type Obstacle, type Skier,
} from "../src/shared";
import { ART } from "../src/sprites";

const find = (seed: number, kind: Kind): Obstacle =>
  obstaclesIn(seed, -HALF_WIDTH, 500, HALF_WIDTH, 60000).find((o) => o.kind === kind)!;
const above = (o: Obstacle, gap: number, speed = 220) => Object.assign(newSkier(o.x, o.y - gap), { speed });
const run = (r: Room, seconds: number) => { for (let i = 0; i < Math.round(seconds * TICK); i++) r.step(); };

describe("slope", () => {
  test("same seed gives the same slope, different seeds differ", () => {
    const a = obstaclesIn(7, -400, 0, 400, 5000);
    expect(a.length).toBeGreaterThan(50);
    expect(obstaclesIn(7, -400, 0, 400, 5000)).toEqual(a);
    expect(obstaclesIn(8, -400, 0, 400, 5000)).not.toEqual(a);
  });
  test("the start is clear and every kind of obstacle turns up", () => {
    expect(obstaclesIn(7, -400, 0, 400, 390)).toEqual([]);
    expect(new Set(obstaclesIn(7, -400, 0, 400, 40000).map((o) => o.kind)).size).toBe(6);
  });
  test("obstacles stay inside their own cell", () => {
    for (let cy = 9; cy < 300; cy++) for (let cx = -8; cx < 8; cx++) {
      const o = obstacleAt(3, cx, cy);
      if (o) expect([Math.floor(o.x / 56), Math.floor(o.y / 56)]).toEqual([cx, cy]);
    }
  });
});

describe("skiing", () => {
  test("hitting a tree crashes you, then you get up", () => {
    const s = above(find(7, "tree"), 12);
    for (let i = 0; i < 4; i++) stepSkier(s, NEUTRAL, 7, 0);
    expect(s.st).toBe(CRASH);
    for (let i = 0; i < 45; i++) stepSkier(s, NEUTRAL, 7, 0);
    expect(s.st).toBe(SKI);
  });
  test("a hop clears a rock but not a tree", () => {
    for (const [kind, ok] of [["rock", true], ["tree", false]] as const) {
      const o = find(7, kind), s = above(o, 60);
      stepSkier(s, { ...NEUTRAL, jump: true }, 7, 0);
      let crashed = false;
      for (let i = 0; i < 12; i++) { stepSkier(s, NEUTRAL, 7, 0); crashed ||= s.st === CRASH; }
      expect(crashed).toBe(!ok);
    }
  });
  test("a ramp launches you with a little boost", () => {
    const s = above(find(7, "ramp"), 12);
    s.boost = 0.1;
    for (let i = 0; i < 3; i++) stepSkier(s, NEUTRAL, 7, 0);
    expect(s.st).toBe(AIR);
    expect(s.boost).toBeGreaterThan(0.2);
  });
  test("even at top speed nobody passes through a rock", () => {
    const o = find(7, "rock");
    for (let gap = 20; gap < 34; gap += 0.5) {
      const s = above(o, gap, 380);
      let crashed = false;
      for (let i = 0; i < 5; i++) { stepSkier(s, { ...NEUTRAL, boost: true }, 7, 0); crashed ||= s.st === CRASH; }
      expect(crashed).toBe(true);
    }
  });
  test("boost is faster and runs out; the slope has edges", () => {
    const s = newSkier(0);
    let top = 0;
    for (let i = 0; i < 80; i++) { s.y = 0; stepSkier(s, { ...NEUTRAL, boost: true }, 7, 0); top = Math.max(top, s.speed); }
    expect(top).toBeGreaterThan(290);
    expect(s.boost).toBeLessThan(0.25);
    for (let i = 0; i < 300; i++) { s.y = 0; stepSkier(s, { ...NEUTRAL, turn: 1 }, 7, 0); }
    expect(s.x).toBe(HALF_WIDTH);
  });
});

describe("tricks", () => {
  /** Launches off a ramp on an empty bit of slope and plays the given presses at the given ticks. */
  const jump = (presses: Record<number, Partial<Input>>, start: Partial<Skier> = {}) => {
    const s = Object.assign(newSkier(0), { st: AIR, big: true, vz: 180, speed: 220, boost: 0.1 }, start);
    for (let i = 0; i < 40 && s.st === AIR; i++) { s.y = 0; stepSkier(s, { ...NEUTRAL, ...presses[i] }, 7, 0); }
    return s;
  };
  test("a landed flip scores and refills boost; two tricks score more", () => {
    const one = jump({ 2: { jump: true } }), two = jump({ 1: { turn: 1 }, 10: { turn: -1 } }); // the second is pressed early and waits its turn
    expect([one.st, one.style, two.st, two.style]).toEqual([SKI, 150, SKI, 300]);
    expect(one.boost).toBeGreaterThan(0.4);
    expect(two.boost).toBeGreaterThan(one.boost);
  });
  test("landing in the middle of a trick is a crash and scores nothing", () => {
    const s = jump({ 22: { jump: true } });
    expect([s.st, s.style, s.pend, s.trick]).toEqual([CRASH, 0, 0, 0]);
  });
  test("you never do a trick by accident", () => {
    const held = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i, { turn: 1 }]));
    expect(jump(held, { held: 1 })).toMatchObject({ st: SKI, style: 0 }); // still steering from before the ramp
    expect(jump({ 33: { turn: 1 } })).toMatchObject({ st: SKI, style: 0 }); // getting ready to land
    expect(jump({ 2: { turn: 1 } }, { big: false, vz: 92 })).toMatchObject({ st: SKI, style: 0 }); // only a hop
  });
});

describe("dogs and snowboarders", () => {
  const seen = moversIn(7, 300, -400, 0, 400, 30000);
  test("both turn up, stay on the slope and move smoothly", () => {
    expect(new Set(seen.map((m) => m.kind)).size).toBe(2);
    for (let t = 0; t < 900; t++) {
      const now = moversIn(7, t, -400, 0, 400, 9000), next = new Map(moversIn(7, t + 1, -400, 0, 400, 9000).map((m) => [m.kind + m.id, m]));
      for (const m of now) {
        const n = next.get(m.kind + m.id);
        if (n) expect(Math.hypot(n.x - m.x, n.y - m.y)).toBeLessThan(7);
      }
    }
  });
  test("running into one is a crash, and you can hop a dog", () => {
    const dog = moversIn(7, 0, -400, 0, 400, 9000).find((m) => m.kind === "dog")!;
    const s = Object.assign(newSkier(dog.x, dog.y - 3), { speed: 220 });
    stepSkier(s, NEUTRAL, 7, 0);
    expect(s.st).toBe(CRASH);
    const over = Object.assign(newSkier(dog.x, dog.y - 3), { speed: 220, st: AIR, z: 12, vz: 10 });
    stepSkier(over, NEUTRAL, 7, 0);
    expect(over.st).toBe(AIR);
  });
});

describe("a race", () => {
  test("the yeti eats whoever is last and the survivor wins", () => {
    const r = new Room("TEST", () => 0.4);
    const a = r.join("Ann")!, b = r.join("Bo")!;
    expect(r.start()).toBe(true);
    expect(r.start()).toBe(false);
    run(r, COUNTDOWN + 0.1);
    expect(r.phase).toBe("race");
    for (let i = 0; i < 120 * TICK && r.phase === "race"; i++) {
      if (r.phase === "race") { b.s.st = CRASH; b.s.timer = 9; } // Bo never gets going
      r.step();
    }
    expect(r.time).toBeGreaterThan(YETI_WAKES);
    expect(b.s.st).toBe(EATEN);
    run(r, FINISH_TIME + 0.1);
    expect(r.phase).toBe("lobby");
    expect(r.results.map((x) => [x.name, x.won])).toEqual([["Ann", true], ["Bo", false]]);
    expect(a.s.st).not.toBe(EATEN);
    expect(r.start()).toBe(true);
    expect(b.s.st).toBe(SKI);
  });
  test("late arrivals wait, and join the next race", () => {
    const r = new Room("TEST", () => 0.4);
    r.join("Ann"); r.start(); run(r, COUNTDOWN + 1);
    const late = r.join("Late")!;
    expect(late.s.st).toBe(WAITING);
    run(r, 200);
    expect(r.phase).toBe("lobby");
    r.start();
    expect(late.s.st).toBe(SKI);
  });
  test("when everyone else leaves, the last skier wins", () => {
    const r = new Room("TEST", () => 0.4);
    const a = r.join("Ann")!, b = r.join("Bo")!;
    r.start(); run(r, COUNTDOWN + 2);
    r.leave(b.id); run(r, FINISH_TIME + 0.2);
    expect(r.results[0]).toMatchObject({ id: a.id, won: true });
  });
  test("sending extra inputs does not make you faster", () => {
    const r = new Room("TEST", () => 0.4);
    const a = r.join("Ann")!, b = r.join("Bo")!;
    r.start(); run(r, COUNTDOWN + 0.1);
    let seq = 0;
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 9; j++) r.pushInput(a.id, ++seq, NEUTRAL);
      r.pushInput(b.id, i + 1, NEUTRAL);
      r.step();
    }
    expect(Math.abs(a.s.y - b.s.y)).toBeLessThan(1);
  });
  const three = () => {
    const r = new Room("TEST", () => 0.4), ps = ["Ann", "Bo", "Cy"].map((n) => r.join(n)!);
    r.start(); run(r, COUNTDOWN + 0.1);
    return { r, ps: ps as [typeof ps[0], typeof ps[0], typeof ps[0]] };
  };
  test("an eaten skier comes back as a little yeti and can tackle, but not win", () => {
    const { r, ps: [a, b, c] } = three();
    for (let i = 0; i < 60 * TICK && b.s.st !== CUB; i++) { if (b.s.st < EATEN) { b.s.st = CRASH; b.s.timer = 9; } r.step(); }
    expect(b.s.st).toBe(CUB);
    expect(r.phase).toBe("race");
    r.events = [];
    Object.assign(b.s, { x: a.s.x, y: a.s.y - 5, timer: 0, z: 0 });
    Object.assign(a.s, { st: SKI, z: 0, safe: 0 });
    r.step();
    expect(a.s.st).toBe(CRASH);
    expect(r.events).toContainEqual(expect.objectContaining({ k: "tackle", id: a.id, by: b.id }));
    r.leave(a.id); run(r, FINISH_TIME + 0.2);
    expect(r.results.map((x) => [x.name, x.won])).toEqual([["Cy", true], ["Ann", false], ["Bo", false]]);
    expect(c.wins).toBe(1);
  });
  test("a snowball slows a skier, and stops the big yeti", () => {
    const { r, ps: [a, b] } = three();
    Object.assign(a.s, { x: 0, y: 1000, safe: 9, item: SNOWBALL }); Object.assign(b.s, { x: 40, y: 1200, safe: 9 });
    r.pushInput(a.id, 1, { ...NEUTRAL, use: true }); run(r, 1.2);
    expect(a.s.item).toBe(NOTHING);
    expect(b.s.slow).toBeGreaterThan(0);
    const solo = new Room("TEST", () => 0.4), me = solo.join("Ann")!;
    solo.start(); run(solo, COUNTDOWN + YETI_WAKES + 0.2);
    Object.assign(me.s, { safe: 99, st: SKI, item: SNOWBALL });
    Object.assign(solo.yeti, { x: me.s.x, y: me.s.y - 200 });
    solo.pushInput(me.id, 1, { ...NEUTRAL, use: true }); run(solo, 0.7);
    expect(solo.yeti.mode).toBe(STUNNED);
    run(solo, 2);
    expect(solo.yeti.mode).toBe(CHASING);
  });
  test("a snowball is kept when nobody is in range, reaches the yeti far behind, and can be hopped", () => {
    const solo = new Room("TEST", () => 0.4), me = solo.join("Ann")!;
    solo.start(); run(solo, COUNTDOWN + 1);
    me.s.item = SNOWBALL;
    solo.pushInput(me.id, 1, { ...NEUTRAL, use: true }); solo.step();
    expect([me.s.item, solo.balls.length]).toEqual([SNOWBALL, 0]);
    expect(solo.events).toContainEqual(expect.objectContaining({ k: "nobody", id: me.id }));
    run(solo, YETI_WAKES);
    Object.assign(me.s, { safe: 99, st: SKI, z: 0 }); Object.assign(solo.yeti, { x: me.s.x, y: me.s.y - 600 });
    solo.pushInput(me.id, 2, { ...NEUTRAL, use: true });
    for (let i = 0; i < TICK && solo.yeti.mode !== STUNNED; i++) solo.step();
    expect([me.s.item, solo.yeti.mode]).toEqual([NOTHING, STUNNED]);

    const { r, ps: [a, b] } = three();
    Object.assign(a.s, { x: 0, y: 1000, safe: 9, item: SNOWBALL }); Object.assign(b.s, { x: 40, y: 1100, safe: 9 });
    r.pushInput(a.id, 1, { ...NEUTRAL, use: true }); r.step(); r.events = [];
    for (let i = 0; i < TICK; i++) { Object.assign(b.s, { st: AIR, z: 30, vz: 0 }); r.step(); }
    expect(b.s.slow).toBe(0);
    expect(r.events).toContainEqual(expect.objectContaining({ k: "dodge", id: b.id, by: a.id }));
  });
  test("a snack distracts the yeti", () => {
    const r = new Room("TEST", () => 0.4), me = r.join("Ann")!;
    r.start(); run(r, COUNTDOWN + YETI_WAKES + 0.2);
    Object.assign(me.s, { safe: 99, st: SKI, item: SNACK });
    r.pushInput(me.id, 1, { ...NEUTRAL, use: true });
    for (let i = 0; i < 6 * TICK && r.yeti.mode !== EATING; i++) { me.s.safe = 99; r.step(); }
    expect(r.yeti).toMatchObject({ mode: EATING, target: 0 });
    expect(me.s.st).toBe(SKI);
    expect(r.snacks).toHaveLength(0);
  });
  test("gifts give an item, or cocoa when your hands are full", () => {
    const { r, ps: [a] } = three();
    for (const [had, got] of [[NOTHING, SNOWBALL], [SNOWBALL, COCOA]] as const) {
      Object.assign(a.s, { item: had, boost: 0.1, safe: 9, st: SKI, z: 0, a: 0 });
      (r as any).random = () => 0.9; r.events = [];
      r.gifts = [{ id: 1, x: a.s.x, y: a.s.y + 6 }];
      r.step();
      expect(r.events).toContainEqual(expect.objectContaining({ k: "gift", id: a.id, item: got }));
      expect(a.s.item).toBe(SNOWBALL);
    }
    expect(a.s.boost).toBe(1);
  });
  test("aiming prefers whoever is ahead, or right behind you", () => {
    const me = { x: 0, y: 0 }, ahead = { x: 0, y: 250 }, behind = { x: 0, y: -200 }, close = { x: 0, y: -90 }, far = { x: 0, y: 900 };
    expect(pickTarget(me, [behind, ahead, far])).toBe(ahead);
    expect(pickTarget(me, [close, ahead])).toBe(close);
    expect(pickTarget(me, [far])).toBeNull();
  });
  test("first to five wins the match; the next match starts from zero; wins survive a refresh", () => {
    const r = new Room("TEST", () => 0.4), a = r.join("Ann")!;
    let b = r.join("Bo")!;
    for (let n = 1; n <= WINS_NEEDED; n++) {
      expect(r.champion).toBe(0);
      r.start(); run(r, COUNTDOWN + 0.2);
      r.leave(b.id); run(r, FINISH_TIME + 0.2);
      expect(a.wins).toBe(n);
      b = r.join("Bo")!;
    }
    expect(r.champion).toBe(a.id);
    r.leave(a.id);
    const again = r.join("Ann")!;
    expect(again.wins).toBe(WINS_NEEDED);
    r.start();
    expect([again.wins, r.champion]).toEqual([0, 0]);
  });
  test("racing alone never counts towards the match", () => {
    const r = new Room("TEST", () => 0.4), a = r.join("Ann")!;
    r.start(); run(r, 200);
    expect([r.phase, a.wins, r.results.length]).toEqual(["lobby", 0, 1]);
  });
  test("rooms fill up and names are cleaned", () => {
    const r = new Room("TEST");
    for (let i = 0; i < MAX_PLAYERS; i++) expect(r.join("x")).not.toBeNull();
    expect(r.join("x")).toBeNull();
    expect(new Set([...r.players.values()].map((p) => p.color)).size).toBe(MAX_PLAYERS);
    expect(cleanName("  \u202eabc\n ")).toBe("abc");
    expect(cleanName("a".repeat(50))).toHaveLength(14);
    expect(cleanName({})).toBe("Skier");
  });
});

test("every row of a sprite is the same width", () => {
  for (const [name, rows] of Object.entries(ART)) expect([name, ...new Set(rows.map((r) => r.length))]).toHaveLength(2);
});

describe("the public version", () => {
  test("whoever takes over a room gives players their wins back", () => {
    const r = new Room("TEST"); r.remember([{ name: "Ann", wins: 3 }, { name: "Bo", wins: 0 }]);
    expect([r.join("Ann")!.wins, r.join("Bo")!.wins, r.join("Cy")!.wins]).toEqual([3, 0, 0]);
  });
  test("builds with relative links, so it works in a folder", async () => {
    const dir = `${process.env.TMPDIR ?? "/tmp"}/yeti-run-build-${process.pid}`;
    try {
      await buildSite(dir);
      const html = await Bun.file(`${dir}/index.html`).text(), js = html.match(/src="\.\/([^"]+\.js)"/)?.[1];
      expect(js).toBeTruthy();
      expect(html).toMatch(/href="\.\/[^"]+\.css"/);
      expect(await Bun.file(`${dir}/${js}`).text()).toContain("wss://0.peerjs.com");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});

describe("server", () => {
  let s: ReturnType<typeof startServer>, base: string;
  beforeAll(() => { s = startServer({ port: 0 }); base = `localhost:${s.server.port}`; });
  afterAll(() => s.stop());

  function client(room: string, name: string, origin = `http://${base}`) {
    const ws = new WebSocket(`ws://${base}/ws`, { headers: { origin } } as any);
    const c = { ws, room: null as any, snap: null as any, closed: null as any };
    ws.onopen = () => ws.send(JSON.stringify({ t: "join", room, name }));
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); m.t === "room" ? (c.room = m) : (c.snap = m); };
    ws.onclose = (e) => { c.closed = e; };
    return c;
  }
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 300; i++) { if (ok()) return; await Bun.sleep(20); }
    throw new Error("timed out");
  };

  test("serves the page", async () => {
    const res = await fetch(`http://${base}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Yeti Run");
    expect((await fetch(`http://${base}/server.ts`)).status).toBe(404);
  });
  test("friends in one room see each other move; another room does not", async () => {
    const a = client("PALS", "Ann"), b = client("pals", "Bo"), c = client("ELSE", "Cy");
    await until(() => a.room?.players.length === 2 && b.room?.players.length === 2 && c.room);
    expect(c.room.players).toHaveLength(1);
    b.ws.send(JSON.stringify({ t: "start" }));
    await until(() => a.snap?.phase === "race" && b.snap?.phase === "race");
    expect(a.snap.seed).toBe(b.snap.seed);
    expect(c.snap.phase).toBe("lobby");
    for (let i = 1; i <= 20; i++) { a.ws.send(JSON.stringify({ t: "in", seq: i, turn: 1 })); await Bun.sleep(30); }
    const start = a.snap.you.x;
    await until(() => b.snap.others[0].x > start && b.snap.others[0].y > 30);
    a.ws.close();
    await until(() => b.room.players.length === 1);
    b.ws.close(); c.ws.close();
    await until(() => s.rooms.size === 0);
  });
  test("turns away other websites, bad codes, junk and floods", async () => {
    const evil = client("PALS", "x", "http://evil.example"), bad = client("no!", "x"), flood = client("FLUD", "x");
    await until(() => evil.closed && bad.closed && flood.room);
    expect(evil.room).toBeNull();
    flood.ws.send("not json"); flood.ws.send("null"); flood.ws.send(JSON.stringify({ t: "in", seq: "x" }));
    await Bun.sleep(80);
    expect(flood.closed).toBeNull();
    for (let i = 0; i < 400; i++) flood.ws.send("{}");
    await until(() => flood.closed);
    await until(() => s.rooms.size === 0);
  });
});
