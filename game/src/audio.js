// audio.js — procedural WebAudio sound for Cinder Banner. No audio files:
// every effect is a few oscillators, and the music is a slow plucked loop.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = null;
let chordStep = 0;

// A minor-ish progression, plucked one note at a time over a soft drone.
const PROGRESSION = [
  [110.0, 220.0, 261.6, 329.6],   // Am
  [87.3, 174.6, 220.0, 261.6],    // F
  [98.0, 196.0, 246.9, 293.7],    // G
  [110.0, 220.0, 261.6, 392.0],   // Am add
];

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  return true;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol || 0.2, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, filterFreq, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = filterFreq || 1200;
  const gain = ctx.createGain(); gain.gain.value = vol || 0.25;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t0);
}

const EFFECTS = {
  select() { tone(660, 0.07, 'triangle', 0.12); },
  move() { noiseBurst(0.09, 0.06, 700); tone(180, 0.08, 'sine', 0.05, 140); },
  step() { noiseBurst(0.05, 0.05, 500); },
  swing() { noiseBurst(0.14, 0.14, 2600); tone(320, 0.12, 'sawtooth', 0.04, 90); },
  bow() { tone(900, 0.1, 'triangle', 0.1, 300); noiseBurst(0.06, 0.06, 3200); },
  hit() { noiseBurst(0.16, 0.3, 900); tone(120, 0.18, 'sine', 0.28, 55); },
  crit() { noiseBurst(0.22, 0.34, 1600); tone(880, 0.2, 'square', 0.1, 1760); tone(90, 0.3, 'sine', 0.3, 45); },
  miss() { noiseBurst(0.12, 0.1, 3000); tone(500, 0.12, 'sine', 0.06, 260); },
  fire() { noiseBurst(0.5, 0.32, 700); tone(70, 0.5, 'sine', 0.3, 38); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.35, 'sine', 0.12, null, i * 0.09)); },
  guard() { tone(196, 0.3, 'triangle', 0.18); tone(294, 0.3, 'triangle', 0.12, null, 0.05); },
  dash() { noiseBurst(0.2, 0.12, 2000); tone(240, 0.18, 'sine', 0.08, 720); },
  roar() { tone(85, 0.6, 'sawtooth', 0.22, 55); noiseBurst(0.5, 0.2, 500); },
  death() { tone(220, 0.5, 'triangle', 0.16, 55); noiseBurst(0.3, 0.12, 600); },
  turn() { tone(440, 0.1, 'triangle', 0.1); tone(587, 0.14, 'triangle', 0.1, null, 0.08); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 'triangle', 0.15, null, i * 0.18)); },
  error() { tone(160, 0.14, 'square', 0.08, 120); },
};

export function playSfx(name) {
  if (!ensureContext()) return;
  const fn = EFFECTS[name];
  if (fn) fn();
}

export function startMusic() {
  if (!ensureContext() || musicTimer) return;
  const tick = () => {
    if (!muted && ctx) {
      const chord = PROGRESSION[Math.floor(chordStep / 4) % PROGRESSION.length];
      const note = chord[chordStep % chord.length];
      tone(note, 1.6, 'triangle', chordStep % 4 === 0 ? 0.14 : 0.08);
      if (chordStep % 8 === 0) tone(chord[0] / 2, 3.2, 'sine', 0.1);
    }
    chordStep++;
  };
  tick();
  musicTimer = setInterval(tick, 780);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }
