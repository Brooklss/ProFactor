// Workout feedback: short synthesized sounds, voice, haptics, keeping the screen on, and the PR celebration.
// Sounds are generated with Web Audio (no files to download). Haptics use navigator.vibrate where it
// exists (Android) and, on iPhone, the iOS 18+ trick of toggling a hidden "switch" checkbox, which
// makes Safari play the system haptic tap.
import { S } from './store.js';
import { esc } from './util.js';

let ac = null;
const AC = () => window.AudioContext || window.webkitAudioContext;
const ctx = () => { try { ac ||= new (AC())(); return ac; } catch { return null; } };
const set = () => S().settings || {};
const soundOn = () => set().sounds !== false;
const hapticOn = () => set().haptics !== false;

// iOS only lets audio start after a tap, and stops it again when the phone locks or a call comes in, so every tap
// makes sure it is running. If it won't come back, the next tap starts a fresh one.
const wakeUp = () => {
  if (!soundOn()) return;
  const a = ctx(); if (!a || a.state === 'running') return;
  a.resume().catch(() => { });
  setTimeout(() => { if (ac === a && a.state !== 'running') { ac = null; a.close().catch(() => { }); } }, 600);
};
['touchend', 'pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, wakeUp, { passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (holds.size) grabScreen();
  if (ac) (ac.state === 'running' ? ac.suspend() : Promise.resolve()).then(() => ac?.resume()).catch(() => { }); // back from the lock screen
});

function tone(freq, start, dur, { type = 'sine', vol = 0.18, to } = {}) {
  const a = ac, t = a.currentTime + start, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
/** A clear bell that carries over gym noise. */
const bell = (f, start, dur, vol) => { tone(f, start, dur, { type: 'triangle', vol }); tone(f * 2, start, dur * 0.6, { vol: vol * 0.35 }); };
const SOUNDS = {
  set: () => { tone(660, 0, 0.09, { type: 'triangle', vol: 0.16 }); tone(990, 0.06, 0.12, { type: 'triangle', vol: 0.12 }); },
  undo: () => tone(520, 0, 0.1, { type: 'triangle', vol: 0.1, to: 380 }),
  add: () => tone(740, 0, 0.07, { type: 'triangle', vol: 0.08 }),
  pr: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, i === 3 ? 0.45 : 0.16, { type: 'triangle', vol: 0.18 })),
  finish: () => { [392, 494, 587].forEach(f => tone(f, 0, 0.7, { vol: 0.1 })); [523, 659, 784].forEach(f => tone(f, 0.35, 0.9, { vol: 0.1 })); },
  // the ones you listen for while looking elsewhere
  soon: () => { bell(660, 0, 0.14, 0.3); bell(660, 0.2, 0.14, 0.3); },
  tick: () => tone(1000, 0, 0.1, { type: 'triangle', vol: 0.35 }),
  restDone: () => { bell(880, 0, 0.2, 0.55); bell(880, 0.24, 0.2, 0.55); bell(1320, 0.48, 0.5, 0.55); },
  go: () => bell(1175, 0, 0.35, 0.5),
  easy: () => bell(587, 0, 0.4, 0.45),
  mark: () => { bell(784, 0, 0.16, 0.4); bell(1047, 0.16, 0.3, 0.4); },
};
const LEN = { soon: 400, restDone: 950, go: 400, easy: 450, mark: 500, tick: 100 }; // ms

