// Every sound is made from tones and noise as it plays, so there are no audio files.

type Out = { ac: BaseAudioContext; to: AudioNode; t: number };
interface Tone { type?: OscillatorType; f: number; f2?: number; at?: number; len: number; vol: number }
interface Noise { type?: BiquadFilterType; f: number; f2?: number; q?: number; at?: number; len: number; vol: number }

let noiseData: AudioBuffer | null = null;
function noiseBuffer(ac: BaseAudioContext): AudioBuffer {
  if (noiseData?.sampleRate === ac.sampleRate) return noiseData;
  noiseData = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseData.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseData;
}

function fade(o: Out, at: number, len: number, vol: number): GainNode {
  const g = o.ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.012, len / 4));
  g.gain.exponentialRampToValueAtTime(vol * 0.06, at + len * 0.92);
  g.gain.linearRampToValueAtTime(0, at + len);
  g.connect(o.to);
  return g;
}

function tone(o: Out, { type = "sine", f, f2 = f, at = 0, len, vol }: Tone): void {
  const osc = o.ac.createOscillator(), t = o.t + at;
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(f2, t + len);
  osc.connect(fade(o, t, len, vol));
  osc.start(t);
  osc.stop(t + len + 0.02);
}

function noise(o: Out, { type = "lowpass", f, f2 = f, q = 1, at = 0, len, vol }: Noise): void {
  const src = o.ac.createBufferSource(), filter = o.ac.createBiquadFilter(), t = o.t + at;
  src.buffer = noiseBuffer(o.ac);
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(f, t);
  filter.frequency.exponentialRampToValueAtTime(f2, t + len);
  src.connect(filter).connect(fade(o, t, len, vol));
  src.start(t, Math.random());
  src.stop(t + len + 0.02);
}

const tune = (o: Out, notes: number[], gap: number, vol: number, type: OscillatorType = "triangle") =>
  notes.forEach((f, i) => tone(o, { type, f, at: i * gap, len: gap * 2.2, vol }));

export const EFFECTS = {
  hop: (o: Out) => tone(o, { f: 240, f2: 520, len: 0.13, vol: 0.2 }),
  launch: (o: Out) => { noise(o, { type: "bandpass", f: 400, f2: 2200, len: 0.45, vol: 0.5 }); tone(o, { type: "triangle", f: 180, f2: 620, len: 0.32, vol: 0.18 }); },
  land: (o: Out) => { noise(o, { f: 700, f2: 180, len: 0.16, vol: 0.5 }); tone(o, { f: 130, f2: 60, len: 0.12, vol: 0.3 }); },
  trick: (o: Out) => tune(o, [784, 1175], 0.06, 0.16),
  style: (o: Out) => tune(o, [523, 659, 784, 1047], 0.07, 0.2),
  crash: (o: Out) => { noise(o, { f: 2400, f2: 200, len: 0.45, vol: 0.7 }); tone(o, { type: "square", f: 170, f2: 50, len: 0.24, vol: 0.18 }); },
  gift: (o: Out) => tune(o, [659, 988], 0.08, 0.2),
  cocoa: (o: Out) => tune(o, [392, 523, 659, 784], 0.06, 0.2),
  throw: (o: Out) => noise(o, { type: "bandpass", f: 700, f2: 2600, q: 1.2, len: 0.2, vol: 0.9 }),
  splat: (o: Out) => { noise(o, { f: 1500, f2: 300, len: 0.2, vol: 0.7 }); tone(o, { f: 210, f2: 90, len: 0.1, vol: 0.25 }); },
  bark: (o: Out) => [0, 0.17].forEach((at) => { tone(o, { type: "sawtooth", f: 520, f2: 260, at, len: 0.1, vol: 0.24 }); noise(o, { type: "bandpass", f: 900, at, len: 0.07, vol: 0.25 }); }),
  tackle: (o: Out) => { tone(o, { type: "sawtooth", f: 210, f2: 90, len: 0.28, vol: 0.25 }); noise(o, { f: 1600, f2: 200, at: 0.05, len: 0.35, vol: 0.6 }); },
  roar: (o: Out) => {
    for (const [f, vol] of [[92, 0.3], [97, 0.24], [139, 0.14]] as const) tone(o, { type: "sawtooth", f: f * 1.35, f2: f * 0.6, len: 1.15, vol });
    noise(o, { type: "bandpass", f: 700, f2: 240, q: 0.8, len: 1.1, vol: 0.55 });
  },
  chomp: (o: Out) => [0, 0.2, 0.4].forEach((at) => { noise(o, { f: 1300, f2: 300, at, len: 0.09, vol: 0.6 }); tone(o, { type: "square", f: 120, f2: 70, at, len: 0.08, vol: 0.16 }); }),
  thump: (o: Out) => [0, 0.16].forEach((at) => tone(o, { f: 74, f2: 42, at, len: 0.15, vol: 0.55 })),
  beep: (o: Out) => tone(o, { type: "triangle", f: 440, len: 0.16, vol: 0.25 }),
  go: (o: Out) => tone(o, { type: "triangle", f: 880, len: 0.45, vol: 0.28 }),
  win: (o: Out) => tune(o, [523, 659, 784, 1047, 784, 1047], 0.11, 0.22),
  lose: (o: Out) => tune(o, [392, 330, 262], 0.16, 0.2),
} satisfies Record<string, (o: Out) => void>;
export type Effect = keyof typeof EFFECTS;

let ac: AudioContext | null = null, master: GainNode, hissGain: GainNode, hissTone: BiquadFilterNode;
let muted = false;
try { muted = localStorage.getItem("yeti-run-muted") === "1"; } catch {}

/** Browsers only allow sound after a click or key press, so this is called when you join. */
export function startSound(): void {
  if (ac) { void ac.resume(); return; }
  try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain();
  master.gain.value = muted ? 0 : 0.6;
  const limiter = ac.createDynamicsCompressor(); // keeps several sounds at once from distorting
  master.connect(limiter).connect(ac.destination);
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.loop = true;
  hissTone = ac.createBiquadFilter();
  hissTone.type = "bandpass";
  hissTone.Q.value = 0.6;
  hissGain = ac.createGain();
  hissGain.gain.value = 0;
  src.connect(hissTone).connect(hissGain).connect(master);
  src.start();
}

export function play(name: Effect, vol = 1): void {
  if (!ac || muted || vol < 0.03 || ac.state !== "running") return;
  const g = ac.createGain();
  g.gain.value = Math.min(1, vol);
  g.connect(master);
  EFFECTS[name]({ ac, to: g, t: ac.currentTime });
  setTimeout(() => g.disconnect(), 2500);
}

/** The hiss of skis on snow: louder and brighter with speed and hard turns, silent in the air. */
export function hiss(speed: number, turning: number): void {
  if (!ac) return;
  hissGain.gain.setTargetAtTime(speed <= 0 ? 0 : 0.05 * speed + 0.09 * turning, ac.currentTime, 0.06);
  hissTone.frequency.setTargetAtTime(500 + 1100 * speed + 900 * turning, ac.currentTime, 0.08);
}

export const isMuted = () => muted;
export function toggleMute(): boolean {
  muted = !muted;
  try { localStorage.setItem("yeti-run-muted", muted ? "1" : "0"); } catch {}
  if (ac) master.gain.setTargetAtTime(muted ? 0 : 0.6, ac.currentTime, 0.02);
  return muted;
}
