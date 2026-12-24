// Workout feedback: short synthesized sounds (the notes are in tones.js), haptics, keeping the screen on, and the PR celebration.
// Sounds are generated with Web Audio (no files to download). Haptics use navigator.vibrate where it
// exists (Android) and, on iPhone, the iOS 18+ trick of toggling a hidden "switch" checkbox, which
// makes Safari play the system haptic tap.
import { S } from './store.js';
import { esc } from './util.js';
import { SOUNDS, VOICES, lengthOf } from './tones.js';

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

function play(name) {
  const { on, notes } = SOUNDS[name], { parts, hold = 0 } = VOICES[on], t0 = ac.currentTime;
  for (const [freq, start, len, vol, to] of notes) for (const [type, up, loud, long] of parts) {
    const t = t0 + start, end = t + len * long, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq * up, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to * up, end);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * loud, t + 0.012);
    if (hold) g.gain.setValueAtTime(vol * loud, Math.max(t + 0.012, t + len * long * hold));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(end + 0.02);
  }
}

// "Play on silent": an iPhone mutes web apps on silent unless they play as media, which can pause your music.
// So it plays as media only for the sounds you listen for, not the small taps, and lets go right after.
const SMALL = ['set', 'undo', 'add'];
let letGo = null;
export const canPlayOnSilent = () => !!navigator.audioSession;
function overSilent(ms) {
  if (!set().silentSounds || !canPlayOnSilent()) return;
  try { if (navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { return; }
  clearTimeout(letGo); letGo = setTimeout(release, ms);
}
function release() {
  try { ac?.suspend().catch(() => { }); navigator.audioSession.type = 'auto'; } catch { }
}

/** Plays a sound from tones.js. after: wait this many ms first, so it doesn't run into the one before. */
export function sound(name, { after = 0 } = {}) {
  if (!soundOn() || !SOUNDS[name]) return;
  clearTimeout(later); // something newer happened: the one still waiting is old news
  if (after) { later = setTimeout(() => sound(name), after); return; }
  try {
    if (!SMALL.includes(name)) overSilent(lengthOf(name) + 1400);
    const a = ctx(); if (!a) return;
    if (a.state === 'running') return play(name);
    // still waking up: play it if that takes a moment, but never minutes late
    const t0 = Date.now(); a.resume().then(() => { if (Date.now() - t0 < 1500 && ac === a) play(name); }, () => { });
  } catch { }
}
let later = null;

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
