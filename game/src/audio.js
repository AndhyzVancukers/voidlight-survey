// Voidlight Survey — all sound is synthesized with WebAudio, no audio files.
let audioCtx = null;
let muted = false;
let thrustNodes = null;

function ctx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  return audioCtx;
}

export function setMuted(m) {
  muted = m;
  if (muted) stopThrust();
}

export function isMuted() {
  return muted;
}

function blip(freq, dur, type, gain, slideTo) {
  if (muted) return;
  try {
    const ac = ctx();
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  } catch { /* audio is best-effort */ }
}

function noiseBurst(dur, gain, lowpass) {
  if (muted) return;
  try {
    const ac = ctx();
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    src.connect(filter).connect(g).connect(ac.destination);
    src.start();
  } catch { /* audio is best-effort */ }
}

export const sfx = {
  laser() { blip(880, 0.12, 'square', 0.08, 220); },
  enemyLaser() { blip(320, 0.15, 'sawtooth', 0.05, 140); },
  scanTick() { blip(1200, 0.06, 'sine', 0.05); },
  scanDone() { blip(660, 0.15, 'sine', 0.12, 1320); blip(990, 0.25, 'sine', 0.1, 1980); },
  mine() { blip(420, 0.1, 'triangle', 0.1, 180); noiseBurst(0.12, 0.08, 1200); },
  hit() { noiseBurst(0.2, 0.16, 800); blip(140, 0.2, 'sawtooth', 0.1, 60); },
  explosion() { noiseBurst(0.6, 0.25, 500); blip(90, 0.5, 'sawtooth', 0.12, 30); },
  warp() { blip(180, 0.9, 'sine', 0.14, 1440); },
  anomaly() { blip(520, 0.4, 'sine', 0.1, 1040); blip(780, 0.5, 'sine', 0.08, 1560); },
  dock() { blip(440, 0.2, 'sine', 0.08, 660); },
  click() { blip(700, 0.05, 'sine', 0.06); },
};

export function startThrust() {
  if (muted || thrustNodes) return;
  try {
    const ac = ctx();
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 0.1);
    osc.connect(filter).connect(g).connect(ac.destination);
    osc.start();
    thrustNodes = { osc, g };
  } catch { /* audio is best-effort */ }
}

export function stopThrust() {
  if (!thrustNodes) return;
  try {
    const { osc, g } = thrustNodes;
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.08);
    osc.stop(audioCtx.currentTime + 0.1);
  } catch { /* already stopped */ }
  thrustNodes = null;
}
