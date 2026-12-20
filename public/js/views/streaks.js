// Streaks: the animated logging flame, plus small personal habit streaks (build one, or quit one).
// Kept to a single compact row on Today; everything else lives in the Streaks sheet.
import { list, get, put, del, add } from '../store.js';
import { A, sheet, sheetHead, toast, icon, confirmBox, seg } from '../ui.js';
import { esc, today, addDays, dayDiff, dateRange, prettyDate } from '../util.js';
import { loggingStreak, isLogged, entriesByDate } from '../calc.js';
import { buzz, sound } from '../fx.js';

const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365, 500, 1000];
let fid = 0;

/** Animated flame. state: 'lit' (done today) | 'ember' (alive, not done yet today) | 'out'. Hotter tiers at 30 and 100 days. */
export function flameSVG(n, state, size = 24) {
  const id = 'fl' + (++fid);
  const tier = state === 'out' ? 'out' : n >= 100 ? 'blue' : n >= 30 ? 'hot' : 'warm';
  const outer = { warm: ['#ffb02e', '#ff5a1f', '#e0301e'], hot: ['#ffd04a', '#ff7a1a', '#ff3b1f'], blue: ['#bfe8ff', '#4aa8ff', '#5b4bff'], out: ['#6b6b70', '#4a4a4f', '#3a3a3e'] }[tier];
  const core = { warm: ['#fff6c8', '#ffcf3a'], hot: ['#ffffff', '#ffe27a'], blue: ['#ffffff', '#c9f0ff'], out: ['#8a8a90', '#6b6b70'] }[tier];
  return `<svg class="flame ${state} ${tier}" width="${size}" height="${Math.round(size * 7 / 6)}" viewBox="0 0 24 28" aria-hidden="true"><defs>
    <linearGradient id="${id}o" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${outer[2]}"/><stop offset=".55" stop-color="${outer[1]}"/><stop offset="1" stop-color="${outer[0]}"/></linearGradient>
    <linearGradient id="${id}c" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${core[0]}"/><stop offset="1" stop-color="${core[1]}"/></linearGradient></defs>
    <g class="fl-body"><path d="M12 1C14 6 20 10 20 19A8 8 0 014 19C4 14 7 11 8 8 9 11 10 12 11 13 11 8 10 5 12 1Z" fill="url(#${id}o)"/>
    <path class="fl-core" d="M12 12.5C13.2 15.6 16 17.6 16 21.6A4 4 0 018 21.6C8 18.8 10.2 16.6 12 12.5Z" fill="url(#${id}c)"/></g></svg>`;
}