// "Play on silent": an iPhone mutes web apps on silent unless they play as media, which can pause your music.
// So it plays as media only for the sounds above, and lets go right after.
let letGo = null;
export const canPlayOnSilent = () => !!navigator.audioSession;
function overSilent(ms) {
  if (!set().silentSounds || !canPlayOnSilent()) return;
  try { if (navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { return; }
  clearTimeout(letGo); letGo = setTimeout(release, ms);
}
function release() {
  if (window.speechSynthesis?.speaking) { letGo = setTimeout(release, 400); return; }
  try { ac?.suspend().catch(() => { }); navigator.audioSession.type = 'auto'; } catch { }
}

export function sound(name) {
  if (!soundOn() || !SOUNDS[name]) return;
  try {
    if (LEN[name]) overSilent(LEN[name] + 1400);
    const a = ctx(); if (!a) return;
    if (a.state === 'running') return SOUNDS[name]();
    // still waking up: play it if that takes a moment, but never minutes late
    const t0 = Date.now(); a.resume().then(() => { if (Date.now() - t0 < 1500 && ac === a) SOUNDS[name](); }, () => { });
  } catch { }
}

// ---------- voice ----------
let sayT = null, primed = false;
const canSpeak = () => 'speechSynthesis' in window;
const voiceOn = lift => canSpeak() && (lift ? set().liftVoice : set().voice) !== false;
function speak(text, volume = 1) { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = 1.05; u.volume = volume; speechSynthesis.speak(u); }
/** iOS only talks on its own after it has spoken once from a tap: call this from a tap that starts something. */
export function primeVoice(lift) { if (primed || !voiceOn(lift)) return; primed = true; try { speak(' ', 0); } catch { } }
/** Says something. lift: part of the lifting log (its own switch). after: wait this many ms first. */
export function say(text, { lift = false, after = 0 } = {}) {
  if (!text || !voiceOn(lift)) return;
  clearTimeout(sayT);
  const go = () => { try { if (speechSynthesis.speaking) speechSynthesis.cancel(); overSilent(2000); speak(text); primed = true; } catch { } };
  if (after) sayT = setTimeout(go, after); else go();
}
export function hush() { clearTimeout(sayT); try { if (canSpeak()) speechSynthesis.cancel(); } catch { } }
/** A sound, then the words once it has finished. */
export function cue(name, text, o = {}) { sound(name); say(text, { ...o, after: soundOn() ? LEN[name] || 0 : 0 }); }

// ---------- keep the screen on while something is counting (a locked phone can't play sounds) ----------
const holds = new Set();
let lock = null, asking = false;
async function grabScreen() {
  if (asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
  asking = true;
  try { lock = await navigator.wakeLock?.request('screen'); } catch { }
  asking = false;
  if (!holds.size) dropScreen();
}
function dropScreen() { try { lock?.release(); } catch { } lock = null; }
export function holdScreen(key, on) {
  if (on) holds.add(key); else holds.delete(key);
  if (holds.size) grabScreen(); else dropScreen();
}

let sw = null;
function iosTap() {
  if (!sw) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const input = document.createElement('input'); input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
    label.appendChild(input); document.body.appendChild(label); sw = label;
  }
  sw.click();
}
const PATTERNS = { light: [10], medium: [18], success: [14, 60, 22], heavy: [30, 50, 30, 50, 60], warn: [40, 60, 40] };
const TAPS = { light: 1, medium: 1, success: 2, heavy: 3, warn: 2 };
/** kind: light | medium | success | heavy | warn */
export function buzz(kind = 'light') {
  if (!hapticOn()) return;
  try {
    if (navigator.vibrate && navigator.vibrate(PATTERNS[kind] || 10)) return;
    for (let i = 0; i < (TAPS[kind] || 1); i++) setTimeout(iosTap, i * 110);
  } catch { }
}

/** Full-screen burst of confetti with a "New PR" card. */
export function prCelebrate({ ex, kinds = [], detail = '' }) {
  sound('pr'); buzz('heavy');
  document.querySelector('.pr-pop')?.remove();
  const el = document.createElement('div');
  el.className = 'pr-pop';
  const colors = ['#ffd60a', '#ff9f0a', '#30d158', '#64d2ff', '#ff453a', '#ffffff'];
  const bits = Array.from({ length: 34 }, (_, i) => {
    const a = (i / 34) * Math.PI * 2 + Math.random() * 0.4, d = 90 + Math.random() * 120;
    return `<i style="--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d - 40}px;--r:${Math.random() * 720 - 360}deg;background:${colors[i % colors.length]};animation-delay:${Math.random() * 60}ms"></i>`;
  }).join('');
  el.innerHTML = `<div class="pr-burst">${bits}</div><div class="pr-card"><div class="pr-medal">🏆</div><div class="pr-title">New PR!</div><div class="pr-ex">${esc(ex)}</div>
    ${kinds.length ? `<div class="pr-kinds">${kinds.map(k => `<span>${esc(k)}</span>`).join('')}</div>` : ''}${detail ? `<div class="pr-detail">${esc(detail)}</div>` : ''}</div>`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2300);
  setTimeout(() => el.remove(), 2700);
}
