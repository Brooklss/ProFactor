// Streaks: the animated logging flame, the gym-weeks streak, and personal habit streaks (build one, or quit one).
// On Today it's a single compact row; everything else lives in the Streaks sheet.
import { list, get, put, del, add, patch } from '../store.js';
import { A, sheet, sheetHead, toast, icon, confirmBox, seg } from '../ui.js';
import { esc, today, addDays, dayDiff, dateRange, prettyDate, num } from '../util.js';
import { loggingStreak, isLogged, entriesByDate } from '../calc.js';
import { streakWeeks, weekStart } from '../lift.js';
import { buzz, sound } from '../fx.js';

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
const MILESTONES = [1, 3, 7, 14, 21, 30, 45, 60, 90, 100, 180, 200, 365, 500, 730, 1000];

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

// ---------- habits ----------
// habits: { name, kind: 'build'|'quit', preset, start, startT?, cost?, cur?, mins?, why?, private? }
// habitLog: build days keyed `${id}|${date}`; slips { h, date, slip: true }; urges { h, date, t, urge: true }.
export const QUIT_PRESETS = {
  smoking: { name: 'Smoking', icon: 'fire', cost: 'Spent a day', timeline: 'nicotine', co: true },
  vaping: { name: 'Vaping', icon: 'fire', cost: 'Spent a day', timeline: 'nicotine' },
  porn: { name: 'Porn', icon: 'lock', private: true, mins: true, note: 'Many people aim for 90 days as a reset. Notice your triggers (late nights, phone in bed, boredom) and plan around them.' },
  alcohol: { name: 'Alcohol', icon: 'drop', cost: 'Spent a day', note: 'If you drink heavily every day, stopping suddenly can be dangerous. Talk to a doctor before you stop.' },
  weed: { name: 'Weed', icon: 'spark', cost: 'Spent a day', note: 'Sleep and appetite often feel off for a week or two, then settle.' },
  gambling: { name: 'Gambling', icon: 'target', cost: 'Lost a day (average)', private: true },
  social: { name: 'Doom-scrolling', icon: 'clock', mins: true },
  soda: { name: 'Soda', icon: 'drop', cost: 'Spent a day' },
  junk: { name: 'Junk food', icon: 'bolt', cost: 'Spent a day' },
  nails: { name: 'Nail biting', icon: 'check' },
  custom: { name: '', icon: 'lock' },
};
// Well-documented milestones after the last cigarette or vape (CDC / NHS / WHO public guidance).
const NICOTINE = [
  { h: 0.33, t: 'Heart rate and blood pressure start to drop' },
  { h: 12, t: 'Carbon monoxide in your blood is back to normal', co: true },
  { h: 72, t: 'Nicotine is out of your body. Cravings often peak around now, then ease' },
  { h: 24 * 14, t: 'Circulation improves; walking and exercise get easier' },
  { h: 24 * 30, t: 'Coughing and shortness of breath start to drop' },
  { h: 24 * 90, t: 'Lung function up noticeably' },
  { h: 24 * 365, t: 'Risk of heart disease about half that of a smoker' },
  { h: 24 * 365 * 5, t: 'Stroke risk falls toward that of a non-smoker' },
  { h: 24 * 365 * 10, t: 'Lung cancer risk about half that of a smoker' },
];
const habits = () => list('habits').sort((a, b) => (a.order ?? a.u) - (b.order ?? b.u));
const logged = (h, d) => !!get('habitLog', `${h.id}|${d}`);
const hlog = h => list('habitLog').filter(x => x.h === h.id);
const slips = h => hlog(h).filter(x => x.slip).map(x => x.date).sort();
const urges = h => hlog(h).filter(x => x.urge);
// free since the later of the quit date and the day after the last slip (so editing the quit date always wins)
const freeSince = h => { const s = slips(h), st = h.start || today(); const a = s.length ? addDays(s[s.length - 1], 1) : st; return a > st ? a : st; };

