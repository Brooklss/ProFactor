// Workout feedback: short synthesized sounds (the notes are in tones.js), haptics, keeping the screen on, and the PR celebration.
// Haptics use navigator.vibrate where it exists (Android) and, on iPhone, the iOS 18+ trick of toggling a hidden
// "switch" checkbox, which makes Safari play the system haptic tap.
import { S } from './store.js';
import { esc } from './util.js';
import { SOUNDS } from './tones.js';
import { samples, wav, track } from './synth.js';
import { inApp, app } from './native.js';

const set = () => S().settings || {};
const soundOn = () => set().sounds !== false;
const hapticOn = () => set().haptics !== false;

// Two ways to make a sound. Everywhere but iPhone: Web Audio. On iPhone: ordinary audio files, because Web Audio there is
// muted by silent mode, stops outside the app, and on iOS 26 can go quiet for good in a home-screen app.
const ses = navigator.audioSession;
export const isPhoneAudio = () => !!ses;
/** iPhone: 'mix' plays over other apps' music but obeys silent mode. 'always' also plays on silent and with the phone
 *  locked, and stops other apps' music (iOS gives a web app no way to have both). */
export const soundMode = () => set().soundMode || (set().silentSounds ? 'always' : 'mix');

// ---------- Web Audio ----------
let ac = null;
const ctx = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); return ac; } catch { return null; } };
// Browsers only let audio start after a tap, so every tap makes sure it is running. If it won't come back, the next tap starts a fresh one.
const wakeUp = () => {
  const a = ctx(); if (!a || a.state === 'running') return;
  a.resume().catch(() => { });
  setTimeout(() => { if (ac === a && a.state !== 'running') { ac = null; a.close().catch(() => { }); } }, 600);
};
const buffers = {};
function playNotes(name) {
  const x = buffers[name] || (buffers[name] = samples(name, 44100)), b = ac.createBuffer(1, x.length, 44100), n = ac.createBufferSource();
  b.getChannelData(0).set(x); n.buffer = b; n.connect(ac.destination); n.start();
}

// ---------- audio files ----------
// An element may only play by itself once it has played in a tap, so the first tap plays a moment of (muted) silence on each.
// After the app was in the background they can be stuck, so the next tap makes new ones.
const files = {};
const fileOf = name => files[name] || (files[name] = URL.createObjectURL(new Blob(wav(name), { type: 'audio/wav' })));
let players = [], turn = 0, long = null, fresh = false;
const claim = () => { const t = soundMode() === 'always' ? 'playback' : 'transient'; try { if (ses.type !== t) ses.type = t; } catch { } };
/** The microphone needs the audio settings back to normal. The next sound sets them again. */
export const freeAudio = () => { try { if (ses) ses.type = 'auto'; } catch { } };
function getReady() {
  if (fresh || (navigator.userActivation && !navigator.userActivation.isActive)) return;
  const old = [players, long], make = () => { const a = new Audio(); a.muted = true; a.src = fileOf(''); a.play().catch(e => { if (e.name === 'NotAllowedError') { [players, long] = old; fresh = false; } }); return a; };
  claim(); fresh = true;
  players = [make(), make()];
  if (!trackOn()) { if (long) { long.onended = long.onloadedmetadata = null; long.removeAttribute('src'); long.load(); } long = make(); } // onTap then puts the track back on it, if there is one
}
function playFile(name) {
  claim();
  if (!players.length) players = [new Audio(), new Audio()];
  const a = players[turn = 1 - turn]; // two take turns, so one sound can fade while the next starts
  a.muted = false; a.src = fileOf(name); a.play().catch(() => { });
}

const onTap = () => { if (!soundOn()) return; if (!ses) return wakeUp(); getReady(); pickUp(); };
(ses ? ['touchend', 'click', 'keydown'] : ['touchend', 'pointerdown', 'keydown']).forEach(ev => document.addEventListener(ev, onTap, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  fresh = false;
  if (holds.size) grabScreen();
  if (ac) (ac.state === 'running' ? ac.suspend() : Promise.resolve()).then(() => ac?.resume()).catch(() => { }); // back from the lock screen
});

