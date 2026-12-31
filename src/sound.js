// Every sound is synthesised here. There are no audio files.
let ctx, master, wet, noise, loops;
export let muted = false;
const rnd = (a, b) => a + Math.random() * (b - a);

export function startSound() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16; squash.ratio.value = 6;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.85;
  master.connect(squash).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // A long tiled hallway, for echo.
  const len = ctx.sampleRate * 2.2, hall = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const h = hall.getChannelData(c); for (let i = 0; i < len; i++) h[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const verb = ctx.createConvolver();
  verb.buffer = hall;
  wet = ctx.createGain();
  wet.gain.value = 0.5;
  wet.connect(verb).connect(master);
  const bed = (type, freq, q) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(master); s.start(0, Math.random() * 2);
    return { f, g };
  };
  const tone = (type, freq, cut) => {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; f.type = "lowpass"; f.frequency.value = cut; g.gain.value = 0;
    o.connect(f).connect(g).connect(master); o.start();
    return { o, f, g };
  };
  loops = {
    rumble: bed("lowpass", 90, 0.8), wind: bed("bandpass", 520, 0.7), hall: bed("lowpass", 240, 0.4), static: bed("highpass", 2500, 0.3), fire: bed("bandpass", 380, 0.5),
    hum: tone("sawtooth", 60, 260), motor: tone("sawtooth", 50, 420), dread: tone("sawtooth", 41, 150), dread2: tone("sawtooth", 43.6, 170), whine: tone("sine", 880, 4000),
  };
}
export const setMuted = (m) => { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.03); };
export const pauseSound = (p) => ctx && (p ? ctx.suspend() : ctx.resume());

// Continuous levels, set every frame.
export function mix({ speed, view, danger, power, fire, camera }) {
  if (!ctx) return;
  const t = ctx.currentTime, to = (p, v, k = 0.12) => p.setTargetAtTime(v, t, k);
  const go = Math.min(1, speed / 22);
  to(loops.rumble.g.gain, 0.05 + go * 0.75); to(loops.rumble.f.frequency, 60 + go * 110);
  to(loops.wind.g.gain, go * go * 0.09); to(loops.wind.f.frequency, 380 + go * 500);
  to(loops.motor.g.gain, go * 0.035 * power); to(loops.motor.o.frequency, 40 + go * 105);
  to(loops.hall.g.gain, view === "Platform" ? 0.16 : 0.03); to(loops.static.g.gain, camera ? 0.006 : 0);
  to(loops.hum.g.gain, 0.012 * power); to(loops.fire.g.gain, fire * 0.55);
  to(loops.dread.g.gain, danger * 0.16, 0.5); to(loops.dread2.g.gain, danger * 0.15, 0.5);
  to(loops.dread.f.frequency, 120 + danger * 260, 0.5); to(loops.whine.g.gain, danger > 0.7 ? (danger - 0.7) * 0.035 : 0, 0.4);
}

function env(g, t, attack, peak, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
function hiss(t, { type = "bandpass", from = 800, to = from, q = 1, attack = 0.005, peak = 0.3, decay = 0.2, echo = 0 }) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  env(g, t, attack, peak, decay);
  s.connect(f).connect(g).connect(master);
  if (echo) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e).connect(wet); }
  s.start(t, Math.random() * 2); s.stop(t + attack + decay + 0.05);
}
function note(t, { type = "sine", from = 440, to = from, attack = 0.005, peak = 0.2, decay = 0.2, echo = 0, wobble = 0, rate = 7, cut = 0 }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  if (wobble) { const l = ctx.createOscillator(), a = ctx.createGain(); l.frequency.value = rate; a.gain.value = wobble; l.connect(a).connect(o.frequency); l.start(t); l.stop(t + attack + decay + 0.05); }
  env(g, t, attack, peak, decay);
  let out = o;
  if (cut) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cut; o.connect(f); out = f; }
  out.connect(g).connect(master);
  if (echo) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e).connect(wet); }
  o.start(t); o.stop(t + attack + decay + 0.05);
}

