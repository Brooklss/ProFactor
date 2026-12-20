// Streaks: the animated logging flame and the gym-weeks streak.
// On Today it's a single compact row; the details live in the Streaks sheet.
import { list } from '../store.js';
import { A, sheet, sheetHead, toast, icon } from '../ui.js';
import { esc, today, dayDiff } from '../util.js';
import { loggingStreak, isLogged, entriesByDate } from '../calc.js';
import { streakWeeks, weekStart } from '../lift.js';
import { buzz } from '../fx.js';

// ---------- colour tiers: the flame (and each chip) changes colour as the count climbs ----------
export const TIERS = [
  { min: 1, name: 'Orange', c: ['#ffb02e', '#ff5a1f', '#e0301e'], core: ['#fff6c8', '#ffcf3a'], tc: '#ff7a1a', glow: '255,110,30' },
  { min: 7, name: 'Gold', c: ['#fff09a', '#ffc21a', '#ff8c00'], core: ['#ffffff', '#fff3b0'], tc: '#ffc21a', glow: '255,195,40' },
  { min: 14, name: 'Red', c: ['#ffab80', '#ff3b30', '#b80d1c'], core: ['#fff0d0', '#ffb36b'], tc: '#ff453a', glow: '255,60,40' },
  { min: 30, name: 'Pink', c: ['#ffb3df', '#ff3ea5', '#b0137f'], core: ['#ffffff', '#ffd0ee'], tc: '#ff4fae', glow: '255,60,170' },
  { min: 60, name: 'Purple', c: ['#dcb3ff', '#9b4dff', '#5317c9'], core: ['#ffffff', '#ead6ff'], tc: '#a865ff', glow: '155,80,255' },
  { min: 100, name: 'Blue', c: ['#c8ecff', '#4aa8ff', '#1846d1'], core: ['#ffffff', '#d2f2ff'], tc: '#4aa8ff', glow: '80,160,255' },
  { min: 180, name: 'Teal', c: ['#c4fff2', '#2ee6c0', '#078a74'], core: ['#ffffff', '#dafff6'], tc: '#2ee6c0', glow: '40,230,190' },
  { min: 365, name: 'Diamond', c: ['#ffffff', '#dfe9ff', '#8fa8ff'], core: ['#ffffff', '#ffffff'], tc: '#cfdcff', glow: '210,225,255' },
];
const OUT = { name: 'Out', c: ['#6b6b70', '#4a4a4f', '#3a3a3e'], core: ['#8a8a90', '#6b6b70'], tc: '#8a8a90', glow: '0,0,0' };
/** Tier for a count in days (weeks count as 7 days each). */
export const tierFor = days => [...TIERS].reverse().find(t => days >= t.min) || OUT;
const nextTier = days => TIERS.find(t => t.min > days) || null;

let fid = 0;
/** Animated flame. state: 'lit' (done for today) | 'ember' (alive, not done yet) | 'out'. Colour follows the tier. */
export function flameSVG(days, state, size = 24) {
  const id = 'fl' + (++fid), T = state === 'out' ? OUT : tierFor(Math.max(1, days));
  return `<svg class="flame ${state}${T.min >= 365 ? ' diamond' : ''}" style="--glow:${T.glow}" width="${size}" height="${Math.round(size * 7 / 6)}" viewBox="0 0 24 28" aria-hidden="true"><defs>
    <linearGradient id="${id}o" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${T.c[2]}"/><stop offset=".55" stop-color="${T.c[1]}"/><stop offset="1" stop-color="${T.c[0]}"/></linearGradient>
    <linearGradient id="${id}c" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${T.core[0]}"/><stop offset="1" stop-color="${T.core[1]}"/></linearGradient></defs>
    <g class="fl-body"><path d="M12 1C14 6 20 10 20 19A8 8 0 014 19C4 14 7 11 8 8 9 11 10 12 11 13 11 8 10 5 12 1Z" fill="url(#${id}o)"/>
    <path class="fl-core" d="M12 12.5C13.2 15.6 16 17.6 16 21.6A4 4 0 018 21.6C8 18.8 10.2 16.6 12 12.5Z" fill="url(#${id}c)"/></g></svg>`;
}
/** "Next colour" line with a bar in the next tier's colour. */
function tierBar(days, unit = 'day', per = 1) {
  const T = tierFor(days), N = nextTier(days);
  if (!N) return `<div class="tier-line"><span style="color:${T.tc}">${T.name}</span> · top colour reached</div>`;
  const from = T.min || 0, pct = Math.min(100, Math.max(4, (days - from) / (N.min - from) * 100));
  const left = Math.ceil((N.min - days) / per);
  return `<div class="tier-line"><span style="color:${T.tc}">${T.name}</span><span class="muted"> · ${left} ${unit}${left === 1 ? '' : 's'} to </span><span style="color:${N.tc}">${N.name}</span></div>
    <div class="tier-bar"><i style="width:${pct}%;background:linear-gradient(90deg,${T.tc},${N.tc})"></i></div>`;
}