/** Plays a sound from tones.js. after: wait this many ms first, so it doesn't run into the one before. */
export function sound(name, { after = 0 } = {}) {
  if (!soundOn() || !SOUNDS[name]) return;
  clearTimeout(later); // something newer happened: the one still waiting is old news
  if (after) { later = setTimeout(() => sound(name), after); return; }
  try {
    if (ses) return playFile(name);
    const a = ctx(); if (!a) return;
    if (a.state === 'running') return playNotes(name);
    // still waking up: play it if that takes a moment, but never minutes late
    const t0 = Date.now(); a.resume().then(() => { if (Date.now() - t0 < 1500 && ac === a) playNotes(name); }, () => { });
  } catch { }
}
let later = null;

// ---------- one long track, so the sounds keep coming with the phone locked ----------
// iPhone freezes a web app you leave, unless it is playing audio. So in 'always' mode a rest or an interval session is one
// audio file, silent except for its sounds. While it plays, the app stays quiet itself (see cue).
const NONE = { key: '' };
let now = NONE; // the track: { key, url, sec, loop, t0: when it would have started from zero, held: paused on purpose }
export const trackOn = key => !!now.key && (!key || now.key === key) && !!long && !long.paused && !long.ended;
const trackAt = () => { const t = (Date.now() - now.t0) / 1000; return now.loop ? t % now.sec : t; };
function roll(from) {
  const a = long = long || new Audio(), me = now;
  now.t0 = Date.now() - from * 1000; now.held = false;
  a.muted = false; a.loop = now.loop; if (a.src !== now.url) a.src = now.url;
  a.currentTime = from;
  a.onloadedmetadata = () => { if (now === me && Math.abs(a.currentTime - trackAt()) > 0.7) a.currentTime = trackAt(); };
  a.onended = () => { if (now === me) stopTrack(); };
  a.play().catch(() => { }); // refused without a tap (the app was just reopened): the next tap gets it going
}
/** A call or another app stopped it, or it was never allowed to start: pick it up where it should be by now. */
function pickUp() { if (now.key && !now.held && !trackOn()) { if (trackAt() < now.sec) roll(trackAt()); else stopTrack(); } }
/** cues: [{ at: seconds, name }]. from: start this far in. title, text: shown on the lock screen. on: { play, pause } for its buttons. */
export function startTrack(key, cues, sec, { from = 0, loop = false, title = '', text = '', on = {} } = {}) {
  stopTrack();
  if (!ses || !soundOn() || soundMode() !== 'always') return;
  claim();
  now = { key, sec, loop, url: URL.createObjectURL(new Blob(track(cues, sec), { type: 'audio/wav' })) };
  roll(from);
  try {
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title, artist: text, album: 'ProFactor', artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    ms.setActionHandler('play', on.play || pickUp); ms.setActionHandler('pause', on.pause || null);
  } catch { }
}
/** Moves the track to this second and keeps playing. */
export function seekTrack(key, sec) { if (now.key === key) roll(sec); }
export function pauseTrack(key) { if (now.key === key) { now.held = true; long.pause(); } }
function stopTrack() {
  if (!now.key) return;
  const { url } = now; now = NONE;
  long.pause(); long.onended = long.onloadedmetadata = null; long.loop = false; long.removeAttribute('src'); long.load();
  URL.revokeObjectURL(url);
  try { navigator.mediaSession.metadata = null; } catch { }
}
/** Ends it, but lets a last sound that is already playing finish. */
export function endTrack(key) { if (now.key === key && !(trackOn() && !now.loop && now.sec - long.currentTime < 1.9)) stopTrack(); }
/** A sound that is also in the track with this key: plays only if the track isn't doing it. The Android app rings by itself while it is away. */
export const cue = (key, name) => { if (!trackOn(key) && !(inApp && document.hidden && app.notify)) sound(name); };

// ---------- keep the screen on while something is counting ----------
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
/** False if the phone wouldn't keep the screen on (Low Power Mode, or an older iPhone). */
export const screenHeld = () => !!lock && !lock.released;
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