const VOICES = { // each monster's own noise as it comes down the hall
  lurker: (t, v) => { note(t, { type: "sawtooth", from: 70, to: 48, wobble: 14, rate: 23, attack: 0.08, peak: 0.3 * v, decay: 0.8, echo: 0.8, cut: 500 }); hiss(t, { from: 1800, to: 700, q: 3, peak: 0.12 * v, decay: 0.7, echo: 0.6 }); },
  hunch: (t, v) => { note(t, { type: "sawtooth", from: 210, to: 130, wobble: 30, rate: 9, attack: 0.25, peak: 0.16 * v, decay: 0.9, echo: 0.9, cut: 900 }); },
  spider: (t, v) => { for (let i = 0; i < 9; i++) hiss(t + i * rnd(0.05, 0.075), { from: rnd(2200, 3600), q: 9, peak: 0.3 * v, decay: 0.03, echo: 0.5 }); },
  wendigo: (t, v) => { note(t, { type: "triangle", from: 380, to: 760, wobble: 22, rate: 12, attack: 0.4, peak: 0.2 * v, decay: 0.9, echo: 1 }); note(t, { type: "sawtooth", from: 60, to: 44, attack: 0.2, peak: 0.24 * v, decay: 1, cut: 300 }); },
  flesh: (t, v) => { for (let i = 0; i < 4; i++) hiss(t + i * 0.17, { type: "lowpass", from: 900, to: 180, q: 6, peak: 0.36 * v, decay: 0.13, echo: 0.4 }); note(t, { type: "sawtooth", from: 150, to: 96, wobble: 10, rate: 31, attack: 0.1, peak: 0.12 * v, decay: 0.7, echo: 0.7, cut: 700 }); },
  doll: (t, v) => { [1319, 1175, 1047, 1245].forEach((f, i) => note(t + i * 0.19, { type: "triangle", from: f, to: f * 0.985, peak: 0.13 * v, decay: 0.5, echo: 1 })); hiss(t, { from: 1500, to: 2600, q: 12, attack: 0.3, peak: 0.12 * v, decay: 0.5, echo: 0.5 }); },
  scarecrow: (t, v) => { for (let i = 0; i < 5; i++) hiss(t + i * 0.13, { type: "highpass", from: rnd(2500, 5000), attack: 0.03, peak: 0.13 * v, decay: 0.12, echo: 0.4 }); note(t, { type: "sawtooth", from: 95, to: 128, wobble: 9, rate: 17, attack: 0.3, peak: 0.12 * v, decay: 0.6, echo: 0.7, cut: 800 }); },
  spiny: (t, v) => { for (let i = 0; i < 12; i++) note(t + i * 0.045, { type: "square", from: rnd(1500, 2600), peak: 0.035 * v, decay: 0.03, echo: 0.6 }); hiss(t + 0.2, { from: 900, to: 2400, q: 4, attack: 0.35, peak: 0.2 * v, decay: 0.4, echo: 0.7 }); },
  roach: (t, v) => { for (let i = 0; i < 16; i++) hiss(t + i * 0.04, { from: rnd(3800, 5600), q: 10, peak: 0.26 * v, decay: 0.02, echo: 0.3 }); note(t, { type: "sawtooth", from: 118, to: 142, wobble: 45, rate: 48, attack: 0.1, peak: 0.14 * v, decay: 0.6, echo: 0.5, cut: 1600 }); },
  reptile: (t, v) => { note(t, { type: "sawtooth", from: 58, to: 41, wobble: 12, rate: 27, attack: 0.15, peak: 0.36 * v, decay: 1, echo: 0.7, cut: 420 }); hiss(t + 0.5, { type: "highpass", from: 2800, to: 1700, attack: 0.12, peak: 0.16 * v, decay: 0.6, echo: 0.6 }); },
  gurgle: (t, v) => { for (let i = 0; i < 11; i++) note(t + i * rnd(0.06, 0.1), { from: rnd(90, 170), to: rnd(200, 420), peak: 0.26 * v, decay: 0.07, echo: 0.5 }); },
};
const PLAY = {
  click: (t) => { hiss(t, { from: 2600, q: 2, peak: 0.25, decay: 0.03 }); note(t, { from: 190, to: 90, peak: 0.2, decay: 0.05 }); },
  camera: (t) => { hiss(t, { type: "highpass", from: 1500, peak: 0.16, decay: 0.14 }); note(t, { type: "square", from: 1250, peak: 0.02, decay: 0.05 }); },
  chime: (t) => { note(t, { from: 740, peak: 0.14, decay: 0.7, echo: 0.6 }); note(t + 0.32, { from: 587, peak: 0.14, decay: 0.9, echo: 0.6 }); },
  slide: (t) => { hiss(t, { from: 500, to: 1300, q: 0.8, attack: 0.15, peak: 0.2, decay: 0.75, echo: 0.2 }); hiss(t + 0.88, { type: "lowpass", from: 300, to: 90, peak: 0.8, decay: 0.16, echo: 0.4 }); },
  bolt: (t) => { hiss(t, { type: "lowpass", from: 700, to: 110, peak: 0.9, decay: 0.2, echo: 0.2 }); note(t + 0.08, { type: "square", from: 160, to: 70, peak: 0.13, decay: 0.1, cut: 900 }); },
  radio: (t) => { hiss(t, { type: "bandpass", from: 1900, q: 0.8, attack: 0.02, peak: 0.16, decay: 0.45 }); note(t + 0.03, { type: "square", from: 980, peak: 0.035, decay: 0.09 }); note(t + 0.17, { type: "square", from: 1310, peak: 0.035, decay: 0.11 }); },
  good: (t) => { note(t, { from: 520, peak: 0.1, decay: 0.25 }); note(t + 0.11, { from: 780, peak: 0.1, decay: 0.35 }); },
  bad: (t) => { note(t, { type: "sawtooth", from: 150, to: 92, peak: 0.16, decay: 0.4, cut: 700 }); },
  brake: (t) => { hiss(t, { from: 3100, to: 1500, q: 14, attack: 0.8, peak: 0.22, decay: 2.6, echo: 0.4 }); hiss(t + 3.2, { from: 2600, to: 700, q: 0.6, peak: 0.13, decay: 0.9 }); },
  step: (t) => hiss(t, { type: "lowpass", from: 850, to: 160, peak: 0.1, decay: 0.08, echo: 0.5 }),
  run: (t) => { hiss(t, { type: "lowpass", from: 520, to: 80, q: 2, peak: 0.55, decay: 0.09, echo: 0.7 }); note(t, { from: 92, to: 46, peak: 0.3, decay: 0.09 }); },
  clack: (t) => { for (const d of [0, 0.1]) hiss(t + d, { type: "lowpass", from: 420, to: 100, q: 2, peak: 0.3, decay: 0.07 }); },
  fed: (t) => { note(t, { type: "sawtooth", from: 620, to: 330, wobble: 60, rate: 15, attack: 0.05, peak: 0.12, decay: 0.7, echo: 0.8, cut: 850 }); for (let i = 0; i < 5; i++) hiss(t + 0.5 + i * 0.13, { type: "lowpass", from: rnd(500, 1300), to: 120, q: 4, peak: 0.34, decay: 0.08, echo: 0.2 }); },
  transform: (t) => { for (let i = 0; i < 9; i++) hiss(t + i * rnd(0.07, 0.12), { from: rnd(700, 2400), q: 5, peak: 0.3, decay: 0.04, echo: 0.3 }); note(t, { type: "sawtooth", from: 180, to: 52, wobble: 30, rate: 19, attack: 0.2, peak: 0.25, decay: 1.4, cut: 700, echo: 0.6 }); },
  knock: (t) => { for (const d of [0, 0.19, 0.4]) { hiss(t + d, { type: "lowpass", from: 260, to: 60, q: 3, peak: 1.1, decay: 0.14, echo: 0.5 }); note(t + d, { from: 105, to: 48, peak: 0.6, decay: 0.14 }); } },
  arm: (t) => { for (let i = 0; i < 6; i++) note(t + i * 0.5, { type: "square", from: 660, peak: 0.05, decay: 0.2, cut: 1800 }); hiss(t, { from: 5200, q: 1, attack: 1.5, peak: 0.05, decay: 1.4 }); },
  burn: (t) => { hiss(t, { type: "lowpass", from: 2600, to: 220, attack: 0.05, peak: 1, decay: 2, echo: 0.4 }); note(t, { from: 82, to: 32, peak: 0.7, decay: 1 }); },
  blackout: (t) => { note(t, { type: "sawtooth", from: 230, to: 22, peak: 0.3, decay: 1.6, cut: 900 }); hiss(t, { type: "lowpass", from: 500, to: 60, peak: 0.8, decay: 0.3, echo: 0.7 }); },
  scream: (t) => {
    for (const [f, k] of [[930, 1], [1190, 0.8], [1415, 0.7], [470, 0.9]]) note(t, { type: "sawtooth", from: f, to: f * 0.62, wobble: f * 0.16, rate: rnd(24, 41), attack: 0.015, peak: 0.3 * k, decay: 1.5, echo: 0.5 });
    hiss(t, { from: 2600, to: 900, q: 0.7, attack: 0.01, peak: 0.9, decay: 1.4, echo: 0.4 }); note(t, { from: 62, to: 30, peak: 0.9, decay: 1.2 });
  },
};
export function play(name, volume) {
  if (!ctx || muted || ctx.state !== "running") return;
  const t = ctx.currentTime + 0.005;
  if (VOICES[name]) VOICES[name](t, volume ?? 1);
  else PLAY[name]?.(t);
}
