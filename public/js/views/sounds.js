// Sounds: how they play, what happens outside the app, and a list to hear each one.
import { S, setSingle } from '../store.js';
import { A, sheet, sheetHead, icon, seg, toast } from '../ui.js';
import { sound, cue, startTrack, isPhoneAudio, soundMode } from '../fx.js';
import { SOUNDS } from '../tones.js';
import { awayStatus, enableAway, whenAway, NOTIFY_WHERE } from '../push.js';

const on = k => S().settings?.[k] !== false;
const save = patch => setSingle('settings', { ...S().settings, ...patch });
/** Short state for the Settings row. */
export const soundsLabel = () => (on('sounds') ? 'On' : 'Off');

const LISTS = [['Lifting', ['set', 'soon', 'tick', 'rest', 'drop', 'next', 'last', 'pr', 'finish', 'level']], ['Timers and cardio', ['go', 'easy', 'half', 'time', 'start', 'pause', 'resume', 'lap', 'split', 'mark']]];
// iPhone lets a web app do one or the other, not both
const MODES = [
  { v: 'mix', label: 'Over my music', hint: 'Plays on top of Spotify or Apple Music. You won’t hear it if your iPhone is on silent.' },
  { v: 'always', label: 'Always', hint: 'Plays on silent and with your phone locked. Stops music from other apps.' },
];

// ---------- outside the app ----------
let away = ''; // awayStatus of this phone
/** Looks up whether notifications are on. Resolves to true if that changed. */
export const checkAway = () => awayStatus().then(v => { const was = away; away = v; return v !== was; }, () => false);
const AWAY = {
  ok: 'You get a notification when rest is over or an interval changes',
  off: 'Get a notification when rest is over or an interval changes',
  denied: `Notifications are blocked. Allow them in ${NOTIFY_WHERE}`,
  signin: 'Sign in to get a notification when rest is over',
  install: 'Add ProFactor to your home screen to get a notification when rest is over',
};
async function turnOn(done) {
  try { await enableAway(); if (S().settings.notify?.rest === false) save({ notify: { ...S().settings.notify, rest: true } }); toast('Notifications are on'); } catch (e) { toast(e.message); }
  await checkAway(); done?.();
}
let testAt = 0;
whenAway(() => (testAt > Date.now() ? [{ at: testAt, title: 'It works', body: 'This is how you’ll know rest is over.', url: '/#train', now: 'Sound test' }] : []));
function tryAway() {
  testAt = Date.now() + 10000;
  startTrack('test', [{ at: 10, name: 'rest' }], 11.3, { title: 'Sound test', text: 'Plays after 10 seconds' });
  setTimeout(() => { if (!document.hidden) cue('test', 'rest'); }, 10000);
  toast('Lock your phone now. It goes off in 10 seconds.', null, { ms: 8000 });
}

/** In the workout, until it is answered once: how sounds should play, then what happens outside the app. */
export function soundCardHTML(update) {
  if (!on('sounds')) return '';
  if (isPhoneAudio() && !S().settings.soundMode) return `<div class="card snd-card"><b>How should sounds play?</b>
    ${MODES.map(m => `<button data-a="${A(() => { save({ soundMode: m.v }); sound('rest'); update(); })}"><b>${m.label}</b><span>${m.hint}</span></button>`).join('')}</div>`;
  if (away !== 'off' || localStorage.getItem('pf:awayAsked')) return '';
  const asked = () => { localStorage.setItem('pf:awayAsked', '1'); update(); };
  return `<div class="card snd-card"><b>Leaving the app while you rest?</b><p class="muted small">${AWAY.off}.</p>
    <div class="row gap"><button class="btn sm" data-a="${A(() => turnOn(asked))}">Turn on</button><button class="btn sm ghost" data-a="${A(asked)}">Not now</button></div></div>`;
}

export function openSounds(onChange) {
  const s = sheet(sh => {
    const done = () => { sh.update(); onChange?.(); };
    const row = (ic, label, hint, key, val) => `<label class="row-btn">${icon(ic, 18)}<span class="grow">${label}${hint ? `<div class="muted tiny">${hint}</div>` : ''}</span><input type="checkbox" class="toggle" ${val ? 'checked' : ''} data-ch="${A(el => { save({ [key]: el.checked }); done(); })}"></label>`;
    const mode = soundMode();
    return `${sheetHead('Sounds', sh)}<div class="pad">
      ${row('volume', 'Sounds', 'A different one for each thing, so you know without looking', 'sounds', on('sounds'))}
      ${isPhoneAudio() && on('sounds') ? `${seg(MODES, mode, v => { save({ soundMode: v }); sound('rest'); done(); })}<p class="muted tiny snd-hint">${MODES.find(m => m.v === mode).hint}</p>` : ''}
      ${row('spark', 'Vibration', 'Small taps along with the sounds', 'haptics', on('haptics'))}
      ${'wakeLock' in navigator ? row('sun', 'Keep the screen on while resting', '', 'restAwake', on('restAwake')) : ''}
      ${AWAY[away] ? `<div class="section-label">Outside the app</div>
      <div class="row-btn">${icon('bell', 18)}<span class="grow">Notifications<div class="muted tiny">${AWAY[away]}</div></span>${away === 'off' ? `<button class="btn sm" data-a="${A(() => turnOn(done))}">Turn on</button>` : away === 'ok' ? '<span class="muted small">On</span>' : ''}</div>
      ${away === 'ok' || (isPhoneAudio() && on('sounds') && mode === 'always') ? `<button class="btn ghost block" data-a="${A(tryAway)}">Test it with your phone locked</button>` : ''}` : ''}
      ${on('sounds') ? LISTS.map(([title, names]) => `<div class="section-label">${title} <span class="muted small" style="font-weight:600">tap to hear</span></div>
      <div class="snd-list">${names.map(n => `<button data-a="${A(() => sound(n))}">${icon('play', 12)}<span>${SOUNDS[n].name}</span></button>`).join('')}</div>`).join('') : ''}</div>`;
  });
  checkAway().then(changed => { if (changed && !s.closed) s.update(); });
  return s;
}