/** Current streak for a habit. Build: consecutive checked days (today counts once done). Quit: days since start or last slip. */
export function habitStreak(h) {
  const t = today();
  if (h.kind === 'quit') return { n: Math.max(0, dayDiff(freeSince(h), t)), done: true };
  let d = t, n = 0;
  const done = logged(h, t);
  if (!done) d = addDays(d, -1);
  while (logged(h, d)) { n++; d = addDays(d, -1); }
  return { n, done };
}
function habitBest(h) {
  if (h.kind === 'quit') {
    const s = slips(h).filter(x => x >= (h.start || ''));
    let best = 0, from = h.start || today();
    for (const x of s) { best = Math.max(best, dayDiff(from, x)); from = addDays(x, 1); }
    return Math.max(best, dayDiff(from, today()));
  }
  let best = 0, run = 0, prev = null;
  for (const d of hlog(h).filter(x => !x.slip && !x.urge).map(x => x.date).sort()) { run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
/** Free time for a quit habit as "12d 4h" (uses the quit time if one was set and there's been no slip since). */
function freeFor(h) {
  const since = freeSince(h);
  const t0 = h.startT && since === h.start ? h.startT : new Date(since + 'T00:00').getTime();
  const ms = Math.max(0, Date.now() - t0), d = Math.floor(ms / 864e5), hr = Math.floor(ms % 864e5 / 36e5);
  return { ms, label: d ? `${d}d ${hr}h` : `${hr}h ${Math.floor(ms % 36e5 / 6e4)}m` };
}
function toggleDay(h, date, el) {
  const key = `${h.id}|${date}`;
  if (get('habitLog', key)) { del('habitLog', key); sound('undo'); return; }
  put('habitLog', key, { h: h.id, date });
  buzz('success'); sound('set');
  if (date === today()) { const { n } = habitStreak(h); if (TIERS.some(t => t.min === n) && n > 1) toast(`🔥 ${n} days: ${h.name}. New colour: ${tierFor(n).name}`); else if (MILESTONES.includes(n) && n > 1) toast(`🔥 ${n}-day streak: ${h.name}`); }
  el?.classList.add('pop');
}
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
  const hs = habits();
  const chip = (cls, days, inner, a, title) => `<button class="st-chip ${cls}" style="--tc:${(days > 0 ? tierFor(days) : OUT).tc}" data-a="${A(a)}" title="${esc(title)}">${inner}</button>`;
  const chips = hs.map(h => {
    const s = habitStreak(h);
    celebrate(h.id, s.n, h.private ? 'Private habit' : h.name);
    const name = h.private ? 'Private' : esc(h.name);
    if (h.kind === 'quit') return chip('quit', s.n, `${icon(h.private ? 'lock' : QUIT_PRESETS[h.preset]?.icon || 'lock', 13)}<b>${s.n}</b><span>${name}</span>`, () => openStreaks({ focus: h.id }), `${h.private ? 'Private' : h.name}: ${s.n} days free`);
    return chip(s.done ? 'done' : 'todo', s.n, `${s.done ? icon('check', 13) : '<i class="st-ring"></i>'}<b>${s.n}</b><span>${name}</span>`, el => toggleDay(h, today(), el), s.done ? 'Done today. Tap to undo' : 'Tap when done today');
  }).join('');
  const gym = hasLifts() ? chip(gymLit ? 'gym lit' : 'gym', gw * 7, `${icon('dumbbell', 13)}<b>${gw}</b><span>wk gym</span>`, () => openStreaks(), gymLit ? 'Trained this week' : 'Train this week to keep it') : '';
  return `<div class="streakbar">
    <button class="st-main ${state}" data-a="${A(() => openStreaks())}" title="${state === 'ember' ? 'Log food today to keep your streak' : 'Your logging streak'}">${flameSVG(n, state, 22)}<b>${n}</b><span>${state === 'ember' ? 'log today' : `day${n === 1 ? '' : 's'}`}</span></button>
    <div class="st-habits">${gym}${chips}${hs.length ? '' : `<button class="st-chip add" data-a="${A(() => openStreaks({ adding: true }))}">${icon('plus', 13)}<span>Habit</span></button>`}</div>
  </div>`;
}

// ---------- urge helper: a calm minute ----------
function openUrge(h) {
  add('habitLog', { h: h.id, date: today(), t: Date.now(), urge: true });
  const s = sheet(sh => `${sheetHead('Ride it out', sh)}<div class="pad center">
    <div class="breathe"><i></i><span>Breathe</span></div>
    <p class="mt">Urges rise, peak and fade, usually within a few minutes. Breathe with the circle: in as it grows, out as it shrinks.</p>
    ${h.why ? `<div class="card pad mt" style="text-align:left"><div class="muted small">Why you’re quitting</div><b>${esc(h.why)}</b></div>` : ''}
    <p class="muted small mt">${urges(h).length} urge${urges(h).length === 1 ? '' : 's'} beaten so far · ${freeFor(h).label} free</p>
    <button class="btn block mt" data-a="${A(() => { toast('Nice. That’s one more beaten'); buzz('success'); sh.close(); })}">I’m OK now</button></div>`);
  return s;
}

// ---------- the Streaks sheet ----------
export function openStreaks(opts = {}) {
  const st = { form: opts.adding ? newForm() : null, focus: opts.focus || null };
  function newForm(h) {
    return h ? { id: h.id, kind: h.kind, preset: h.preset || (h.kind === 'quit' ? 'custom' : null), name: h.name, start: h.start || today(), time: h.startT ? new Date(h.startT).toTimeString().slice(0, 5) : '', cost: h.cost ?? '', cur: h.cur || '$', mins: h.mins ?? '', why: h.why || '', private: !!h.private }
      : { kind: 'build', preset: null, name: '', start: today(), time: '', cost: '', cur: '$', mins: '', why: '', private: false };
  }
  return sheet(sh => {
    if (st.form) return formHTML(sh);
    const n = loggingStreak(), state = isLogged(today()) ? 'lit' : n ? 'ember' : 'out', best = bestLogging();
    const gw = streakWeeks(), gymLit = liftedThisWeek();
    const hs = habits();
    return `${sheetHead('Streaks', sh)}<div class="pad">
      <div class="st-hero">${flameSVG(n, state, 64)}<div class="grow"><div class="st-big">${n}<small> day${n === 1 ? '' : 's'} logging</small></div>
        <div class="muted small">${state === 'lit' ? 'Logged today. Keep it going tomorrow.' : state === 'ember' ? 'Log any food today to keep it alive.' : 'Log food today to start a streak.'} Best ${best}.</div>
        ${tierBar(n)}</div></div>
      ${hasLifts() ? `<div class="st-row"><div class="st-row-top">${flameSVG(gw * 7, gymLit ? 'lit' : gw ? 'ember' : 'out', 18)}<div class="grow"><b>${gw}-week gym streak</b><div class="muted small">${gymLit ? 'Trained this week' : gw ? 'Train once this week to keep it' : 'Train this week to start one'}</div>${tierBar(gw * 7, 'week', 7)}</div></div></div>` : ''}
      <div class="card-head mt"><h3>Habits</h3><button class="link" data-a="${A(() => { st.form = newForm(); sh.update(); })}">${icon('plus', 14)} Add</button></div>
      ${hs.map(h => rowHTML(h, sh)).join('') || '<p class="muted small">Track anything that matters to you: a habit to build (read, stretch, pray, meditate) or one to quit (smoking, porn, alcohol, soda). They show as small chips on Today, and change colour as the streak grows.</p>'}
      <div class="tier-key mt">${TIERS.map(t => `<span title="${t.name}">${flameSVG(t.min, 'still', 16)}<small>${t.min}</small></span>`).join('')}</div>
      <p class="muted small center">Colours unlock at these day counts. Gym weeks count as 7 days each.</p>
    </div>`;
  });

  function rowHTML(h, sh) {
    const s = habitStreak(h), b = habitBest(h), T = s.n ? tierFor(s.n) : OUT, open = st.focus === h.id;
    const P = QUIT_PRESETS[h.preset] || {};
    const top = `<div class="st-row-top">${h.kind === 'quit' ? `<span class="st-badge" style="color:${T.tc}">${icon(P.icon || 'lock', 16)}</span>` : flameSVG(s.n, s.done ? 'lit' : s.n ? 'ember' : 'out', 18)}
      <button class="grow st-name" data-a="${A(() => { st.focus = open ? null : h.id; sh.update(); })}"><b>${esc(h.name)}</b>${h.private ? ` ${icon('lock', 12)}` : ''}<div class="muted small">${h.kind === 'quit' ? `${freeFor(h).label} free` : `${s.n}-day streak`} · best ${b}</div></button>
      ${h.kind === 'quit'
        ? `<button class="chip" data-a="${A(() => openUrge(h))}">Urge</button>`
        : `<button class="chip${s.done ? ' on' : ''}" style="${s.done ? `background:${T.tc};color:#111` : ''}" data-a="${A(el => { toggleDay(h, today(), el); sh.update(); })}">${s.done ? 'Done ✓' : 'Done today'}</button>`}</div>`;
    const dots = h.kind === 'quit' ? '' : `<div class="st-dots">${dateRange(addDays(today(), -13), today()).map(d => `<button aria-label="${prettyDate(d)}" class="${logged(h, d) ? 'on' : ''}${d === today() ? ' today' : ''}" style="${logged(h, d) ? `background:${T.tc}` : ''}" data-a="${A(() => { toggleDay(h, d); sh.update(); })}"></button>`).join('')}</div>`;
    let more = '';
    if (open) {
      if (h.kind === 'quit') {
        const days = s.n, f = freeFor(h), u = urges(h).length, sl = slips(h);
        const money = h.cost > 0 ? `${esc(h.cur || '$')}${num(Math.round(h.cost * f.ms / 864e5))}` : null;
        const time = h.mins > 0 ? Math.round(h.mins * f.ms / 864e5 / 60) : null;
        const tl = P.timeline === 'nicotine' ? NICOTINE.filter(m => P.co || !m.co) : null;
        const hrs = f.ms / 36e5;
        more = `<div class="st-more">
          ${tierBar(days)}
          <div class="stat-grid three mt">
            <div class="stat"><div class="stat-l">Free</div><div class="stat-v">${f.label}</div></div>
            ${money ? `<div class="stat"><div class="stat-l">Saved</div><div class="stat-v">${money}</div></div>` : ''}
            ${time != null ? `<div class="stat"><div class="stat-l">Time back</div><div class="stat-v">${num(time)}<small> h</small></div></div>` : ''}
            <div class="stat"><div class="stat-l">Urges beaten</div><div class="stat-v">${u}</div></div>
            <div class="stat"><div class="stat-l">Restarts</div><div class="stat-v">${sl.length}</div></div>
          </div>
          ${h.why ? `<div class="card pad mt"><div class="muted small">Why you’re quitting</div><b>${esc(h.why)}</b></div>` : ''}
          ${P.note ? `<p class="muted small mt">${esc(P.note)}</p>` : ''}
          ${tl ? `<h4 class="mt">What’s happening in your body</h4>${tl.map(m => `<div class="tl-row ${hrs >= m.h ? 'done' : ''}">${hrs >= m.h ? icon('check', 14) : '<i class="st-ring"></i>'}<span><b>${m.h < 1 ? '20 min' : m.h < 48 ? `${m.h} h` : m.h < 24 * 60 ? `${Math.round(m.h / 24)} days` : m.h < 24 * 365 ? `${Math.round(m.h / 24 / 30)} months` : `${Math.round(m.h / 24 / 365)} year${m.h >= 24 * 730 ? 's' : ''}`}</b> · ${esc(m.t)}</span></div>`).join('')}` : ''}
          <div class="grid2 mt"><button class="btn ghost" data-a="${A(async () => { if (await confirmBox(`Start “${h.name}” again from day 0? Your best (${b} days) is kept. Slips happen; what counts is starting again.`, { ok: 'Restart' })) { add('habitLog', { h: h.id, date: today(), slip: true }); patch('habits', h.id, { startT: null }); toast('Day 0. You’ve got this'); sh.update(); } })}">I slipped</button>
          <button class="btn ghost" data-a="${A(() => { st.form = newForm(h); sh.update(); })}">${icon('edit', 15)} Edit</button></div></div>`;
      } else {
        more = `<div class="st-more">${tierBar(s.n)}<p class="muted small">Tap a day above to mark or unmark it.</p>
          <button class="btn ghost block mt" data-a="${A(() => { st.form = newForm(h); sh.update(); })}">${icon('edit', 15)} Edit</button></div>`;
      }
    }
    return `<div class="st-row">${top}${dots}${more}</div>`;
  }

  function formHTML(sh) {
    const f = st.form, editing = !!f.id, P = f.preset ? QUIT_PRESETS[f.preset] : null;
    const field = (label, inner) => `<label class="field mt"><span>${label}</span>${inner}</label>`;
    const presetChips = f.kind === 'quit' ? `<div class="chip-row mt">${Object.entries(QUIT_PRESETS).map(([k, p]) => `<button class="chip${f.preset === k ? ' on' : ''}" data-a="${A(() => { f.preset = k; if (k !== 'custom' && (!f.name || Object.values(QUIT_PRESETS).some(x => x.name === f.name))) f.name = p.name; if (!editing) f.private = !!p.private; sh.update(); })}">${k === 'custom' ? 'Something else' : esc(p.name)}</button>`).join('')}</div>` : '';
    const h = editing ? get('habits', f.id) : null;
    const sl = h ? slips({ ...h, id: f.id }) : [];
    return `${sheetHead(editing ? 'Edit habit' : 'New habit', sh)}<div class="pad">
      ${seg([{ v: 'build', label: 'Build a habit' }, { v: 'quit', label: 'Quit a habit' }], f.kind, v => { f.kind = v; if (v === 'quit' && !f.preset) f.preset = 'custom'; sh.update(); })}
      ${presetChips}
      ${field('Name', `<input class="input" placeholder="${f.kind === 'quit' ? 'e.g. Smoking' : 'e.g. Read 10 pages'}" value="${esc(f.name)}" maxlength="28" data-in="${A(el => { f.name = el.value; })}">`)}
      ${f.kind === 'quit' ? `<div class="grid2">${field('Free since', `<input class="input" type="date" max="${today()}" value="${f.start}" data-ch="${A(el => { f.start = el.value || today(); })}">`)}
        ${field('Time (optional)', `<input class="input" type="time" value="${esc(f.time)}" data-ch="${A(el => { f.time = el.value; })}">`)}</div>
        <div class="grid2">${field(esc(P?.cost || 'Spent a day (optional)'), `<div class="row gap"><input class="input" style="width:58px" value="${esc(f.cur)}" maxlength="4" data-in="${A(el => { f.cur = el.value; })}"><input class="input grow" type="number" inputmode="decimal" placeholder="0" value="${esc(f.cost)}" data-in="${A(el => { f.cost = el.value; })}"></div>`)}
        ${field('Minutes a day (optional)', `<input class="input" type="number" inputmode="numeric" placeholder="0" value="${esc(f.mins)}" data-in="${A(el => { f.mins = el.value; })}">`)}</div>
        ${field('Why you’re quitting (shown when an urge hits)', `<textarea class="input" rows="2" maxlength="160" placeholder="e.g. For my lungs, for my kids, to feel in control" data-in="${A(el => { f.why = el.value; })}">${esc(f.why)}</textarea>`)}` : ''}
      <label class="list-row mt" style="cursor:pointer"><span class="grow">Hide the name on Today<br><span class="muted small">Shows “Private” instead</span></span><input type="checkbox" ${f.private ? 'checked' : ''} data-ch="${A(el => { f.private = el.checked; })}"></label>
      ${editing && f.kind === 'quit' && sl.length ? `<h4 class="mt">Restarts</h4>${sl.slice().reverse().map(d => `<div class="list-row"><span class="grow">${prettyDate(d)}</span><button class="icon-btn" aria-label="Remove" data-a="${A(() => { const x = hlog({ id: f.id }).find(y => y.slip && y.date === d); if (x) del('habitLog', x.id); sh.update(); })}">${icon('trash', 15)}</button></div>`).join('')}` : ''}
      <div class="grid2 mt"><button class="btn ghost" data-a="${A(() => { st.form = null; sh.update(); })}">Cancel</button>
      <button class="btn" data-a="${A(() => {
        const name = f.name.trim(); if (!name) { toast('Give it a name'); return; }
        const rec = { name, kind: f.kind, preset: f.kind === 'quit' ? f.preset || 'custom' : null, private: f.private };
        if (f.kind === 'quit') {
          rec.start = f.start; rec.startT = f.time ? new Date(`${f.start}T${f.time}`).getTime() : null;
          rec.cost = Number(f.cost) > 0 ? Number(f.cost) : null; rec.cur = (f.cur || '$').trim(); rec.mins = Number(f.mins) > 0 ? Number(f.mins) : null; rec.why = f.why.trim() || null;
        } else rec.start = h?.start || today();
        if (editing) { patch('habits', f.id, rec); toast('Saved'); st.focus = f.id; }
        else { add('habits', { ...rec, order: Date.now() }); toast('Added to Today'); }
        st.form = null; sh.update();
      })}">${editing ? 'Save' : 'Add'}</button></div>
      ${editing ? `<button class="btn ghost block mt danger-text" data-a="${A(async () => { if (await confirmBox(`Delete “${f.name}” and all its history?`, { ok: 'Delete', danger: true })) { hlog({ id: f.id }).forEach(x => del('habitLog', x.id)); del('habits', f.id); st.form = null; st.focus = null; sh.update(); } })}">Delete habit</button>` : ''}
    </div>`;
  }
}