// ---------- logging + gym streaks ----------
function bestLogging() {
  let best = 0, run = 0, prev = null;
  for (const d of Object.keys(entriesByDate()).filter(isLogged).sort()) { run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return Math.max(best, loggingStreak());
}
const liftedThisWeek = () => list('lifts').some(l => l.date && weekStart(l.date) === weekStart(today()));
const hasLifts = () => list('lifts').length > 0;

// Celebrate once when a streak reaches a new colour (remembered on this device only).
function celebrate(key, days, label) {
  const T = tierFor(days); if (!T.min || T.min < 7) return;
  const k = 'pf:tier:' + key, seen = Number(localStorage.getItem(k) || 0);
  if (T.min > seen) { localStorage.setItem(k, String(T.min)); if (seen) setTimeout(() => { toast(`${label}: ${T.name} flame unlocked`); buzz('success'); }, 400); }
  else if (T.min < seen) localStorage.setItem(k, String(T.min));
}

// ---------- the compact row on Today ----------
export function streakStripHTML() {
  const n = loggingStreak(), state = isLogged(today()) ? 'lit' : n ? 'ember' : 'out';
  celebrate('log', n, `${n}-day logging streak`);
  const gw = streakWeeks(), gymLit = liftedThisWeek();
  if (gw) celebrate('gym', gw * 7, `${gw}-week gym streak`);
  const gym = hasLifts() ? `<button class="st-chip ${gymLit ? 'gym lit' : 'gym'}" style="--tc:${(gw > 0 ? tierFor(gw * 7) : OUT).tc}" data-a="${A(() => openStreaks())}" title="${gymLit ? 'Trained this week' : 'Train this week to keep it'}">${icon('dumbbell', 13)}<b>${gw}</b><span>wk gym</span></button>` : '';
  return `<div class="streakbar">
    <button class="st-main ${state}" data-a="${A(() => openStreaks())}" title="${state === 'ember' ? 'Log food today to keep your streak' : 'Your logging streak'}">${flameSVG(n, state, 22)}<b>${n}</b><span>${state === 'ember' ? 'log today' : `day${n === 1 ? '' : 's'}`}</span></button>
    ${gym ? `<div class="st-habits">${gym}</div>` : ''}
  </div>`;
}

// ---------- the Streaks sheet ----------
export function openStreaks() {
  return sheet(sh => {
    const n = loggingStreak(), state = isLogged(today()) ? 'lit' : n ? 'ember' : 'out', best = bestLogging();
    const gw = streakWeeks(), gymLit = liftedThisWeek();
    return `${sheetHead('Streaks', sh)}<div class="pad">
      <div class="st-hero">${flameSVG(n, state, 64)}<div class="grow"><div class="st-big">${n}<small> day${n === 1 ? '' : 's'} logging</small></div>
        <div class="muted small">${state === 'lit' ? 'Logged today. Keep it going tomorrow.' : state === 'ember' ? 'Log any food today to keep it alive.' : 'Log food today to start a streak.'} Best ${best}.</div>
        ${tierBar(n)}</div></div>
      ${hasLifts() ? `<div class="st-row"><div class="st-row-top">${flameSVG(gw * 7, gymLit ? 'lit' : gw ? 'ember' : 'out', 18)}<div class="grow"><b>${gw}-week gym streak</b><div class="muted small">${gymLit ? 'Trained this week' : gw ? 'Train once this week to keep it' : 'Train this week to start one'}</div>${tierBar(gw * 7, 'week', 7)}</div></div></div>` : ''}
      <div class="tier-key mt">${TIERS.map(t => `<span title="${t.name}">${flameSVG(t.min, 'still', 16)}<small>${t.min}</small></span>`).join('')}</div>
      <p class="muted small center">Colours unlock at these day counts. Gym weeks count as 7 days each.</p>
    </div>`;
  });
}
