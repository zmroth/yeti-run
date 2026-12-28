// Original pixel art, written as text. '.' is transparent; 'c' and 'd' take the player's jacket colour.
export const COLORS = ["#e5484d", "#2f7de1", "#f2a20c", "#2fa36b", "#9b51e0", "#e0559f", "#0fa3b1", "#6b4f3a"];

const INK: Record<string, string> = {
  k: "#1d2340", s: "#e8b48c", g: "#ffd166", p: "#2b3358", b: "#454b6b", y: "#7d86a8", w: "#ffffff",
  f: "#c9d3f7", q: "#93a3dd", n: "#4a5a9c", m: "#7a1f3d", o: "#e9c46a",
  r: "#8c93b0", t: "#6b7294", u: "#8a5a3c", v: "#c98f5e", i: "#a9c4ee", j: "#7ea3dd", l: "#cfddf8", h: "#f2843a",
  a: "#a3c644", e: "#e5484d", x: "#c2429a", z: "#5d6472",
};

export const ART: Record<string, string[]> = {
  straight: [
    ".....cccc.....",
    "....cccccc....",
    "....kkkkkk....",
    "....kggggk....",
    ".....ssss.....",
    "...cccccccc...",
    "..cccccccccc..",
    "..cc.cccc.cc..",
    ".yss.cccc.ssy.",
    ".y...dddd...y.",
    ".y...pppp...y.",
    ".y...p..p...y.",
    ".....p..p.....",
    ".....p..p.....",
    "....bb..bb....",
    "....bb..bb....",
    "....bb..bb....",
    "....b....b....",
  ],
  turn: [
    "......cccc....",
    ".....cccccc...",
    ".....kkkkkk...",
    ".....kggggk...",
    "......ssss....",
    "....cccccc....",
    "...cccccccc...",
    "..cc.cccccccss",
    ".ss..cccc....y",
    ".y...dddd....y",
    ".y..pppp.....y",
    "....pp.pp.....",
    "...pp...pp....",
    "...pp...pp....",
    "...bb...bb....",
    "....bbb..bbb..",
    "......bbb.bbb.",
    "........b...b.",
  ],
  hard: [
    "......cccc....",
    ".....cccccc...",
    ".....kkkkkk...",
    ".....kggggk...",
    "......ssss....",
    "....cccccc....",
    "...ccccccccc..",
    "...cc.cccc.ss.",
    "..ss.cccc...y.",
    "..y..dddd...y.",
    "..y.ppppp...y.",
    "....ppppp.....",
    "....pp.pp.....",
    "....pp.pp.....",
    ".bbbbbbbbbbb..",
    "..........bbb.",
    ".bbbbbbbbbbbb.",
    "..............",
  ],
  air: [
    "y....cccc....y",
    ".y..cccccc..y.",
    ".y..kkkkkk..y.",
    "..y.kggggk.y..",
    "..ss.ssss.ss..",
    "..cccccccccc..",
    "...cccccccc...",
    ".....cccc.....",
    ".....cccc.....",
    ".....dddd.....",
    "....pppppp....",
    "...pp....pp...",
    "...pp....pp...",
    "..bb......bb..",
    "..bbb....bbb..",
    "...bb....bb...",
    "....b....b....",
    "..............",
  ],
  airSide: [
    ".....cccc.....",
    "....ccccccc...",
    "....cckkkkk...",
    "....ccsgggk...",
    ".....ssss.....",
    "....ccccc.....",
    "....cccccc....",
    "....ccccccss..",
    "....cccc..y...",
    "....dddd.y....",
    "....ppppp.....",
    ".....pppp.....",
    ".....pp.......",
    ".....pp.......",
    "..bbbbbbbbbb..",
    "...........b..",
    "..............",
    "..............",
  ],
  airBack: [
    "y....cccc....y",
    ".y..cccccc..y.",
    ".y..cccccc..y.",
    "..y.kkkkkk.y..",
    "..ss.cccc.ss..",
    "..cccccccccc..",
    "...cccccccc...",
    ".....cddc.....",
    ".....cddc.....",
    ".....dddd.....",
    "....pppppp....",
    "...pp....pp...",
    "...pp....pp...",
    "..bb......bb..",
    "..bbb....bbb..",
    "...bb....bb...",
    "....b....b....",
    "..............",
  ],
  cub: [
    "...o........o...",
    "...oo.kkkk.oo...",
    "....kkffffkk....",
    "....kffffffk....",
    ".kk.knnnnnnk.kk.",
    "kffkknwnnwnkkffk",
    "kffkknknnknkkffk",
    ".kffknnnnnnkffk.",
    "..kkfnmwwmnfkk..",
    "...kffnnnnffk...",
    "...kcccccccck...",
    "...kfcdffffqk...",
    "...kfcdfqffqk...",
    "...kffffffqqk...",
    "...kfqkkkfqqk...",
    "...kfqk.kfqk....",
    "...kkkk..kkk....",
  ],
  gift: [
    "..hh....hh..",
    ".hggh..hggh.",
    "..hhhhhhhh..",
    "kkkkkkkkkkkk",
    "kxxxxhhxxxxk",
    "kxxxxhhxxxxk",
    "kkkkkkkkkkkk",
    ".kxxxhhxxxk.",
    ".kxxxhhxxxk.",
    ".kxxxhhxxxk.",
    ".kkkkkkkkkk.",
  ],
  ball: [
    "..jjjj..",
    ".jwwwwj.",
    "jwwwwwlj",
    "jwwwwwlj",
    "jwwwwllj",
    "jwwwlllj",
    ".jllllj.",
    "..jjjj..",
  ],
  snack: [
    "....uuuuu...",
    "..uuvvvvuu..",
    ".uvvvvvvvuu.",
    ".uvvvvvvvuu.",
    ".uvvvvvvuuu.",
    "..uuvvuuuu..",
    "....uuuutrr.",
    "......utwwwt",
    ".......twwwt",
    "........tttt",
  ],
  cocoa: [
    "...r..r.....",
    "....r..r....",
    "...r..r.....",
    ".eeeeeeee...",
    ".euuuuuuee..",
    ".eeeeeeee.e.",
    ".eeeeeeee.e.",
    ".eeeeeeeee..",
    ".eeeeeeee...",
    "..eeeeee....",
  ],
  dog: [
    "...........uuu..",
    "...........uuuu.",
    "u..........ukuuk",
    ".u........uuuuu.",
    ".uuuuuuuuuuuvv..",
    "..uuuuuuuuuuv...",
    "..uuuvvvvuuu....",
    "..uu......uu....",
    ".uu........uu...",
    ".u..........u...",
  ],
  dog2: [
    "...........uuu..",
    ".u.........uuuu.",
    "u..........ukuuk",
    ".u........uuuuu.",
    ".uuuuuuuuuuuvv..",
    "..uuuuuuuuuuv...",
    "..uuuvvvvuuu....",
    "...uu....uu.....",
    "....uu..uu......",
    "....u....u......",
  ],
  boarder: [
    "......aaaa....",
    ".....aaaaaa...",
    ".....askkkk...",
    ".....ssssss...",
    "......sss.....",
    "....zzzzzz....",
    "..zzzzzzzzzz..",
    ".ss.zzzzzz.zz.",
    "....zzzzzz..s.",
    "....zzzzzz....",
    "....pppppp....",
    "...ppp..ppp...",
    "...pp....pp...",
    "...pp....pp...",
    "..kkk....kkk..",
    ".aaaaaaaaaaaa.",
    "..aaaaaaaaaa..",
  ],
  crash: [
    "....b......b......",
    "....b.....bb......",
    ".....b...bb.......",
    ".....bb.bb...cc...",
    "..y..pp.pp..cccc..",
    "..y.pppppccckkgg..",
    "...y.ddcccccsskk..",
    ".....cccccccss....",
    "..wwwccccccccwww..",
    ".wwwwwwwwwwwwwwww.",
    "..iwwwwwwwwwwwwi..",
  ],
  yeti: [
    ".....o..........o.....",
    ".....oo........oo.....",
    "......oo.kkkk.oo......",
    "......kkkffffkkk......",
    "..kk..kffffffffk..kk..",
    ".kffk.kfnnnnnnfk.kffk.",
    ".kffk.knwwnnwwnk.kffk.",
    ".kffk.knwknnkwnk.kffk.",
    ".kfffkknnnnnnnnkkfffk.",
    "..kfffknmmmmmmnkfffk..",
    "..kffffnwmwwmwnffffk..",
    "...kfffnmmmmmmnfffk...",
    "....kffnwmwwmwnffk....",
    ".....kffnnnnnnffk.....",
    ".....kffffffffffk.....",
    ".....kfqffqffqffk.....",
    ".....kfffffffffqk.....",
    ".....kffqffqffqqk.....",
    ".....kfffffffffqk.....",
    ".....kffqkkkffqqk.....",
    ".....kfqk...kfqqk.....",
    "....kffqk....kqqk.....",
    "....kqqqk.....kk......",
    "....kkkkk.............",
  ],
  yetiChew: [
    ".....o..........o.....",
    ".....oo........oo.....",
    "......oo.kkkk.oo......",
    "......kkkffffkkk......",
    "......kffffffffk......",
    "......kfnnnnnnfk......",
    "......knkknnkknk......",
    "......knnnnnnnnk......",
    "..b...knnnnnnnnk...b..",
    "...b.kknkkkkkknkk.b...",
    "....bffkbmmmmbkffb....",
    "....kffnkkkkkknffk....",
    "....kfffnnnnnnfffk....",
    ".....kffffffffffk.....",
    ".....kffffffffffk.....",
    ".....kfqffqffqffk.....",
    ".....kfffffffffqk.....",
    ".....kffqffqffqqk.....",
    ".....kfffffffffqk.....",
    ".....kffqkkkkffqk.....",
    ".....kfqk....kfqk.....",
    "....kffqk....kfqqk....",
    "....kqqqk....kqqqk....",
    "....kkkkk....kkkkk....",
  ],
  rock: [
    "......wwwww.......",
    "....wwwwwwrr......",
    "...wwrrwrrrrt.....",
    "..wrrrrrrrrttt....",
    "..rrrrrrrrrttt.r..",
    ".rrrrrtrrrttttrrt.",
    ".rrrtttttttttttttt",
    "..iiiiiiiiiiiiiii.",
  ],
  stump: [
    "..wwwwwww..",
    ".wvvvvvvvw.",
    ".vvuuuuvvv.",
    ".uvvvvvvvu.",
    ".uuuuuuuuu.",
    ".uuukuukuu.",
    "..iiiiiiii.",
  ],
  ramp: [
    "....llllllllllllllllllll....",
    "...lllllllllhhhhlllllllll...",
    "...llllllllhhhhhhllllllll...",
    "..llllllllhhhllhhhllllllll..",
    "..lllllllhhhllllhhhlllllll..",
    ".lllllllllllhhhhlllllllllll.",
    ".llllllllllhhhhhhllllllllll.",
    ".lllllllllhhhllhhhlllllllll.",
    "lllllllllhhhllllhhhlllllllll",
    "llllllllllllllllllllllllllll",
    "wwwwwwwwwwwwwwwwwwwwwwwwwwww",
    "jjjjjjjjjjjjjjjjjjjjjjjjjjjj",
    "nnjjjjnnjjjjnnjjjjnnjjjjnnjj",
    ".nnnnnnnnnnnnnnnnnnnnnnnnnn.",
  ],
  drift: [
    "........wwwwwwww............",
    "....wwwwwwwwwwwwwwwwww......",
    "..wwwwwwwwwwwwwwwwwwwwwwww..",
    ".iiwwwwwwwwwwwwwwwwwwwwwwii.",
    "...iiiiiiiiiiiiiiiiiiiiii...",
  ],
};

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k)).join(",")})`;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

const cache = new Map<string, HTMLCanvasElement>();

export function sprite(name: string, flip = false, tint = "#ff00ff"): HTMLCanvasElement {
  const key = `${name}|${flip}|${tint}`;
  let img = cache.get(key);
  if (img) return img;
  if (name === "tree" || name === "pine") img = conifer(name === "pine");
  else {
    const rows = ART[name]!;
    const w = rows[0]!.length;
    const { c, g } = canvas(w, rows.length);
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === ".") return;
      g.fillStyle = ch === "c" ? tint : ch === "d" ? shade(tint, 0.7) : INK[ch]!;
      g.fillRect(flip ? w - 1 - x : x, y, 1, 1);
    }));
    img = c;
  }
  cache.set(key, img);
  return img;
}

function conifer(big: boolean): HTMLCanvasElement {
  const tiers = big ? 5 : 3, tierH = big ? 10 : 9, maxHalf = big ? 15 : 11;
  const w = maxHalf * 2 + 3, h = tiers * (tierH - 3) + 3 + 6, mid = maxHalf + 1;
  const { c, g } = canvas(w, h);
  const px = (x: number, y: number, col: string) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
  g.fillStyle = "#5b3f33";
  g.fillRect(mid - 1, h - 7, 3, 7);
  for (let t = tiers - 1; t >= 0; t--) {
    const half = Math.round(4 + ((maxHalf - 4) * (t + 1)) / tiers);
    for (let r = 0; r < tierH; r++) {
      const y = t * (tierH - 3) + r;
      const span = Math.round((half * (r + 1)) / tierH);
      for (let x = -span; x <= span; x++) {
        if (r === tierH - 1 && (x + t) % 3 === 0) continue; // ragged branch tips
        const lit = x < -span * 0.25;
        const snow = r < 3 + ((x * 7 + t * 5) & 1) && x < span * 0.4;
        px(mid + x, y, snow ? (lit ? "#ffffff" : "#d3e0f7") : lit ? "#2f6b5e" : x > span * 0.5 ? "#17394a" : "#215349");
      }
    }
  }
  return c;
}
