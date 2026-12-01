// audio.js — tiny synthesized sound effects for Emberwood (Web Audio only, no files).
// Every sound is an oscillator burst made at play time, so the game ships no audio
// assets and loads nothing over the network.
let ctx = null;
let muted = false;

/** Create the audio context on the first user gesture (browsers require one). */
export function initAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freqFrom, freqTo, seconds, type, gain) {
  if (!ctx || muted) return;
  try {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t0 + seconds);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  } catch {
    // Sound is garnish; a failed blip never breaks the game.
  }
}

/** Named effects: chop, pickup, craft, eat, hurt, wolf growl, win, lose. */
export function playSound(name) {
  if (!ctx) return;
  switch (name) {
    case 'chop': tone(180, 70, 0.12, 'triangle', 0.25); break;
    case 'pickup': tone(620, 940, 0.12, 'sine', 0.18); break;
    case 'craft': tone(330, 330, 0.09, 'square', 0.12); setTimeout(() => tone(495, 495, 0.12, 'square', 0.12), 90); break;
    case 'eat': tone(500, 300, 0.1, 'sine', 0.16); break;
    case 'hurt': tone(220, 90, 0.25, 'sawtooth', 0.22); break;
    case 'growl': tone(90, 55, 0.5, 'sawtooth', 0.2); break;
    case 'fire': tone(140, 220, 0.2, 'triangle', 0.12); break;
    case 'win': [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.18, 'sine', 0.18), i * 130)); break;
    case 'lose': [392, 311, 233].forEach((f, i) => setTimeout(() => tone(f, f, 0.25, 'triangle', 0.16), i * 160)); break;
    default: break;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}
