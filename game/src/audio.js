// Generated WebAudio bleeps — no audio files. A tiny synth: oscillator +
// gain envelope per sound, created lazily on the first user gesture so the
// browser autoplay policy is satisfied. M toggles mute.

let ctx = null;
let muted = false;

function ensureCtx() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted || !ensureCtx()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.08); },
  move() { tone(330, 0.09, 'sine', 0.06, 440); },
  hit() { tone(180, 0.14, 'square', 0.1, 90); tone(720, 0.06, 'triangle', 0.07); },
  crit() { tone(220, 0.2, 'square', 0.13, 70); tone(1180, 0.16, 'triangle', 0.1, null, 0.03); },
  miss() { tone(520, 0.16, 'sine', 0.07, 240); },
  heal() { tone(523, 0.14, 'sine', 0.09); tone(784, 0.2, 'sine', 0.09, null, 0.1); },
  ability() { tone(440, 0.12, 'triangle', 0.1); tone(880, 0.18, 'triangle', 0.1, null, 0.08); },
  death() { tone(300, 0.35, 'sawtooth', 0.08, 60); },
  turn() { tone(587, 0.1, 'triangle', 0.08); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.11, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.32, 'triangle', 0.11, null, i * 0.16)); },
  toggleMute() { muted = !muted; return muted; },
  get muted() { return muted; },
};