// ---------- logging streak ----------
function bestLogging() {
  const days = new Set(Object.keys(entriesByDate()).filter(isLogged));
  let best = 0, run = 0, prev = null;
  for (const d of [...days].sort()) { run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return Math.max(best, loggingStreak());
}

// ---------- habits ----------
const habits = () => list('habits').sort((a, b) => (a.order ?? a.u) - (b.order ?? b.u));
const logged = (h, d) => !!get('habitLog', `${h.id}|${d}`);
const slips = h => list('habitLog').filter(x => x.h === h.id && x.slip).map(x => x.date).sort();

/** Current streak for a habit, and whether today is done. Build: consecutive checked days. Quit: days since start or the last slip. */
export function habitStreak(h) {
  const t = today();
  if (h.kind === 'quit') {
    const s = slips(h), last = s.length ? addDays(s[s.length - 1], 1) : h.start || t;
    return { n: Math.max(0, dayDiff(last, t)), done: true };
  }
  let d = t, n = 0;
  const done = logged(h, t);
  if (!done) d = addDays(d, -1);
  while (logged(h, d)) { n++; d = addDays(d, -1); }
  return { n, done };
}
function habitBest(h) {
  if (h.kind === 'quit') {
    const pts = [h.start || today(), ...slips(h).flatMap(s => [s, addDays(s, 1)]), today()];
    let best = 0;
    for (let i = 0; i + 1 < pts.length; i += 2) best = Math.max(best, dayDiff(pts[i], pts[i + 1]));
    return best;
  }
  const ds = list('habitLog').filter(x => x.h === h.id && !x.slip).map(x => x.date).sort();
  let best = 0, run = 0, prev = null;
  for (const d of ds) { run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return best;
}
function toggleToday(h, el) {
  const key = `${h.id}|${today()}`;
  if (get('habitLog', key)) { del('habitLog', key); sound('undo'); return; }
  put('habitLog', key, { h: h.id, date: today() });
  const { n } = habitStreak(h);
  buzz('success'); sound('set');
  if (MILESTONES.includes(n)) toast(`🔥 ${n}-day streak: ${h.name}`);
  el?.classList.add('pop');
}

/** The one-row strip on Today: logging flame, then habit chips. */
export function streakStripHTML() {
  const n = loggingStreak(), state = isLogged(today()) ? 'lit' : n ? 'ember' : 'out';
  const hs = habits();
  const chips = hs.map(h => {
    const s = habitStreak(h);
    if (h.kind === 'quit') return `<button class="st-chip quit" data-a="${A(() => openStreaks())}" title="${esc(h.name)}: ${s.n} days free">${icon('lock', 13)}<b>${s.n}</b><span>${esc(h.name)}</span></button>`;
    return `<button class="st-chip ${s.done ? 'done' : 'todo'}" data-a="${A(el => { toggleToday(h, el); })}" title="${s.done ? 'Done today. Tap to undo' : 'Tap when done today'}">${s.done ? icon('check', 13) : '<i class="st-ring"></i>'}<b>${s.n}</b><span>${esc(h.name)}</span></button>`;
  }).join('');
  return `<div class="streakbar">
    <button class="st-main ${state}" data-a="${A(() => openStreaks())}" title="${state === 'ember' ? 'Log food today to keep your streak' : 'Your logging streak'}">${flameSVG(n, state, 22)}<b>${n}</b><span>${state === 'ember' ? 'log today' : `day${n === 1 ? '' : 's'}`}</span></button>
    <div class="st-habits">${chips}${hs.length ? '' : `<button class="st-chip add" data-a="${A(() => openStreaks(true))}">${icon('plus', 13)}<span>Habit</span></button>`}</div>
  </div>`;
}

// ---------- the Streaks sheet ----------
export function openStreaks(adding = false) {
  const st = { adding, name: '', kind: 'build', start: today() };
  return sheet(sh => {
    const n = loggingStreak(), state = isLogged(today()) ? 'lit' : n ? 'ember' : 'out', best = bestLogging();
    const next = MILESTONES.find(m => m > n);
    const hs = habits();
    const row = h => {
      const s = habitStreak(h), b = habitBest(h);
      const dots = h.kind === 'quit' ? '' : `<div class="st-dots">${dateRange(addDays(today(), -13), today()).map(d => `<i class="${logged(h, d) ? 'on' : ''}${d === today() ? ' today' : ''}"></i>`).join('')}</div>`;
      return `<div class="st-row"><div class="st-row-top">${h.kind === 'quit' ? `<span class="st-badge">${icon('lock', 14)}</span>` : flameSVG(s.n, s.done ? 'lit' : s.n ? 'ember' : 'out', 18)}
        <div class="grow"><b>${esc(h.name)}</b><div class="muted small">${h.kind === 'quit' ? `${s.n} day${s.n === 1 ? '' : 's'} free` : `${s.n}-day streak`} · best ${b}</div></div>
        ${h.kind === 'quit'
          ? `<button class="chip" data-a="${A(async () => { if (await confirmBox(`Start “${h.name}” again from day 0? Your best (${b} days) is kept.`, { ok: 'Reset' })) { add('habitLog', { h: h.id, date: today(), slip: true }); toast('Reset. Day 0 starts now'); sh.update(); } })}">I slipped</button>`
          : `<button class="chip${s.done ? ' on' : ''}" data-a="${A(el => { toggleToday(h, el); sh.update(); })}">${s.done ? 'Done ✓' : 'Done today'}</button>`}
        <button class="icon-btn" aria-label="Delete" data-a="${A(async () => { if (await confirmBox(`Delete “${h.name}” and its history?`, { ok: 'Delete', danger: true })) { list('habitLog').filter(x => x.h === h.id).forEach(x => del('habitLog', x.id)); del('habits', h.id); sh.update(); } })}">${icon('trash', 15)}</button></div>${dots}</div>`;
    };
    const form = st.adding ? `<div class="card pad mt">
      <input class="input" placeholder="${st.kind === 'quit' ? 'e.g. No soda, No vaping' : 'e.g. Read 10 pages, Stretch'}" value="${esc(st.name)}" maxlength="28" data-in="${A(el => { st.name = el.value; })}">
      <div class="mt">${seg([{ v: 'build', label: 'Build a habit' }, { v: 'quit', label: 'Quit a habit' }], st.kind, v => { st.kind = v; sh.update(); })}</div>
      ${st.kind === 'quit' ? `<label class="field mt"><span>Free since</span><input class="input" type="date" max="${today()}" value="${st.start}" data-ch="${A(el => { st.start = el.value || today(); })}"></label>` : ''}
      <p class="muted small mt">${st.kind === 'quit' ? 'Counts the days since you stopped. Tap “I slipped” if it happens, and it starts again.' : 'Tap it on Today each day you do it.'}</p>
      <div class="grid2 mt"><button class="btn ghost" data-a="${A(() => { st.adding = false; sh.update(); })}">Cancel</button>
      <button class="btn" data-a="${A(() => { const name = st.name.trim(); if (!name) { toast('Give it a name'); return; } add('habits', { name, kind: st.kind, start: st.kind === 'quit' ? st.start : today(), order: Date.now() }); st.adding = false; st.name = ''; toast('Added to Today'); sh.update(); })}">Add</button></div></div>` : '';
    return `${sheetHead('Streaks', sh)}<div class="pad">
      <div class="st-hero">${flameSVG(n, state, 64)}<div><div class="st-big">${n}<small> day${n === 1 ? '' : 's'}</small></div>
        <div class="muted small">${state === 'lit' ? 'Logged today. Keep it going tomorrow.' : state === 'ember' ? 'Log any food today to keep it alive.' : 'Log food today to start a streak.'}</div>
        <div class="muted small">Best ${best} day${best === 1 ? '' : 's'}${next ? ` · next milestone ${next}` : ''}</div></div></div>
      <div class="card-head mt"><h3>Habits</h3>${st.adding ? '' : `<button class="link" data-a="${A(() => { st.adding = true; sh.update(); })}">${icon('plus', 14)} Add</button>`}</div>
      ${form}
      ${hs.map(row).join('') || (st.adding ? '' : '<p class="muted small">Track anything that matters to you: a habit to build (read, stretch, meditate) or one to quit (soda, vaping, late-night snacks). They show as small chips on Today.</p>')}
    </div>`;
  });
}
