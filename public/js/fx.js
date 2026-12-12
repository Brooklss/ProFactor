// Workout feedback: short synthesized sounds, haptics and the PR celebration.
// Sounds are generated with Web Audio (no files to download). Haptics use navigator.vibrate where it
// exists (Android) and, on iPhone, the iOS 18+ trick of toggling a hidden "switch" checkbox, which
// makes Safari play the system haptic tap.
import { S } from './store.js';
import { esc } from './util.js';

let ac = null;
const ctx = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; } };
// iOS only lets audio start after a tap, so warm it up on the first one
['touchend', 'pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, () => ctx(), { once: true, passive: true }));

const soundOn = () => S().settings?.sounds !== false;
const hapticOn = () => S().settings?.haptics !== false;

function tone(freq, start, dur, { type = 'sine', vol = 0.18, to } = {}) {
  const a = ctx(); if (!a) return;
  const t = a.currentTime + start, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const SOUNDS = {
  set: () => { tone(660, 0, 0.09, { type: 'triangle', vol: 0.16 }); tone(990, 0.06, 0.12, { type: 'triangle', vol: 0.12 }); },
  undo: () => tone(520, 0, 0.1, { type: 'triangle', vol: 0.1, to: 380 }),
  restStart: () => tone(440, 0, 0.14, { vol: 0.08, to: 520 }),
  tick: () => tone(1200, 0, 0.05, { type: 'square', vol: 0.05 }),
  restDone: () => { tone(880, 0, 0.16, { vol: 0.22 }); tone(880, 0.22, 0.16, { vol: 0.22 }); tone(1320, 0.44, 0.3, { vol: 0.2 }); },
  pr: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, i === 3 ? 0.45 : 0.16, { type: 'triangle', vol: 0.18 })),
  finish: () => { [392, 494, 587].forEach(f => tone(f, 0, 0.7, { vol: 0.1 })); [523, 659, 784].forEach(f => tone(f, 0.35, 0.9, { vol: 0.1 })); },
  add: () => tone(740, 0, 0.07, { type: 'triangle', vol: 0.08 }),
};
export function sound(name) { if (soundOn()) try { SOUNDS[name]?.(); } catch { } }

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
