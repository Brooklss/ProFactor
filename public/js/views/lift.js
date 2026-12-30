// Weightlifting: live workout logger, routines, history, exercise detail and stats.
import { S, list, get, put, add, del, setSingle } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox, promptBox, mount, isDesk, dflow } from '../ui.js';
import { esc, num, today, addDays, prettyDate, shortDate, toKg, wUnit, uid, debounce, dstr, haptic, DOW } from '../util.js';
import { weekRows, dayShort } from './period.js';
import { lineChart, barChart, donut, heatmap, sparkline } from '../charts.js';
import {
  LIBRARY, MUSCLES, EQUIPMENT, TEMPLATES, exInfo, guessMuscle, exerciseMap, initials, history, prsFor, setPRs, lastSession, lastFull, repMaxes, suggest, targetsFor, finisher, index, stepKg, roundLoad,
  e1rm, isWork, isFull, bestSetOf, exPic, exGuide, loadExtLibrary, extLoaded, liftVolume, liftSets, liftMinutes, weekly, setsByMuscle, liftDays, streakWeeks, fmtLoad, fmtVol, setText, U, weekStart, muscleColor,
} from '../lift.js';
import { picImg, keepPics } from '../pics.js';
/** Round exercise thumbnail: a photo (or drawing) when we have one, otherwise initials. */
export function exAva(n, extra = '') {
  const pic = exPic(n);
  if (!pic && !extLoaded()) loadExtLibrary(); // it may be one of the 880, which redraws this once they're here
  if (!pic) return `<span class="ex-ava">${extra || esc(initials(n))}</span>`;
  return `<span class="ex-ava img ${pic.kind}" data-ini="${esc(initials(n))}">${extra}${picImg(pic.thumb, { small: true, last: pic.art?.thumb })}</span>`;
}
/** Start and end position that alternate, like a slow animation. */
function exPhoto(n) {
  const pic = exPic(n);
  if (!pic) return '';
  const im = pic.imgs.slice(0, 3);
  return `<div class="ex-photo ${pic.kind}${im.length > 1 ? ` anim n${im.length}` : ''}">${im.map((u, i) => picImg(u, { alt: i ? '' : n, last: i ? '' : pic.art?.imgs[0] })).join('')}</div>`;
}
/** The advice as it applies to the last set, which is where a drop starts from. */
const atLastSet = (sg, aims) => { const w = aims.filter(Boolean).pop()?.w; return sg && w ? { ...sg, w } : sg; };
/** What differs from the photo, and who took it. */
function exPhotoNote(n) {
  const p = exPic(n);
  return `<span class="muted tiny grow">${p?.note ? esc(p.note) : ''}${p?.by ? `${p.note ? '<br>' : ''}Photo: <a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.by)}</a>, ${esc(p.lic)}` : ''}</span>`;
}
const OC = { add: 'var(--ok)', reps: 'var(--blue)', deload: 'var(--warn)', hold: 'var(--blue)', new: 'var(--blue)', sets: 'var(--blue)', light: 'var(--warn)', near: 'var(--warn)', same: 'var(--blue)', ease: 'var(--ok)', stop: 'var(--danger)' };
import { openImport } from './import.js';
import { setLoad, dropWeight, matchPrev, targetText, suits, fmtSets, hardSets } from '../intensity.js';
import { setLetter, partialsOf, partialsTarget, countPartials, countingIn, stopCounting, touchSet, repsBox, countHTML, addDrop, finisherHTML, openSetInfo } from './intensity.js';
import { focusCardHTML, focusRowHTML, applyFocus, focusLiveHTML, focusTag } from './focus.js';
import { sound, buzz, prCelebrate, holdScreen, startTrack, endTrack, cue } from '../fx.js';
import { nextSet, shownSet, restCues } from '../cues.js';
import { openSounds, soundCardHTML, checkAway } from './sounds.js';
import { openRecap, shareRecap } from './recap.js';
import { whenAway } from '../push.js';
import { openPhotoPicker } from './photos.js';
import { recoveryCardHTML } from './body.js';
import { weekPlanHTML, dayChipsHTML, dayOrder } from './week.js';
import { openRecords as openRecordsSheet } from './records.js';
import { injuryCardHTML, injuryRowHTML, askInjurySwaps, easePlanned, watching, painNow, painHTML, worstPain, openLiveSwap, openInjury } from './injury.js';
const openRecords = () => openRecordsSheet({ exAva, openExercise });
import { programCardHTML, toolsGridHTML, advanceProgram, openPlates, openCountdown, openTool } from './tools.js';
import { warmups, gymSettings, RPE_OPTIONS } from '../gym.js';
const prTag = kinds => kinds.length ? `<span class="set-prs" title="Personal record">${icon('medal', 11)} ${kinds.join(' · ')}</span>` : '';

export const liftUI = { sec: 'workout', range: '3m' };
const rerender = () => window.dispatchEvent(new Event('pf:render'));
const live = () => S().liveLift?.active ? S().liveLift : null;
const saveLive = () => setSingle('liveLift', S().liveLift);
const saveLiveSoon = debounce(saveLive, 400);

// ======================= Train ▸ Lifting =======================
export function renderLifting() {
  const secs = [{ v: 'workout', label: 'Workout' }, { v: 'history', label: 'History' }, { v: 'exercises', label: 'Exercises' }, { v: 'stats', label: 'Stats' }];
  // the 880-exercise library (~1 MB) loads when you need it; otherwise later, while the phone is idle
  if (!extLoaded()) { if (liftUI.sec === 'exercises' || liftUI.sec === 'stats') loadExtLibrary(); else if (!liftUI.extIdle) { liftUI.extIdle = 1; setTimeout(() => (self.requestIdleCallback || (f => f()))(() => loadExtLibrary()), 8000); } }
  const body = liftUI.sec === 'history' ? historyHTML() : liftUI.sec === 'exercises' ? exercisesHTML() : liftUI.sec === 'stats' ? statsHTML() : workoutHTML();
  return `${seg(secs, liftUI.sec, v => { liftUI.sec = v; rerender(); window.scrollTo(0, 0); })}${isDesk() && liftUI.sec !== 'exercises' ? dflow(body) : body}`;
}

function workoutHTML() {
  const u = U();
  const L = live();
  const wk = weekly(8);
  const cur = wk[wk.length - 1];
  const routines = list('routines').sort((a, b) => (a.order ?? a.u) - (b.order ?? b.u));
  const n = index().lifts.length;
  setTimeout(() => keepPics([...new Set([...routines.flatMap(r => (r.ex || []).map(e => e.n)), ...index().lifts.slice(-20).flatMap(l => (l.ex || []).map(e => e.n))])].map(exPic).filter(Boolean)), 12000);
  return `
  ${L ? `<button class="banner" data-a="${A(openLive)}">${icon('dumbbell', 22)}<div class="grow"><b>${esc(L.title)}</b><div class="small">In progress · <span class="live-elapsed">${elapsed(L.start)}</span></div></div><span class="pill solid" style="background:var(--bg);color:var(--text)">Resume</span></button>`
    : ''}
  ${injuryCardHTML()}
  ${focusCardHTML()}
  ${L ? '' : programCardHTML()}

  <div class="section-title">Start <span class="row gap"><button class="btn xs ghost" data-a="${A(openTemplates)}">Templates</button><button class="btn xs ghost" data-a="${A(() => openRoutine())}">${icon('plus', 13)} Routine</button></span></div>
  ${routines.length ? `<div class="routine-list">${routines.map(r => `<div class="card routine">
      <div class="row between"><h3 style="margin:0">${esc(r.name)}</h3><button class="icon-btn" data-a="${A(() => routineMenu(r))}" aria-label="Routine options">${icon('dots')}</button></div>
      <div class="routine-ex">${esc(r.ex.map(e => e.n.replace(/ \(.*\)/, '')).join(' · '))}</div>
      ${r.days?.length ? `<div class="muted small mt">${icon('clock', 12)} ${dayOrder().filter(d => r.days.includes(d)).map(d => DOW[d]).join(' · ')}</div>` : ''}
      ${L ? '' : `<button class="btn block mt" data-a="${A(() => startWorkout({ routine: r }))}">Start ${esc(r.name)}</button>`}</div>`).join('')}</div>`
    : `<div class="card outline center"><p class="muted small">No routines yet. Start from a template like Push / Pull / Legs or build your own.</p>
      <div class="row gap"><button class="btn ghost grow" data-a="${A(openTemplates)}">Browse templates</button><button class="btn ghost grow" data-a="${A(() => openRoutine())}">New routine</button></div></div>`}
  ${L ? '' : `<button class="btn ghost block mt" data-a="${A(() => startWorkout())}">${icon('plus', 16)} Empty workout</button>`}

  ${weekPlanHTML()}
  ${recoveryCardHTML(true)}

  <div class="section-title">This week <span class="small muted">${streakWeeks() ? `${streakWeeks()}-week streak` : ''}</span></div>
  <div class="card">
    <div class="kpis"><div class="kpi"><div class="kpi-v">${cur.n}</div><div class="kpi-l">Workouts</div></div>
      <div class="kpi"><div class="kpi-v">${fmtVol(cur.vol)}</div><div class="kpi-l">Volume (${wUnit(u)})</div></div>
      <div class="kpi"><div class="kpi-v">${cur.sets}</div><div class="kpi-l">Sets</div></div></div>
    ${n ? barChart(wk.map((w, i) => ({ x: w.x, y: w.vol, label: 'Week of ' + shortDate(w.x), color: i === wk.length - 1 ? 'var(--ok)' : 'var(--blue)' })), { height: 96, color: 'var(--blue)', yFmt: v => fmtVol(v), tipFmt: v => `${fmtVol(v)} ${wUnit(u)}`, labels: 'auto' }) : `<p class="muted small">Log a workout or import your history from Hevy or Strong to see your progress.</p>`}
  </div>

  <div class="card menu-card">
    <button class="row-btn" data-a="${A(openRecords)}">${icon('trophy', 18)}<span class="grow">Personal records</span>${icon('chevR', 16)}</button>
    ${focusRowHTML()}
    ${injuryRowHTML()}
    <button class="row-btn" data-a="${A(openGymTools)}">${icon('tool', 18)}<span class="grow">Gym tools <span class="muted small">plates, warm-ups, 1RM, RPE, programs, AI</span></span>${icon('chevR', 16)}</button>
    <button class="row-btn" data-a="${A(() => openImport())}">${icon('upload', 18)}<span class="grow">Import workout history <span class="muted small">Hevy, Strong, CSV</span></span>${icon('chevR', 16)}</button>
  </div>`;
}
function openGymTools() {
  sheet(s => `${sheetHead('Gym tools', s)}<div class="pad">${toolsGridHTML()}</div>`, { full: true });
}

// ---------------- history ----------------
function periodRange(kind, off) {
  const t = today();
  if (kind === 'week') { const a = addDays(weekStart(t), -7 * off); return { a, b: addDays(a, 6), label: off === 0 ? 'This week' : off === 1 ? 'Last week' : `${shortDate(a)} – ${shortDate(addDays(a, 6))}` }; }
  if (kind === 'month') { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - off); const a = dstr(d); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0); return { a, b: dstr(e), label: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }; }
  if (kind === 'year') { const y = new Date().getFullYear() - off; return { a: `${y}-01-01`, b: `${y}-12-31`, label: String(y) }; }
  return { a: '0000-01-01', b: '9999-12-31', label: 'All time' };
}
function periodStats(lifts) {
  return { n: lifts.length, vol: lifts.reduce((a, l) => a + liftVolume(l), 0), sets: lifts.reduce((a, l) => a + liftSets(l), 0), min: lifts.reduce((a, l) => a + liftMinutes(l), 0) };
}
function deltaPill(cur, prev, fmt = v => num(v)) {
  if (!prev) return '';
  const d = cur - prev;
  if (!d) return `<div class="delta">same as before</div>`;
  return `<div class="delta ${d > 0 ? 'up-text' : 'down-text'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</div>`;
}

function historyHTML() {
  const u = U(), wu = wUnit(u);
  const all = index().lifts;
  if (!all.length) return `<div class="empty">No workouts yet.<br><button class="link mt" data-a="${A(() => openImport())}">Import from Hevy or Strong</button></div>`;
  const kind = liftUI.hp || 'month', off = liftUI.hoff || 0;
  const R = periodRange(kind, off);
  const inR = (l, r) => l.date >= r.a && l.date <= r.b;
  const lifts = all.filter(l => inR(l, R));
  let P = kind === 'all' ? null : periodRange(kind, off + 1);
  // for the period in progress, compare against the same number of days into the previous one
  const partial = P && off === 0;
  if (partial) P = { ...P, b: addDays(P.a, Math.max(0, Math.round((Date.parse(today()) - Date.parse(R.a)) / 864e5))) };
  const cur = periodStats(lifts), prev = P ? periodStats(all.filter(l => inR(l, P))) : null;
  const firstDate = all[0].date;
  const canBack = kind !== 'all' && R.a > firstDate;
  const nav = d => { liftUI.hoff = Math.max(0, off + d); liftUI.hday = null; liftUI.hweek = null; rerender(); };
  const setKind = k => { liftUI.hp = k; liftUI.hoff = 0; liftUI.hday = null; rerender(); };
  let html = `<div class="period-row">${seg([{ v: 'week', label: 'Week' }, { v: 'month', label: 'Month' }, { v: 'year', label: 'Year' }, { v: 'all', label: 'All' }], kind, setKind, 'mini')}</div>
    ${kind !== 'all' ? `<div class="cal-nav"><button class="icon-btn filled" ${canBack ? '' : 'disabled style="opacity:.3"'} data-a="${A(() => canBack && nav(1))}" aria-label="Previous">${icon('chevL', 18)}</button>
      <div class="cal-title">${esc(R.label)}</div>
      <button class="icon-btn filled" ${off ? '' : 'disabled style="opacity:.3"'} data-a="${A(() => off && nav(-1))}" aria-label="Next">${icon('chevR', 18)}</button></div>` : ''}
    <div class="card"><div class="stat-grid four" style="margin:0">
      <div><div class="stat-l">Workouts</div><div class="stat-v">${cur.n}</div>${deltaPill(cur.n, prev?.n)}</div>
      <div><div class="stat-l">Volume</div><div class="stat-v">${fmtVol(cur.vol)}<small> ${wu}</small></div>${deltaPill(cur.vol, prev?.vol, v => fmtVol(v))}</div>
      <div><div class="stat-l">Sets</div><div class="stat-v">${cur.sets}</div>${deltaPill(cur.sets, prev?.sets)}</div>
      <div><div class="stat-l">Time</div><div class="stat-v">${!cur.min ? '–' : cur.min >= 120 ? num(cur.min / 60, 1) + '<small>h</small>' : cur.min + '<small>m</small>'}</div>${cur.min ? deltaPill(cur.min, prev?.min, v => v + 'm') : ''}</div></div>
      ${prev ? `<div class="muted tiny" style="margin-top:6px">▲▼ vs ${partial ? 'the same point last' : 'the previous'} ${kind}</div>` : ''}</div>`;

  if (kind === 'week' || kind === 'month') html += `<div class="card">${calendarHTML(R, lifts, kind)}</div>`;
  if (kind === 'year' || kind === 'all') {
    // months list (tap to open that month)
    const months = new Map();
    for (const l of lifts) { const m = l.date.slice(0, 7); const x = months.get(m) || []; x.push(l); months.set(m, x); }
    const keys = [...months.keys()].sort().reverse();
    const maxN = Math.max(1, ...[...months.values()].map(x => x.length));
    const now = new Date();
    html += `<div class="card"><div class="card-head"><h3>By month</h3><span class="muted small">tap to open</span></div>
      ${keys.map(m => { const ls = months.get(m); const [y, mo] = m.split('-').map(Number); const moOff = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - mo);
        return `<button class="month-row" data-a="${A(() => { liftUI.hp = 'month'; liftUI.hoff = moOff; liftUI.hday = null; rerender(); })}"><span style="width:74px;font-weight:700">${new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short', year: kind === 'all' ? '2-digit' : undefined })}</span>
          <span class="mb"><div style="width:${ls.length / maxN * 100}%"></div></span><span style="width:96px;text-align:right" class="small"><b>${ls.length}</b> <span class="muted">· ${fmtVol(periodStats(ls).vol)}</span></span></button>`; }).join('') || '<div class="empty">No workouts</div>'}</div>`;
  }
  if (kind === 'year' || kind === 'all') {
    html += `<div class="card"><div class="card-head"><h3>Consistency</h3></div>${heatmap(liftDays(), { start: kind === 'all' ? firstDate : R.a, end: R.b, color: 'var(--ok)', legend: ['Fewer sets', 'More'], detail: (d, v) => { const ls = all.filter(l => l.date === d); return ls.length ? `${prettyDate(d, { full: true })} · ${ls.map(l => l.title || 'Workout').join(', ')} · ${v} sets` : `${prettyDate(d, { full: true })} · rest day`; } })}</div>`;
    return html;
  }

  // a tapped day shows its workouts; otherwise one summary row per week
  const day = liftUI.hday;
  if (day) {
    const ls = lifts.filter(l => l.date === day);
    html += `<div class="row between" style="margin:14px 4px 6px"><b>${prettyDate(day, { full: true })}</b><button class="link" data-a="${A(() => { liftUI.hday = null; rerender(); })}">Close</button></div>`;
    return html + (ls.length ? ls.map(l => liftCard(l, u)).join('') : '<div class="empty">No workout on this day.</div>');
  }
  if (!lifts.length) return html + `<div class="empty">No workouts in ${esc(R.label.toLowerCase())}.</div>`;
  const row = l => { const prs = prsFor(l.id); return `<button class="wk-item" data-a="${A(() => openLiftDetail(l.id))}"><span class="wd">${dayShort(l.date)}</span>
    <div class="grow"><b>${esc(l.title || 'Workout')}</b><span class="muted small">${liftSets(l)} sets · ${fmtVol(liftVolume(l))} ${wu}${liftMinutes(l) ? ' · ' + liftMinutes(l) + ' min' : ''}</span></div>
    ${prs.length ? `<span class="pr-badge">${icon('medal', 12)} ${prs.length}</span>` : ''}${icon('chevR', 14)}</button>`; };
  const openW = kind === 'week' ? weekStart(R.a) : liftUI.hweek;
  html += `<div class="section-label">${kind === 'week' ? 'This week’s workouts' : 'By week'}</div>` + weekRows([...lifts].reverse(), {
    open: openW, onToggle: w => { liftUI.hweek = w; rerender(); }, color: 'var(--ok)', row,
    summary: ls => { const st = periodStats(ls); return `${ls.length} workout${ls.length === 1 ? '' : 's'} · ${fmtVol(st.vol)} ${wu} · ${st.sets} sets`; },
  });
  return html;
}

function calendarHTML(R, lifts, kind) {
  const byDay = {}; for (const l of lifts) byDay[l.date] = (byDay[l.date] || 0) + 1;
  const t = today();
  let start = weekStart(R.a), end = kind === 'week' ? R.b : addDays(weekStart(R.b), 6);
  let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const n = byDay[d] || 0, out = d < R.a || d > R.b;
    const cls = ['cal-day', n ? 'has' : '', n > 1 ? 'multi' : '', d === t ? 'today' : '', d === liftUI.hday ? 'sel' : '', out ? 'out' : ''].filter(Boolean).join(' ');
    cells += `<button class="${cls}" ${n ? `data-a="${A(() => { liftUI.hday = liftUI.hday === d ? null : d; rerender(); })}"` : 'disabled'} aria-label="${d}${n ? `, ${n} workout${n > 1 ? 's' : ''}` : ''}">${+d.slice(8)}</button>`;
  }
  const days = Object.keys(byDay).length;
  return `<div class="cal-grid">${cells}</div><div class="hm-legend"><span>${days} training day${days === 1 ? '' : 's'}</span><span><i style="background:var(--ok)"></i> workout <i style="background:transparent;box-shadow:inset 0 0 0 1.5px var(--text)"></i> today</span></div>`;
}

function liftCard(l, u) {
  const prs = prsFor(l.id);
  return `<button class="card wk-card press" data-a="${A(() => openLiftDetail(l.id))}">
    <div class="row between"><h3 style="margin:0">${esc(l.title || 'Workout')}</h3>${prs.length ? `<span class="pr-badge">${icon('medal', 12)} ${prs.length} PR${prs.length === 1 ? '' : 's'}</span>` : ''}</div>
    <div class="muted small">${prettyDate(l.date)}${l.start ? ' · ' + new Date(l.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''}</div>
    <div class="kpis mt"><div class="kpi"><div class="kpi-v" style="font-size:16px">${liftMinutes(l) ? liftMinutes(l) + ' min' : '–'}</div><div class="kpi-l">Time</div></div>
      <div class="kpi"><div class="kpi-v" style="font-size:16px">${fmtVol(liftVolume(l))} ${wUnit(u)}</div><div class="kpi-l">Volume</div></div>
      <div class="kpi"><div class="kpi-v" style="font-size:16px">${liftSets(l)}</div><div class="kpi-l">Sets</div></div></div>
    <div class="hr"></div>
    ${(l.ex || []).slice(0, 5).map((e, ei) => { const w = e.sets.filter(isWork); const hasPR = e.sets.some((_, si) => setPRs(l.id, ei, si).length); const best = bestSetOf(e.sets); return `<div class="wk-ex"><span>${w.length} × ${esc(e.n)}${hasPR ? ` <span class="gold-text">${icon('medal', 12)}</span>` : ''}</span><span>${best ? setText(best, exInfo(e.n).type, u) : ''}</span></div>`; }).join('')}
    ${(l.ex || []).length > 5 ? `<div class="muted small">+${l.ex.length - 5} more</div>` : ''}
  </button>`;
}

export function openLiftDetail(id) {
  sheet(s => {
    const l = get('lifts', id);
    if (!l) return `${sheetHead('Workout', s)}<div class="empty">Deleted</div>`;
    const u = U();
    const prs = prsFor(id);
    return `${sheetHead(l.title || 'Workout', s, `<button class="icon-btn" data-a="${A(() => liftMenu(l, s))}">${icon('dots')}</button>`)}
    <div class="pad">
      <div class="muted small">${prettyDate(l.date, { full: true })}${l.source && l.source !== 'app' ? ` · imported from ${esc(l.source)}` : ''}</div>
      <div class="stat-grid three mt"><div class="stat"><div class="stat-l">Duration</div><div class="stat-v">${liftMinutes(l) || '–'}<small> min</small></div></div>
        <div class="stat"><div class="stat-l">Volume</div><div class="stat-v">${fmtVol(liftVolume(l))}<small> ${wUnit(u)}</small></div></div>
        <div class="stat"><div class="stat-l">Sets</div><div class="stat-v">${liftSets(l)}</div></div></div>
      ${hardNote(l)}
      ${prs.length ? `<div class="card mt" style="box-shadow:inset 3px 0 0 var(--gold)"><h3><span class="gold-text">${icon('medal', 16)}</span> Personal records</h3>${prs.map(p => `<div class="wk-ex row between small" style="padding:4px 0"><span>${esc(p.ex)}</span><span class="muted">${p.kind} · <b style="color:var(--text)">${p.kind === 'Most reps' ? p.v : fmtLoad(p.v) + ' ' + wUnit(u)}</b></span></div>`).join('')}</div>` : ''}
      ${l.notes ? `<p class="muted">${esc(l.notes)}</p>` : ''}
      ${(l.ex || []).map((e, ei) => { const t = exInfo(e.n).type; let n = 0; return `<div class="card">
        <button class="lx-head" data-a="${A(() => openExercise(e.n))}" style="width:100%">${exAva(e.n)}<span class="lx-name">${esc(e.n)}</span>${icon('chevR', 16)}</button>
        ${e.note ? `<div class="muted small mt">${esc(e.note)}</div>` : ''}${e.pain != null ? `<div class="muted small mt">Worst pain ${e.pain} out of 10</div>` : ''}
        <div class="mt">${e.sets.map((st, si) => { const pk = setPRs(l.id, ei, si); return `<div class="set-line${pk.length ? ' is-pr' : ''}"><span class="sn st-${st.t || 'n'}">${setLetter(st.t) || ++n}</span><span class="grow">${setText({ ...st, rpe: 0 }, t, u)}${st.rpe ? ` <span class="muted">@${st.rpe}</span>` : ''}${prTag(pk)}</span>${st.w > 0 && st.r > 0 && isFull(st) ? `<span class="muted small">e1RM ${fmtLoad(e1rm(st.w, st.r))}</span>` : ''}</div>`; }).join('')}</div></div>`; }).join('')}
      <div class="row gap" style="margin-bottom:10px"><button class="btn grow" data-a="${A(() => openRecap(l.id))}">${icon('trophy', 16)} Recap</button><button class="btn ghost grow" data-a="${A(() => shareRecap(l))}">${icon('upload', 16)} Share</button></div>
      <div class="row gap"><button class="btn ghost grow" data-a="${A(() => { s.close(); startWorkout({ from: l }); })}">${icon('copy', 16)} Repeat</button>
      <button class="btn ghost grow" data-a="${A(() => { saveAsRoutine(l); })}">${icon('list', 16)} Save as routine</button></div>
    </div>`;
  }, { full: true });
}
/** One line when drops make the hard sets differ from the sets logged. */
function hardNote(l) {
  const hard = (l.ex || []).reduce((a, e) => a + hardSets(e.sets), 0), drops = (l.ex || []).reduce((a, e) => a + e.sets.filter(x => x.t === 'd').length, 0);
  if (!drops) return '';
  return `<button class="goal-line" style="margin:4px 2px 12px" data-a="${A(openSetInfo)}">${icon('bolt', 14)}<span>With ${drops} drop${drops === 1 ? '' : 's'} at half a set each, that’s <b>${fmtSets(hard)} hard sets</b></span>${icon('info', 13)}</button>`;
}
function liftMenu(l, parent) {
  sheet(s => `${sheetHead('Workout', s)}<div class="pad menu">
    <button class="row-btn" data-a="${A(async () => { const t = await promptBox('Workout name', { value: l.title || '' }); if (t != null) { put('lifts', l.id, { ...get('lifts', l.id), title: t.trim() || 'Workout' }); s.close(); parent.update(); } })}">${icon('edit', 18)} Rename</button>
    <button class="row-btn" data-a="${A(async () => { const d = await promptBox('Date (YYYY-MM-DD)', { value: l.date, type: 'date' }); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { put('lifts', l.id, { ...get('lifts', l.id), date: d }); s.close(); parent.update(); } })}">${icon('clock', 18)} Change date</button>
    <button class="row-btn danger-text" data-a="${A(async () => { if (await confirmBox('Delete this workout?', { ok: 'Delete', danger: true })) { const old = get('lifts', l.id); del('lifts', l.id); s.close(); parent.close(); toast('Workout deleted', () => put('lifts', old.id, old)); } })}">${icon('trash', 18)} Delete workout</button>
  </div>`);
}
function saveAsRoutine(l) {
  const r = { name: l.title || 'Routine', ex: (l.ex || []).map(e => { const w = e.sets.filter(s => isWork(s) && s.t !== 'd'); const reps = w.map(s => s.r || 0).filter(Boolean); return { n: e.n, sup: e.sup || undefined, sets: Math.max(1, w.length), lo: reps.length ? Math.min(...reps) : 8, hi: reps.length ? Math.max(Math.max(...reps), Math.min(...reps) + 2) : 12, rest: 120 }; }) };
  add('routines', { ...r, id: uid() });
  toast('Saved as routine');
}

// ---------------- exercises ----------------
function exercisesHTML() {
  const mf = liftUI.exm || 'All';
  return exSearchHead(mf);
}
function exListData() {
  const q = (liftUI.exq || '').toLowerCase();
  const mf = liftUI.exm || 'All';
  const idx = index();
  const done = [...idx.byEx.values()].map(h => ({ name: h.name, n: h.length, last: h[h.length - 1].date, best: h.rec.best, info: exInfo(h.name) }));
  const doneSet = new Set(done.map(d => d.name.toLowerCase()));
  const rest = [...exerciseMap().values()].filter(e => !doneSet.has(e.name.toLowerCase())).map(e => ({ name: e.name, n: 0, info: e }));
  const qw = q.split(/\s+/).filter(Boolean);
  const filt = x => qw.every(w => x.name.toLowerCase().includes(w)) && (mf === 'All' || x.info.muscle === mf);
  const a = done.filter(filt).sort((x, y) => y.n - x.n), bAll = rest.filter(filt).sort((x, y) => (x.info.ext ? 1 : 0) - (y.info.ext ? 1 : 0) || x.name.localeCompare(y.name));
  const b = liftUI.exMore ? bAll : bAll.slice(0, 120);
  const row = x => `<button class="ex-row press" data-a="${A(() => openExercise(x.name))}">${exAva(x.name)}
    <span class="grow"><div class="fname">${esc(x.name)}</div><div class="fsub">${esc(x.info.muscle)}${x.n ? ` · ${x.n} session${x.n === 1 ? '' : 's'} · last ${shortDate(x.last)}` : ''}</div></span>
    ${x.best ? `<span class="fcal">${fmtLoad(x.best)}<small>e1RM</small></span>` : ''}</button>`;
  return { a, b, bAll, row };
}
function exSearchHead(mf) {
  return `<div class="searchbar">${icon('search', 18)}<input class="search-in" type="search" enterkeyhint="search" autocomplete="off" placeholder="Search exercises" value="${esc(liftUI.exq || '')}" data-in="${A(debounce(el => { liftUI.exq = el.value; liftUI.exMore = false; const box = document.getElementById('ex-list'); if (box) mount(box, exListHTML); else rerender(); }, 150))}"></div>
    <div class="chip-row scroll">${['All', ...MUSCLES].map(m => `<button class="chip ${m === mf ? 'on' : ''}" data-a="${A(() => { liftUI.exm = m; rerender(); })}">${m}</button>`).join('')}</div>
    <div id="ex-list">${exListHTML()}</div>`;
}
function exListHTML() {
  const { a, b, bAll, row } = exListData();
  return `${a.length ? `<div class="section-label">Your exercises</div>${a.map(row).join('')}` : ''}
    <div class="section-label"><span>${a.length ? 'More exercises' : 'All exercises'} <span class="muted small">${num(bAll.length)}</span></span><button class="link" data-a="${A(() => openCustomExercise())}">Create custom</button></div>
    ${b.map(row).join('') || '<div class="empty">No matches</div>'}
    ${bAll.length > b.length ? `<button class="btn ghost block mt" data-a="${A(() => { liftUI.exMore = true; rerender(); })}">Show all ${num(bAll.length)}</button>` : ''}`;
}

export function openExercise(name) {
  if (!extLoaded()) loadExtLibrary();
  const onlyPartials = history(name).length > 0 && !history(name).some(h => h.work.length);
  const st = { tab: 'summary', metric: onlyPartials ? 'vol' : 'best', range: 'all' };
  const s = sheet(s => {
    const u = U(), wu = wUnit(u);
    const info = exInfo(name);
    const h = history(name);
    const rec = h.rec;
    const tabs = seg([{ v: 'summary', label: 'Summary' }, { v: 'history', label: 'History' }, { v: 'records', label: 'Records' }], st.tab, v => { st.tab = v; s.update(); });
    let body = '';
    if (!h.length) { const sg = suggest(name, null); body = `${sg?.w || sg?.r ? `<div class="overload" style="--oc:${OC.new}"><div class="label">${icon('trend', 15)} Where to start</div>
        <div style="margin-top:4px"><b>${sg.w ? `${fmtLoad(sg.w)} ${wu} × ${sg.r}` : `${sg.r} reps`}</b></div><div class="muted small" style="margin-top:3px">${esc(sg.msg)}</div></div>` : ''}<div class="empty">No sets logged for this exercise yet.</div>`; }
    else if (st.tab === 'summary') {
      const since = st.range === '3m' ? addDays(today(), -91) : st.range === '1y' ? addDays(today(), -365) : '0000';
      const hh = h.filter(x => x.date >= since);
      const metric = { best: ['Est. 1RM', x => x.best], top: ['Heaviest', x => x.top], vol: ['Session volume', x => x.vol], reps: ['Best set reps', x => x.maxReps] }[st.metric];
      const byDay = new Map(); for (const x of hh) { const v = metric[1](x); if (!byDay.has(x.date) || v > byDay.get(x.date)) byDay.set(x.date, v); }
      const pts = [...byDay].map(([x, y]) => ({ x, y: st.metric === 'reps' ? y : +fmtLoad(y) || 0 }));
      const sg = suggest(name, null), aims = targetsFor(name, sg, lastFull(name)?.sets || [{}]);
      const first = hh[0], last = hh[hh.length - 1];
      const chg = first && last && first.best > 0 ? (last.best - first.best) / first.best * 100 : null;
      body = `${sg ? `<div class="overload" style="--oc:${OC[sg.kind] || 'var(--blue)'}"><div class="label">${icon('trend', 15)} Next session</div>
          <div style="margin-top:4px"><b>${targetText(aims, wu, fmtLoad)}</b> ${sg.kind === 'add' ? '<span class="pill up">Add weight</span>' : sg.kind === 'deload' ? '<span class="pill" style="color:var(--warn)">Deload</span>' : sg.kind === 'sets' ? '<span class="pill" style="color:var(--blue)">Add a set</span>' : sg.kind === 'hold' ? '<span class="pill" style="color:var(--blue)">Lighter, more reps</span>' : sg.kind === 'light' ? '<span class="pill" style="color:var(--warn)">Lighter while it heals</span>' : sg.kind === 'near' || sg.kind === 'same' ? `<span class="pill" style="color:${OC[sg.kind]}">Hold steady</span>` : sg.kind === 'ease' ? '<span class="pill up">Easing back in</span>' : '<span class="pill" style="color:var(--blue)">Add reps</span>'}</div>
          <div class="muted small" style="margin-top:3px">${esc(sg.msg)}</div>${finNext(name, sg, aims)}</div>` : ''}
        <div class="row between mt"><div class="chip-row" style="margin:0">${[['best', '1RM'], ['top', 'Heaviest'], ['vol', 'Volume'], ['reps', 'Reps']].filter(([k]) => !onlyPartials || k === 'vol').map(([k, l]) => `<button class="chip ${st.metric === k ? 'on' : ''}" data-a="${A(() => { st.metric = k; s.update(); })}">${l}</button>`).join('')}</div></div>
        <div class="card mt"><div class="row between"><div><div class="label">${metric[0]}</div><div class="tile-v">${pts.length ? num(pts[pts.length - 1].y, 1) : '–'}<small> ${st.metric === 'reps' ? 'reps' : wu}</small></div></div>
          ${chg != null && st.metric === 'best' ? `<span class="pill ${chg > 0 ? 'up' : chg < 0 ? 'down' : ''}">${chg >= 0 ? '+' : ''}${num(chg, 1)}%</span>` : ''}</div>
          ${lineChart([{ points: pts, color: 'var(--blue)', dots: true, area: true }], { height: 170, empty: 'No sessions in this range', tipFmt: v => `${num(v, 1)} ${st.metric === 'reps' ? 'reps' : wu}` })}
          <div class="row center mt">${seg([{ v: '3m', label: '3M' }, { v: '1y', label: '1Y' }, { v: 'all', label: 'All' }], st.range, v => { st.range = v; s.update(); }, 'mini')}</div></div>
        ${onlyPartials ? '<p class="muted small">You’ve only logged partials here. Full reps will start its records and estimated max.</p>' : ''}
        <div class="stat-grid">${onlyPartials ? '' : `<div class="stat"><div class="stat-l">Best est. 1RM</div><div class="stat-v">${fmtLoad(rec.best) || '–'}<small> ${wu}</small></div></div>
          <div class="stat"><div class="stat-l">Heaviest weight</div><div class="stat-v">${fmtLoad(rec.top) || '–'}<small> ${wu}</small></div></div>`}
          <div class="stat"><div class="stat-l">Sessions</div><div class="stat-v">${h.length}</div></div>
          <div class="stat"><div class="stat-l">Total reps</div><div class="stat-v">${num(h.reduce((a, x) => a + x.reps, 0))}</div></div></div>`;
    } else if (st.tab === 'history') {
      body = [...h].reverse().slice(0, 60).map(x => { let n = 0; return `<div class="card"><div class="row between"><b>${esc(x.title || 'Workout')}</b><span class="muted small">${prettyDate(x.date)}</span></div>
        <div class="mt">${x.sets.map((st2, si) => { const pk = setPRs(x.liftId, x.ei, si); return `<div class="set-line${pk.length ? ' is-pr' : ''}"><span class="sn st-${st2.t || 'n'}">${setLetter(st2.t) || ++n}</span><span class="grow">${setText(st2, info.type, u)}${prTag(pk)}</span>${st2.w > 0 && st2.r > 0 && isFull(st2) ? `<span class="muted small">${fmtLoad(e1rm(st2.w, st2.r))}</span>` : ''}</div>`; }).join('')}</div></div>`; }).join('');
    } else {
      const rm = repMaxes(name);
      const best = h.reduce((b, x) => (x.best > (b?.best || 0) ? x : b), null);
      body = `<div class="card"><table class="rec-table">
        <tr><td>Best est. 1RM</td><td>${fmtLoad(rec.best) || '–'} ${wu}</td></tr>
        <tr><td>Heaviest weight</td><td>${fmtLoad(rec.top) || '–'} ${wu}</td></tr>
        <tr><td>Best set volume</td><td>${fmtLoad(rec.bestSetVol) || '–'} ${wu}</td></tr>
        <tr><td>Most reps in a set</td><td>${rec.maxReps || '–'}</td></tr>
        ${best?.bestSet ? `<tr><td>Best set</td><td>${setText(best.bestSet, info.type, u)}</td></tr>` : ''}</table></div>
        ${Object.keys(rm).length ? `<div class="section-label">Rep maxes</div><div class="card"><table class="rec-table">${Object.entries(rm).filter(([r]) => r <= 12).map(([r, v]) => `<tr><td>${r} rep${r == 1 ? '' : 's'}</td><td>${fmtLoad(v.w)} ${wu}${v.implied ? '' : ` <span class="muted small" style="font-weight:500">${shortDate(v.date)}</span>`}</td></tr>`).join('')}</table></div>` : ''}`;
    }
    const g = exGuide(name);
    const cap = w => w.replace(/\b\w/g, c => c.toUpperCase());
    const guide = g ? `<details class="card how-to"${h.length ? '' : ' open'}><summary><b>How to do it</b><span class="muted small">${esc(cap(g.level || ''))}</span></summary>
        <div class="muted small" style="margin:6px 0 8px">Works: <b>${esc(g.prim.map(cap).join(', '))}</b>${g.sec.length ? ` · also ${esc(g.sec.map(cap).join(', '))}` : ''}</div>
        <ol class="steps small">${g.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol></details>` : '';
    return `${sheetHead(name, s)}<div class="pad">${exPhoto(name) ? `${exPhoto(name)}<div class="photo-change">${exPhotoNote(name)}<button class="link small" data-a="${A(() => openPhotoPicker(name, () => s.update()))}">${icon('camera', 13)} Change photo</button></div>` : `<button class="photo-pick" style="width:100%;margin:0 0 12px" data-a="${A(() => openPhotoPicker(name, () => s.update()))}">${icon('photo', 22)}<span><b>Add a photo</b><br><span class="muted small">Search the web or use your own</span></span></button>`}<div class="row gap"><div><div class="muscle-tag"><i class="zdot" style="background:${muscleColor(info.muscle)}"></i>${esc(info.muscle)} · ${esc(info.equip)}</div><div class="muted small">${h.length} session${h.length === 1 ? '' : 's'}</div></div></div>
      <button class="row-btn card" style="padding:10px 14px;margin-bottom:10px" data-a="${A(() => pickMuscle(name, () => s.update()))}">${icon('target', 18)}<span class="grow">Muscle group</span><b>${esc(info.muscle)}</b>${icon('chevR', 16)}</button>
      ${guide}<div class="mt">${tabs}</div>${body}</div>`;
  }, { full: true });
  if (!extLoaded()) loadExtLibrary().then(r => r && s.update());
}

/** The drop or partials to aim for next time, in the "Next session" box. */
function finNext(name, sg, aims) {
  const f = finisher(name, atLastSet(sg, aims));
  if (!f) return '';
  return `<div class="small" style="margin-top:8px">${icon('bolt', 13)} <b>${f.kind === 'drop' ? `Last set, then drop to ${fmtLoad(f.w)} ${wUnit(U())}${f.r ? ` × ${f.r}` : ''}` : f.kind === 'partials' ? `Last set, then ${f.p} partials` : 'Go easier on the extras'}</b> <span class="muted">${esc(f.msg)}</span></div>`;
}
/** Change which muscle group an exercise counts toward (library exercises get an override saved in settings). */
function pickMuscle(name, onDone) {
  const cur = exInfo(name).muscle;
  sheet(s => `${sheetHead('Muscle group', s)}<div class="pad"><p class="muted small" style="margin-top:0">${esc(name)} counts toward this group in stats, recovery and records.</p>
    ${MUSCLES.map(m => `<button class="row-btn" data-a="${A(() => {
      const c = list('exercises').find(e => e.name.toLowerCase() === name.toLowerCase());
      if (c) put('exercises', c.id, { ...c, muscle: m, mChecked: 1 });
      else setSingle('settings', { ...S().settings, muscleFix: { ...(S().settings.muscleFix || {}), [name.trim().toLowerCase()]: m } });
      s.close(); toast(`${name} → ${m}`); onDone?.();
    })}"><span class="dot" style="background:${muscleColor(m)}"></span><span class="grow">${m}</span>${m === cur ? icon('check', 18) : ''}</button>`).join('')}</div>`);
}
function openCustomExercise(onDone) {
  const st = { name: '', muscle: 'Chest', equip: 'Barbell', type: 'wr', pickedM: false, pickedE: false };
  const EQ_RE = [[/dumbbell|\bdb\b/i, 'Dumbbell'], [/barbell|\bbb\b|ez[- ]?bar/i, 'Barbell'], [/cable|rope/i, 'Cable'], [/machine|smith|hammer strength|pec deck|leverage/i, 'Machine'], [/kettlebell|\bkb\b/i, 'Kettlebell'], [/band/i, 'Band'], [/push[- ]?up|pull[- ]?up|chin[- ]?up|dip|plank|bodyweight/i, 'Bodyweight']];
  const guess = el => {
    const sh = el.closest('.sheet');
    if (!st.pickedM) { const g = guessMuscle(st.name); if (g !== 'Other' && MUSCLES.includes(g)) { st.muscle = g; const sel = sh.querySelector('.cx-m'); if (sel) sel.value = g; } }
    if (!st.pickedE) { const g = EQ_RE.find(([re]) => re.test(st.name))?.[1]; if (g && EQUIPMENT.includes(g)) { st.equip = g; const sel = sh.querySelector('.cx-e'); if (sel) sel.value = g; } }
  };
  sheet(s => `${sheetHead('New exercise', s)}<div class="pad">
    <label class="field"><span>Name</span><input class="input" value="${esc(st.name)}" data-in="${A(el => { st.name = el.value; guess(el); })}" placeholder="e.g. Incline Hammer Press"></label>
    <label class="field"><span>Muscle group <span class="muted small">(picked from the name, change it if it's wrong)</span></span><select class="select cx-m" data-ch="${A(el => { st.muscle = el.value; st.pickedM = true; })}">${MUSCLES.map(m => `<option ${m === st.muscle ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="field"><span>Equipment</span><select class="select cx-e" data-ch="${A(el => { st.equip = el.value; st.pickedE = true; })}">${EQUIPMENT.map(m => `<option ${m === st.equip ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label class="field"><span>Tracks</span><select class="select" data-ch="${A(el => { st.type = el.value; })}">${[['wr', 'Weight & reps'], ['bw', 'Bodyweight reps'], ['dur', 'Duration'], ['car', 'Distance & time']].map(([v, l]) => `<option value="${v}" ${v === st.type ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button class="btn block mt" data-a="${A(() => { if (!st.name.trim()) return toast('Enter a name'); add('exercises', { name: st.name.trim(), muscle: st.muscle, equip: st.equip, type: st.type, mChecked: 1, id: uid() }); s.close(); toast('Exercise created'); onDone?.(st.name.trim()); })}">Create</button></div>`);
}

// ---------------- stats ----------------
function statsHTML() {
  const u = U(), wu = wUnit(u);
  const all = index().lifts;
  if (!all.length) return `<div class="empty">Stats appear after your first workout.<br><button class="link mt" data-a="${A(() => openImport())}">Import your history</button></div>`;
  const rg = liftUI.range;
  const since = rg === '1m' ? addDays(today(), -30) : rg === '3m' ? addDays(today(), -91) : rg === '1y' ? addDays(today(), -365) : all[0].date;
  const lifts = all.filter(l => l.date >= since);
  const vol = lifts.reduce((a, l) => a + liftVolume(l), 0), sets = lifts.reduce((a, l) => a + liftSets(l), 0);
  const mins = lifts.map(liftMinutes).filter(Boolean);
  const weeks = rg === '1m' ? 5 : rg === '3m' ? 13 : rg === '1y' ? 52 : Math.min(104, Math.max(4, Math.ceil((Date.now() - Date.parse(all[0].date)) / 6048e5) + 1));
  const wk = weekly(weeks);
  const mus = Object.entries(setsByMuscle(since)).filter(([m]) => m !== 'Cardio').sort((a, b) => b[1] - a[1]);
  const totalSets = mus.reduce((a, [, v]) => a + v, 0);
  const thisWeek = setsByMuscle(weekStart(today()));
  // top lifts by frequency in range, with e1RM progress
  const freq = new Map();
  for (const l of lifts) for (const e of l.ex || []) if (exInfo(e.n).type === 'wr') freq.set(e.n, (freq.get(e.n) || 0) + 1);
  const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n]) => {
    const h = history(n).filter(x => x.date >= since && x.best > 0);
    const f = h[0]?.best, l = h[h.length - 1]?.best;
    return { n, h, chg: f ? (l - f) / f * 100 : 0, now: l };
  });
  return `${seg([{ v: '1m', label: '1M' }, { v: '3m', label: '3M' }, { v: '1y', label: '1Y' }, { v: 'all', label: 'All' }], rg, v => { liftUI.range = v; rerender(); }, 'mini')}
  <div class="stat-grid">
    <div class="stat"><div class="stat-l">Workouts</div><div class="stat-v">${lifts.length}</div></div>
    <div class="stat"><div class="stat-l">Volume</div><div class="stat-v">${fmtVol(vol)}<small> ${wu}</small></div></div>
    <div class="stat"><div class="stat-l">Working sets</div><div class="stat-v">${num(sets)}</div></div>
    <div class="stat"><div class="stat-l">Avg duration</div><div class="stat-v">${mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : '–'}<small> min</small></div></div>
  </div>

  <div class="card"><div class="card-head"><h3>Consistency</h3><span class="muted small">${streakWeeks()} week streak</span></div>${heatmap(liftDays(), { start: since, color: 'var(--ok)', legend: ['Fewer sets', 'More'], detail: (d, v) => { const ls = all.filter(l => l.date === d); return ls.length ? `${prettyDate(d, { full: true })} · ${ls.map(l => l.title || 'Workout').join(', ')} · ${v} sets · ${fmtVol(ls.reduce((a, l) => a + liftVolume(l), 0))} ${wu}` : `${prettyDate(d, { full: true })} · rest day`; } })}</div>

  <div class="card"><div class="card-head"><h3>Weekly volume</h3><span class="muted small">${wu}</span></div>
    ${barChart(wk.map(w => ({ x: w.x, y: w.vol, label: 'Week of ' + shortDate(w.x) })), { height: 150, color: 'var(--blue)', yFmt: v => fmtVol(v), tipFmt: v => `${fmtVol(v)} ${wu}`, labels: 'auto' })}</div>

  <div class="card"><div class="card-head"><h3>Workouts per week</h3></div>
    ${barChart(wk.map(w => ({ x: w.x, y: w.n, label: 'Week of ' + shortDate(w.x) })), { height: 110, color: 'var(--ok)', tipFmt: v => `${v} workout${v === 1 ? '' : 's'}`, labels: 'auto' })}</div>

  ${mus.length ? `<div class="card"><div class="card-head"><h3>Muscle split</h3><span class="muted small">sets</span></div>
    <div class="donut-row">${donut(mus.slice(0, 6).map(([m, v]) => ({ v, color: muscleColor(m), label: m })).concat(mus.length > 6 ? [{ v: mus.slice(6).reduce((a, [, v]) => a + v, 0), color: 'var(--track)', label: 'Other' }] : []), { size: 128, center: num(totalSets), sub: 'sets' })}
    <div class="donut-legend">${mus.slice(0, 6).map(([m, v]) => `<div><i style="background:${muscleColor(m)}"></i>${m}<b>${Math.round(v / totalSets * 100)}%</b></div>`).join('')}</div></div></div>` : ''}

  <div class="card"><div class="card-head"><h3>Hard sets this week</h3><button class="link small" data-a="${A(openSetInfo)}">How they count</button></div><p class="muted small" style="margin:-2px 0 6px"><span class="up-text">●</span> 10–20 sets is a good range</p>
    ${MUSCLES.filter(m => m !== 'Cardio' && m !== 'Full body').map(m => { const v = thisWeek[m] || 0; return `<div class="hbar-row"><span class="hl"><i class="zdot" style="background:${muscleColor(m)}"></i>${m}</span><span class="hb"><div style="width:${Math.min(100, v / 20 * 100)}%;--bc:${v >= 10 && v <= 20 ? 'var(--ok)' : v > 20 ? 'var(--warn)' : 'var(--blue)'}"></div><span class="goal" style="left:50%"></span></span><span class="hv">${fmtSets(v)}</span></div>`; }).join('')}</div>

  ${top.length ? `<div class="section-title">Strength progress</div>${top.map(t => `<button class="card press" data-a="${A(() => openExercise(t.n))}"><div class="row gap"><div class="grow"><div class="fname">${esc(t.n)}</div><div class="muted small">e1RM ${fmtLoad(t.now)} ${wu}</div></div>
      <div style="width:90px">${sparkline(t.h.map(x => x.best), t.chg >= 0 ? 'var(--ok)' : 'var(--danger)', { w: 90, h: 30 })}</div><span class="pill ${t.chg > 0.5 ? 'up' : t.chg < -0.5 ? 'down' : ''}" style="min-width:58px;justify-content:center">${t.chg >= 0 ? '+' : ''}${num(t.chg, 1)}%</span></div></button>`).join('')}` : ''}`;
}

// ======================= routines =======================
function openTemplates() {
  sheet(s => `${sheetHead('Templates', s)}<div class="pad"><p class="muted small">Starter routines with rep ranges built in. The app suggests when to add weight as you progress.</p>
    ${TEMPLATES.map(t => `<div class="card routine"><h3 style="margin:0">${esc(t.name)}</h3><div class="routine-ex">${t.ex.map(e => `${e.sets}×${e.lo === e.hi ? e.lo : e.lo + '–' + e.hi} ${esc(e.n.replace(/ \(.*\)/, ''))}`).join(' · ')}</div>
      <button class="btn ghost block mt" data-a="${A(() => { add('routines', { id: uid(), name: t.name, ex: t.ex.map(e => ({ ...e })) }); toast(`Added ${t.name}`); })}">${icon('plus', 16)} Add to my routines</button></div>`).join('')}
    <button class="btn block" data-a="${A(() => { TEMPLATES.slice(0, 3).forEach((t, i) => add('routines', { id: uid(), name: t.name, order: i, ex: t.ex.map(e => ({ ...e })) })); toast('Added Push / Pull / Legs'); s.close(); })}">Add Push / Pull / Legs</button></div>`, { full: true });
}
function routineMenu(r) {
  sheet(s => `${sheetHead(r.name, s)}<div class="pad menu">
    <button class="row-btn" data-a="${A(() => { s.close(); openRoutine(r); })}">${icon('edit', 18)} Edit routine</button>
    <button class="row-btn" data-a="${A(() => { add('routines', { ...r, id: uid(), name: r.name + ' copy' }); s.close(); })}">${icon('copy', 18)} Duplicate</button>
    <button class="row-btn danger-text" data-a="${A(async () => { if (await confirmBox(`Delete “${r.name}”?`, { ok: 'Delete', danger: true })) { del('routines', r.id); s.close(); toast('Routine deleted', () => put('routines', r.id, r)); } })}">${icon('trash', 18)} Delete</button></div>`);
}
export function openRoutine(existing) {
  const st = existing ? JSON.parse(JSON.stringify(existing)) : { id: uid(), name: '', ex: [] };
  sheet(s => `${sheetHead(existing ? 'Edit routine' : 'New routine', s, `<button class="link" data-a="${A(() => { if (!st.name.trim()) return toast('Name your routine'); if (!st.ex.length) return toast('Add an exercise'); put('routines', st.id, { ...st, name: st.name.trim() }); s.close(); toast('Routine saved'); })}">Save</button>`)}
    <div class="pad"><input class="input" placeholder="Routine name (e.g. Push day)" value="${esc(st.name)}" data-in="${A(el => { st.name = el.value; })}">
    <div class="field mt"><span>Usual days <span class="muted">(optional, so Today suggests it)</span></span>${dayChipsHTML(st.days || [], d => { const x = new Set(st.days || []); x.has(d) ? x.delete(d) : x.add(d); st.days = [...x].sort(); s.update(); })}</div>
    ${st.ex.map((e, i) => `<div class="card mt"><div class="row gap">${exAva(e.n)}<b class="grow">${esc(e.n)}</b>
        <button class="icon-btn" ${i === 0 ? 'disabled' : ''} data-a="${A(() => { [st.ex[i - 1], st.ex[i]] = [st.ex[i], st.ex[i - 1]]; s.update(); })}">${icon('chevD', 18).replace('<svg', '<svg style="transform:rotate(180deg)"')}</button>
        <button class="icon-btn" aria-label="Replace exercise" data-a="${A(() => openPicker(([n]) => { e.n = n; s.update(); }, { multi: false }))}">${icon('swap', 18)}</button>
        <button class="icon-btn" aria-label="Remove exercise" data-a="${A(() => { st.ex.splice(i, 1); s.update(); })}">${icon('x', 18)}</button></div>
      <div class="grid3 mt"><label class="field" style="margin:0"><span>Sets</span><input class="input" type="number" inputmode="numeric" value="${e.sets}" data-in="${A(el => { e.sets = Math.max(1, +el.value || 1); })}"></label>
        <label class="field" style="margin:0"><span>Reps</span><div class="row" style="gap:4px"><input class="input" style="padding:12px 6px;text-align:center" type="number" inputmode="numeric" value="${e.lo}" data-in="${A(el => { e.lo = +el.value || 1; })}"><span class="muted">–</span><input class="input" style="padding:12px 6px;text-align:center" type="number" inputmode="numeric" value="${e.hi}" data-in="${A(el => { e.hi = +el.value || e.lo; })}"></div></label>
        <label class="field" style="margin:0"><span>Rest (s)</span><input class="input" type="number" inputmode="numeric" value="${e.rest}" data-in="${A(el => { e.rest = +el.value || 0; })}"></label></div></div>`).join('')}
    <button class="btn ghost block mt" data-a="${A(() => openPicker(names => { names.forEach(n => st.ex.push({ n, sets: 3, lo: 8, hi: 12, rest: exInfo(n).type === 'wr' ? 120 : 60 })); s.update(); }))}">${icon('plus', 16)} Add exercises</button></div>`, { full: true });
}

// ======================= exercise picker =======================
export function openPicker(onPick, { multi = true } = {}) {
  const st = { q: '', m: 'All', eq: 'All', sel: [], more: false };
  const recent = () => { const seen = new Set(), out = []; for (const l of [...index().lifts].reverse()) for (const e of l.ex || []) { const k = e.n.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(e.n); } if (out.length >= 12) return out; } return out; };
  const allNames = () => { const map = exerciseMap(); const extra = [...index().byEx.values()].map(h => h.name).filter(n => !map.has(n.toLowerCase())); return { map, names: [...[...map.values()].map(e => e.name), ...extra] }; };
  const $ = sel => s.body.querySelector(sel);
  // Only the results list and the Add button re-render; the search box stays put so the iPhone keyboard never closes.
  const renderList = () => { const el = $('.pk-list'); if (el) mount(el, listHTML); const q = $('#pk-q'); if (q) q.placeholder = `Search ${num(allNames().names.length)} exercises`; };
  const renderFoot = () => { const el = $('.pk-foot'); if (el) mount(el, () => multi && st.sel.length ? `<div class="sticky-actions"><button class="btn block" data-a="${A(() => { s.close(); onPick(st.sel); })}">Add ${st.sel.length} exercise${st.sel.length === 1 ? '' : 's'}</button></div>` : ''); };
  const pick = (n, btn) => {
    if (!multi) { s.close(); onPick([n]); return; }
    const on = !st.sel.includes(n);
    st.sel = on ? [...st.sel, n] : st.sel.filter(x => x !== n);
    s.body.querySelectorAll('.ex-row').forEach(r => {
      if (r.dataset.n !== n) return;
      r.classList.toggle('sel', on);
      const ava = r.querySelector('.ex-ava');
      ava?.querySelector('.ex-check')?.remove();
      if (on && ava) ava.insertAdjacentHTML('afterbegin', `<i class="ex-check">${icon('check', 18)}</i>`);
    });
    renderFoot();
  };
  const row = n => { const i = exInfo(n), on = st.sel.includes(n); return `<div class="ex-row ${on ? 'sel' : ''}" data-n="${esc(n)}"><button class="ex-thumb" aria-label="Photo and how-to for ${esc(n)}" data-a="${A(() => openExercise(n))}">${exAva(n, on ? `<i class="ex-check">${icon('check', 18)}</i>` : '')}</button>
      <button class="grow ex-pick" data-a="${A(t => pick(n, t))}"><div class="fname">${esc(n)}</div><div class="fsub">${esc(i.muscle)} · ${esc(i.equip)}${i.level ? ` · ${esc(i.level)}` : ''}</div></button></div>`; };
  function listHTML() {
    const { map, names } = allNames();
    const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
    const f = n => { const lo = n.toLowerCase(), i = exInfo(n); return words.every(w => lo.includes(w)) && (st.m === 'All' || i.muscle === st.m) && (st.eq === 'All' || i.equip === st.eq); };
    const rec = recent().filter(f);
    // built-in and your own exercises first, then the big library
    const rank = n => { const e = map.get(n.toLowerCase()); return e?.ext ? 1 : 0; };
    const restAll = names.filter(n => f(n) && !rec.includes(n)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const LIMIT = 150, rest = st.more ? restAll : restAll.slice(0, LIMIT);
    return `${extLoaded() ? '' : `<div class="muted small" style="margin:4px 2px 8px">${navigator.onLine ? '<span class="spinner"></span> Loading 880 more exercises with photos…' : 'Go online once to load 880 more exercises with photos.'}</div>`}
      ${rec.length ? `<div class="section-label">Recent</div>${rec.map(row).join('')}` : ''}
      <div class="section-label">${st.m === 'All' ? 'All exercises' : st.m} <span class="muted small" style="font-weight:600">${num(restAll.length)}</span></div>${rest.map(row).join('') || '<div class="empty">No matches. Tap New to create it.</div>'}
      ${restAll.length > rest.length ? `<button class="btn ghost block mt" data-a="${A(() => { st.more = true; renderList(); })}">Show all ${num(restAll.length)}</button>` : ''}`;
  }
  const chips = (key, opts, cls, lbl) => opts.map(m => `<button class="chip ${cls} ${m === st[key] ? 'on' : ''}" data-v="${esc(m)}" data-a="${A(t => { st[key] = m; st.more = false; t.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === t)); renderList(); s.body.scrollTop = 0; })}">${lbl(m)}</button>`).join('');
  const s = sheet(s => `${sheetHead('Add exercises', s, `<button class="link" data-a="${A(() => openCustomExercise(n => { if (!multi) { s.close(); onPick([n]); return; } st.sel.push(n); renderList(); renderFoot(); }))}">New</button>`)}
      <div class="pad" style="padding-top:4px"><div class="searchbar">${icon('search', 18)}<input class="search-in" id="pk-q" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Search ${num(allNames().names.length)} exercises" value="${esc(st.q)}" data-in="${A(debounce(el => { if (st.q === el.value) return; st.q = el.value; st.more = false; renderList(); }, 120))}" data-enter="${A(el => el.blur())}"></div>
      <div class="chip-row scroll">${chips('m', ['All', ...MUSCLES], '', m => m)}</div>
      <div class="chip-row scroll" style="margin-top:-4px">${chips('eq', ['All', ...EQUIPMENT], 'mini', m => m === 'All' ? 'Any equipment' : m)}</div>
      <p class="muted small" style="margin:0 2px 6px">Tap a picture to see the movement and how-to steps.</p>
      <div class="pk-list"></div><div class="pk-foot"></div></div>`, { full: true });
  s.afterRender = () => { renderList(); renderFoot(); };
  s.onClose = () => { for (const sel of ['.pk-list', '.pk-foot']) { const el = s.body.querySelector(sel); if (el) mount(el, () => ''); } };
  if (!extLoaded()) loadExtLibrary().then(r => r && !s.closed && renderList());
}

// ======================= live workout =======================
const blankSet = (t = 'n') => ({ w: null, r: null, t, done: false });
export function startWorkout({ routine, from, program } = {}) {
  if (live()) { toast('Finish or discard your current workout first'); openLive(); return; }
  const planned = program ? program.ex.map(e => ({ n: e.n, lo: e.lo || undefined, hi: e.hi || undefined, rest: e.rest, note: e.note || '', fixed: e.fixed || undefined, sets: e.sets.map(x => ({ ...blankSet(), tw: x.tw || undefined, tr: x.tr || undefined, amrap: x.amrap || undefined })) }))
    : routine ? routine.ex.map(e => ({ n: e.n, lo: e.lo, hi: e.hi, rest: e.rest, sup: e.sup || undefined, sets: Array.from({ length: e.sets }, () => blankSet()) }))
    : from ? from.ex.map(e => ({ n: e.n, rest: 120, sup: e.sup || undefined, sets: e.sets.map(s => ({ ...blankSet(s.t || 'n'), tp: s.p || undefined })) })) : [];
  const h = new Date().getHours();
  const begin = (ex, skipped = []) => { setSingle('liveLift', { active: true, id: uid(), title: program?.title || routine?.name || from?.title || (h < 11 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout'), start: Date.now(), routineId: routine?.id || null, prog: program ? { key: program.key, done: program.done } : null, ex, skipped: skipped.length ? skipped : undefined }); openLive(); };
  const ex = applyFocus(easePlanned(planned));
  if (!askInjurySwaps(ex, begin)) begin(ex); // something in it hurts: choose swaps first
}

let liveSheet = null, tick = null, restTick = null;
const REST_KEY = 'pf:rest';
const rest = { end: 0, total: 0, from: -1 }; // from: the exercise you just did
const setPlan = new WeakMap(); // set → its number, weight and reps as shown in its row, for the notification
const upNext = () => { const nx = nextSet(live()?.ex || [], rest.from); return nx ? shownSet(nx.e.n, setPlan.get(nx.st)) : 'Time for your next set.'; };
whenAway(() => (rest.end && live() ? [{ at: rest.end, title: 'Rest is over 💪', body: upNext(), url: '/#lift', now: 'Rest' }] : []));
/** Call after every change to `rest`: starts or stops the countdown (it also runs while the workout is minimized),
 *  keeps the screen on, and keeps the track that plays with the phone locked in step. */
function restSync() {
  const left = (rest.end - Date.now()) / 1000;
  if (left > 0) startTrack('rest', restCues(left, rest.total), left + 1.3, { title: 'Rest', text: upNext() }); else endTrack('rest');
  holdScreen('rest', rest.end > 0 && S().settings.restAwake !== false);
  try { if (rest.end) localStorage.setItem(REST_KEY, JSON.stringify({ end: rest.end, total: rest.total, from: rest.from, id: live()?.id })); else localStorage.removeItem(REST_KEY); } catch { }
  clearInterval(restTick); restTick = null;
  if (rest.end) restTick = setInterval(tickRest, 250);
  paintRest();
}
const restLeft = () => (rest.end ? Math.max(0, Math.ceil((rest.end - Date.now()) / 1000)) : 0);
const clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
function paintRest() {
  const left = restLeft(), bar = liveSheet && !liveSheet.closed && liveSheet.body.querySelector('.rest-bar');
  if (bar && rest.end) { bar.querySelector('.rt').textContent = clock(left); bar.querySelector('.rp > div').style.width = `${rest.total ? left / rest.total * 100 : 0}%`; }
  document.querySelectorAll('.live-rest').forEach(el => { el.hidden = !rest.end; el.textContent = `Rest ${clock(left)}`; });
}
function tickRest() {
  const ms = rest.end - Date.now(), left = restLeft();
  if (!live()) { rest.end = 0; restSync(); return; }
  paintRest();
  if (left > 12) rest.warned = false;
  if (left <= 10 && left > 6 && rest.total >= 25 && !rest.warned) { rest.warned = true; cue('rest', 'soon'); }
  if (left > 0 && left <= 3 && rest.lastTick !== left) { rest.lastTick = left; cue('rest', 'tick'); buzz('light'); }
  if (ms > 0) return;
  rest.end = 0; rest.lastTick = 0; restSync();
  if (ms > -4000) cue('rest', 'rest'); // not when you come back to the app long after it ended
  buzz('success');
  if (liveSheet && !liveSheet.closed) liveSheet.update();
}
/** The app was reloaded in the middle of a rest: carry on counting. */
setTimeout(() => {
  try { const r = JSON.parse(localStorage.getItem(REST_KEY)); if (r && r.end > Date.now() && r.id === live()?.id) { Object.assign(rest, { end: r.end, total: r.total, from: r.from ?? -1 }); restSync(); if (liveSheet && !liveSheet.closed) liveSheet.update(); } else if (r) localStorage.removeItem(REST_KEY); } catch { }
}, 0);
export function openLive() {
  if (liveSheet && !liveSheet.closed) return;
  const s = liveSheet = sheet(s => liveHTML(s), { full: true, onClose: () => { liveSheet = null; rerender(); } });
  checkAway().then(changed => { if (changed && !s.closed) s.update(); });
  clearInterval(tick);
  tick = setInterval(() => {
    if (s.closed) { clearInterval(tick); return; }
    const L = live(); if (!L) return;
    s.body.querySelectorAll('.live-elapsed').forEach(el => { el.textContent = elapsed(L.start); });
  }, 500);
}
function elapsed(start) { const sec = Math.floor((Date.now() - start) / 1000); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), ss = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`; }

function liveHTML(s) {
  const L = live();
  if (!L) return `${sheetHead('Workout', s)}<div class="empty">No workout in progress.</div>`;
  const u = U(), wu = wUnit(u);
  const doneSets = L.ex.flatMap(e => e.sets.filter(x => x.done && isWork(x)));
  const vol = doneSets.reduce((a, x) => a + setLoad(x), 0);
  const left = restLeft();
  return `<div class="live-head"><button class="icon-btn" data-a="${A(() => s.close())}" aria-label="Minimize">${icon('chevD')}</button>
      <input class="input grow" style="background:none;font-weight:800;font-size:18px;padding:6px 4px;min-height:0" value="${esc(L.title)}" data-in="${A(el => { live().title = el.value; saveLiveSoon(); })}">
      <button class="btn sm ghost" data-a="${A(() => finishLive(s))}">Finish</button></div>
    <div class="live">
      ${soundCardHTML(() => { restSync(); s.update(); })}
      ${focusLiveHTML(L, { blank: blankSet, save: () => { saveLive(); s.update(); } })}
      ${L.ex.map((e, ei) => exBlock(L, e, ei, s, u)).join('')}
      ${!L.ex.length ? `<div class="empty">Add your first exercise to get started.</div>` : ''}
      <button class="btn block mt" data-a="${A(() => openPicker(names => { const L2 = live(); names.forEach(n => L2.ex.push({ n, rest: exInfo(n).type === 'wr' ? 120 : 60, sets: [blankSet(), blankSet(), blankSet()] })); saveLive(); s.update(); }))}">${icon('plus', 16)} Add exercise</button>
      <button class="btn ghost block mt danger-text" data-a="${A(async () => { if (await confirmBox('Discard this workout? Nothing will be saved.', { ok: 'Discard', danger: true })) { rest.end = 0; restSync(); setSingle('liveLift', null); s.close(); } })}">Discard workout</button>
    </div>
    <div class="live-dock">${rest.end ? `<div class="rest-bar"><button class="rs" aria-label="Sounds" data-a="${A(() => openSounds(() => { restSync(); s.update(); }))}">${icon(S().settings.sounds === false ? 'mute' : 'volume', 18)}</button><span class="rt">${clock(left)}</span><span class="rp"><div style="width:${rest.total ? left / rest.total * 100 : 0}%"></div></span>
      <button data-a="${A(() => { buzz('light'); rest.end -= 15000; rest.total = Math.max(1, rest.total - 15); restSync(); s.update(); })}">−15</button><button data-a="${A(() => { buzz('light'); rest.end += 15000; rest.total += 15; restSync(); s.update(); })}">+15</button><button data-a="${A(() => { rest.end = 0; restSync(); s.update(); })}">Skip</button></div>`
      : `<div class="dock-bar"><span class="dock-t">${icon('clock', 16)} <span class="live-elapsed">${elapsed(L.start)}</span></span><span class="muted small">${doneSets.length} set${doneSets.length === 1 ? '' : 's'} · ${fmtVol(vol)} ${wu}</span><button class="btn sm go" data-a="${A(() => finishLive(s))}">Finish</button></div>`}</div>`;
}

function exBlock(L, e, ei, s, u) {
  const info = exInfo(e.n);
  const t = info.type;
  const rpeOn = (gymSettings(u).rpe || e.rpe) && (t === 'wr' || t === 'bw');
  const grp = e.sup ? L.ex.filter(x => x.sup === e.sup) : [];
  const supFirst = grp[0] === e, supLast = grp[grp.length - 1] === e;
  const barbell = info.equip === 'Barbell' || info.equip === 'Smith';
  const nextW = (e.sets.find(x => !x.done && x.t !== 'w') || {});
  let sg = e.fixed && !e.lo ? null : suggest(e.n, e.lo ? { lo: e.lo, hi: e.hi } : null, L.start, e.sets, { asIs: e.keep });
  // sore area: today's pain score decides the next set
  const sore = watching(e, L.start), pain = sore && painNow(e);
  const doneW = e.sets.filter(x => x.done && x.t !== 'w'), lastDone = doneW[doneW.length - 1];
  if (pain && pain.tone !== 'ok') {
    const step = stepKg(info.equip, u), w = pain.tone === 'ease' && lastDone?.w > step && !/assist/i.test(e.n) ? Math.min(lastDone.w - step, roundLoad(lastDone.w * 0.85, u)) : null;
    sg = pain.tone === 'stop' ? { kind: 'stop', msg: `Pain is ${pain.p} out of 10. Stop this one for today.` } : { kind: 'light', w, r: lastDone?.r || null, msg: `Pain is ${pain.p} out of 10, so make the next set easier.` };
  }
  const aims = targetsFor(e.n, sg, e.sets, L.start); // what to aim for on each set
  const held = sg && ['light', 'near', 'ease'].includes(sg.kind), plan = st => (st.tw && held && sg.w ? Math.min(st.tw, sg.w) : st.tw);
  const rec = history(e.n).filter(h => h.start < L.start);
  const bestBefore = rec.length ? Math.max(...rec.map(h => h.best)) : 0;
  let n = 0, lastW = null;
  const prevs = matchPrev(e.sets, (lastFull(e.n, L.start) || lastSession(e.n, L.start))?.sets);
  const step = stepKg(info.equip, u), reps = t === 'wr' || t === 'bw';
  const mates = L.ex.filter(x => { if (exInfo(x.n).muscle !== info.muscle) return false; const f = suits(exInfo(x.n)); return f.drop || f.partials; });
  const fin = reps && !e.fixed && !held ? finisher(e.n, atLastSet(sg, aims), { beforeStart: L.start, lastOfMuscle: mates[mates.length - 1] === e }) : null;
  // partials: start at what you did on that set last time, or 4
  const count = (st, n) => { countPartials(st, n || prevs[e.sets.indexOf(st)]?.p || 4); saveLive(); s.update(); };
  const at = reps && countingIn(e);
  const rows = e.sets.map((st, si) => {
    const label = setLetter(st.t) || ++n;
    const isW = st.t !== 'w', pw = prevs[si], use = aims[si];
    const firstDrop = st.t === 'd' && e.sets[si - 1]?.t !== 'd';
    const kg = st.t === 'd' ? dropWeight(lastW, step) : st.tw && !sg?.adj ? plan(st) : use?.w || pw?.w || null;
    const phW = fmtLoad(kg);
    const phR = st.t === 'd' ? (firstDrop && fin?.kind === 'drop' && fin.r) || pw?.r || '' : st.tr && !sg?.adj ? `${st.tr}${st.amrap ? '+' : ''}` : use?.r ? use.r : pw?.r || (e.lo ? e.hi : '');
    if (isW) lastW = st.w ?? kg ?? lastW;
    const pr = st.done && isFull(st) && bestBefore > 0 && e1rm(st.w, st.r) > bestBefore + 0.01;
    const W = t === 'car' ? 'dist' : 'w', R = t === 'dur' || t === 'car' ? 'sec' : 'r';
    const wVal = t === 'car' ? (st.dist ? (u === 'metric' ? +(st.dist / 1000).toFixed(2) : +(st.dist / 1609.34).toFixed(2)) : '') : fmtLoad(st.w);
    const rVal = t === 'car' ? (st.sec ? Math.round(st.sec / 60) : '') : t === 'dur' ? (st.sec || '') : (st.r ?? '');
    const repsIn = `<input class="set-in" inputmode="numeric" enterkeyhint="done" placeholder="${t === 'dur' ? (pw?.sec || e.lo || '') : t === 'car' ? '' : phR}" value="${rVal}" data-in="${A(el => { const v = parseFloat(el.value); touchSet(st); if (t === 'car') st.sec = v > 0 ? v * 60 : null; else if (t === 'dur') st.sec = v > 0 ? v : null; else st.r = v >= 0 ? Math.round(v) : null; saveLiveSoon(); })}">`;
    setPlan.set(st, { label: String(label), w: t === 'car' ? '' : wVal || phW, r: rVal || (t === 'dur' ? pw?.sec || e.lo || '' : phR), type: t, unit: u });
    return `<tr class="st-${st.t || 'n'}${st.done ? ' done' : ''}" data-swipe="${A(() => removeSet(e, si, s))}">
      <td class="set-no"><button class="set-type ${st.t || 'n'}" aria-label="Set type or delete" data-a="${A(() => setTypeMenu(e, si, s))}">${label}</button></td>
      <td class="set-prev">${!pw ? '–' : reps && pw.p > 0 ? `${pw.w > 0 ? `${fmtLoad(pw.w)} ×&nbsp;` : ''}${pw.r || 0} <b>+${pw.p}</b>` : setText(pw, t, u, true).replace('× ', '×&nbsp;')}</td>
      <td><input class="set-in" inputmode="decimal" enterkeyhint="next" placeholder="${t === 'car' ? '' : phW}" value="${wVal}" data-in="${A(el => { const v = parseFloat(el.value); touchSet(st); if (t === 'car') st.dist = v > 0 ? (u === 'metric' ? v * 1000 : v * 1609.34) : null; else st.w = v > 0 ? toKg(v, u) : null; saveLiveSoon(); })}"></td>
      <td>${reps && isW ? repsBox(st, repsIn, () => count(st)) : repsIn}</td>
      ${rpeOn ? `<td><select class="rpe-in" aria-label="RPE" data-ch="${A(el => { st.rpe = el.value ? +el.value : undefined; saveLiveSoon(); })}"><option value="">–</option>${RPE_OPTIONS.map(v => `<option value="${v}" ${st.rpe === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td>` : ''}
      <td>${t === 'dur' && !st.done ? `<button class="set-ok play" aria-label="Start timer" data-a="${A(() => { const secs = st.sec || parseInt(phR) || 30; openCountdown(secs, { title: e.n, onDone: got => { st.sec = got; toggleSet(e, st, { phW, phR, t, u, timed: true }, s); } }); })}">${icon('play', 16)}</button>` : `<button class="set-ok" aria-label="Complete set" data-a="${A(() => toggleSet(e, st, { phW, phR, t, u }, s))}">${pr ? '<span class="set-pr">PR</span>' : icon('check', 18)}</button>`}</td></tr>`;
  }).join('');
  const tog = `data-a="${A(el => el.classList.toggle('open'))}"`;
  const aim = targetText(aims, wUnit(u), fmtLoad);
  const hint = e.fixed && !held && sg?.kind !== 'stop' ? '' : sg && (held || sg.kind === 'stop') ? `<button class="lx-hint" ${tog} style="--oc:${OC[sg.kind]}">${icon(sg.kind === 'ease' ? 'trend' : 'bandage', 14)}<span>${sg.w && !sg.r ? `<b>Try ${fmtLoad(sg.w)} ${wUnit(u)}</b> · ` : sg.w || (sg.r && t === 'bw') ? `<b>Try ${aim}</b> · ` : ''}${esc(sg.msg)}</span></button>`
    : sg && sg.kind !== 'new' && t !== 'dur' && t !== 'car' ? `<button class="lx-hint" ${tog} style="--oc:${OC[sg.kind]}">${icon('trend', 14)}<span>${aim ? `<b>Try ${aim}</b> · ` : ''}${esc(sg.msg)}</span></button>`
    : sg?.kind === 'new' ? `<button class="lx-hint" ${tog} ${sg.w ? `style="--oc:${OC.new}"` : ''}>${icon(sg.w ? 'trend' : 'info', 14)}<span>${sg.w ? `<b>${sg.adj ? 'Next' : 'Start at'} ${fmtLoad(sg.w)} ${wUnit(u)} × ${sg.r}</b> · ` : ''}${esc(sg.msg)}</span></button>` : '';
  const heads = t === 'car' ? [u === 'metric' ? 'km' : 'mi', 'min'] : t === 'dur' ? [wUnit(u), 'sec'] : [t === 'bw' ? '+' + wUnit(u) : wUnit(u), 'reps'];
  return `<div class="lx${e.sup ? ' sup' : ''}${e.sup && !supFirst ? ' sup-cont' : ''}${e.sup && !supLast ? ' sup-mid' : ''}" ${e.sup ? `style="--sc:${SUP_COLORS[e.sup.charCodeAt(0) % SUP_COLORS.length]}"` : ''}>
    ${e.sup && supFirst ? `<div class="sup-tag">${icon('link', 12)} ${grp.length > 2 ? 'Circuit' : 'Superset'} · rest after the round</div>` : ''}
    <div class="lx-head">${exAva(e.n)}<button class="lx-name" data-a="${A(() => openExercise(e.n))}">${esc(e.n)}${e.lo ? ` <span class="muted small" style="font-weight:600">${e.lo === e.hi ? e.lo : e.lo + '–' + e.hi} reps</span>` : ''}</button>
      ${barbell ? `<button class="icon-btn" aria-label="Plate calculator" data-a="${A(() => openPlates(nextW.w || nextW.tw || aims[e.sets.indexOf(nextW)]?.w || sg?.w || null))}">${icon('layers', 18)}</button>` : ''}
      <button class="icon-btn" data-a="${A(() => exMenu(L, ei, s))}">${icon('dots')}</button></div>
    ${e.was && e.was !== e.n ? `<div class="muted small inj-was">Instead of ${esc(e.was)} today</div>` : ''}
    ${focusTag(e)}
    ${hint}
    ${e.note || e.noteOpen ? `<input class="lx-note" placeholder="Note for this exercise" value="${esc(e.note || '')}" data-in="${A(el => { e.note = el.value; saveLiveSoon(); })}">` : ''}
    <table class="sets${rpeOn ? ' rpe' : ''}"><thead><tr><th>Set</th><th>Previous</th><th>${heads[0]}</th><th>${heads[1]}</th>${rpeOn ? '<th>RPE</th>' : ''}<th>${icon('check', 13)}</th></tr></thead><tbody>${rows}</tbody></table>
    ${e.sets.some(x => x.t && x.t !== 'n') ? `<div class="set-legend">${[['w', 'Warm-up'], ['d', 'Drop'], ['f', 'Failure']].filter(([k]) => e.sets.some(x => x.t === k)).map(([k, l]) => `<span class="${k}"><i></i>${l}</span>`).join('')}</div>` : ''}
    ${fin && !e.stopped && !e.sets.some(x => x.t === 'd' || x.p || x.tp) ? finisherHTML(e, fin, { add: () => {
      const x = e.sets.filter(y => isFull(y) && y.t !== 'd').pop();
      if (!x) return;
      if (fin.kind === 'drop') { addDrop(e, blankSet, true); sound('add'); if (x.done) { rest.end = 0; restSync(); } }
      else { count(x, fin.p); return; }
      saveLive(); s.update();
    } }) : ''}
    ${at ? countHTML(e, at, () => { saveLive(); s.update(); }) : `<div class="set-acts"><button class="add-set" data-a="${A(() => { stopCounting(); sound('add'); const last = [...e.sets].reverse().find(x => x.t !== 'd'); e.sets.push({ ...blankSet(), w: last?.w ?? null, r: last?.r ?? null, sec: last?.sec ?? null }); saveLive(); s.update(); })}">${icon('plus', 14)} Add set</button>
      ${t === 'wr' || (t === 'bw' && e.sets.some(x => x.w > 0)) ? `<button class="add-set sm" data-a="${A(() => { addDrop(e, blankSet); sound('add'); rest.end = 0; restSync(); saveLive(); s.update(); })}">Drop</button>` : ''}
      ${reps ? `<button class="add-set sm" data-a="${A(() => { const x = partialsTarget(e); if (x) count(x); else toast('Add a set first'); })}">Partials</button>` : ''}</div>`}
    ${painHTML(e, sore, { save: () => { saveLive(); s.update(); }, swap: () => openLiveSwap(L, e, () => { saveLive(); s.update(); }) })}
  </div>`;
}

function toggleSet(e, st, { phW, phR, t, u, timed }, s) {
  touchSet(st); stopCounting();
  if (!st.done) {
    if (t === 'wr' || t === 'bw') {
      if (st.w == null && phW !== '' && t === 'wr') st.w = toKg(parseFloat(phW), u);
      if (st.r == null && phR !== '' && parseInt(phR) > 0) st.r = parseInt(phR);
      if (!(st.r > 0) && !partialsOf(st)) { toast('Enter reps first'); return; }
    }
    if (t === 'dur' && !(st.sec > 0)) { toast('Enter seconds first'); return; }
    if (st.tp && st.p == null) st.p = st.tp;
    delete st.tp; st.done = true;
    // a drop comes straight after its set: no rest in between
    const nx = e.sets[e.sets.indexOf(st) + 1], intoDrop = nx?.t === 'd' && !nx.done;
    const L0 = live(), grp = e.sup ? L0.ex.filter(x => x.sup === e.sup) : [];
    // supersets / circuits: rest only after the last exercise of the round
    const midRound = grp.length > 1 && grp[grp.length - 1] !== e;
    const secs = midRound || intoDrop ? 0 : (grp.length > 1 ? Math.max(...grp.map(x => x.rest ?? 120)) : e.rest ?? 120);
    if (intoDrop) { rest.end = 0; restSync(); toast('No rest: straight into the drop'); }
    else if (midRound) { rest.end = 0; restSync(); toast(`Next: ${grp[grp.indexOf(e) + 1].n}`); }
    rest.from = L0.ex.indexOf(e);
    if (secs > 0) { rest.end = Date.now() + secs * 1000; rest.total = secs; rest.lastTick = 0; rest.warned = false; restSync(); }
    const pr = livePR(e, st, t);
    if (!pr && !timed) sound('set'); // a record and the countdown have their own
    if (!pr) buzz('medium');
    if (pr) prCelebrate(pr);
    // so you know where to go without looking: a drop, another exercise, or nothing left
    const up = nextSet(L0.ex, rest.from), then = intoDrop ? 'drop' : !up ? 'last' : up.e !== e ? 'next' : '';
    if (then) sound(then, { after: pr ? 1700 : timed ? 1100 : 400 });
  } else { st.done = false; sound('undo'); buzz('light'); }
  saveLive(); s.update();
}

/** Did this just-completed set beat every earlier workout (and the earlier sets today)? */
function livePR(e, st, t) {
  if (!isFull(st)) return null;
  const L = live(); if (!L) return null;
  const prev = history(e.n).filter(h => h.start < L.start && h.liftId !== L.id && h.work.length);
  if (!prev.length) return null; // first time doing it: no record to beat yet
  const rec = prev.reduce((r, h) => ({ best: Math.max(r.best, h.best), top: Math.max(r.top, h.top), reps: Math.max(r.reps, h.maxReps), sec: Math.max(r.sec, h.maxSec) }), { best: 0, top: 0, reps: 0, sec: 0 });
  const earlier = e.sets.filter(x => x !== st && x.done && isFull(x));
  const mx = f => earlier.reduce((m, x) => Math.max(m, f(x) || 0), 0);
  const kinds = [];
  const v = st.w > 0 && st.r > 0 ? e1rm(st.w, st.r) : 0;
  if (v && rec.best > 0 && v > Math.max(rec.best, mx(x => e1rm(x.w, x.r))) + 0.01) kinds.push('Est. 1RM');
  if (st.w > 0 && rec.top > 0 && st.w > Math.max(rec.top, mx(x => x.w)) + 0.01) kinds.push('Heaviest weight');
  if (!(st.w > 0) && t === 'bw' && st.r > Math.max(rec.reps, mx(x => x.r))) kinds.push('Most reps');
  if (t === 'dur' && rec.sec > 0 && st.sec > Math.max(rec.sec, mx(x => x.sec))) kinds.push('Longest hold');
  if (!kinds.length) return null;
  const u = U(), wu = wUnit(u);
  const detail = t === 'dur' ? `${st.sec}s` : st.w > 0 ? `${fmtLoad(st.w)} ${wu} × ${st.r}${v ? ` · e1RM ${fmtLoad(v)} ${wu}` : ''}` : `${st.r} reps`;
  return { ex: e.n, kinds, detail };
}

const SET_TYPES = [['n', '1', 'Normal set', 'Counts toward volume and records'], ['w', 'W', 'Warm-up', 'Not counted in volume or records'], ['d', 'D', 'Drop set', 'Lighter, straight after the last one. Counts as half a set'], ['f', 'F', 'Failure', 'Taken to failure']];
function removeSet(e, si, s) {
  const [gone] = e.sets.splice(si, 1); stopCounting();
  sound('undo'); saveLive(); s.update();
  toast('Set removed', () => { e.sets.splice(si, 0, gone); saveLive(); s.update(); });
}
function setTypeMenu(e, si, parent) {
  const st = e.sets[si];
  sheet(s => `${sheetHead(`Set ${si + 1}`, s)}<div class="pad menu">
    ${SET_TYPES.map(([k, lbl, name, sub]) => `<button class="row-btn" data-a="${A(() => { st.t = k; if (k === 'w') { delete st.p; delete st.tp; } saveLive(); s.close(); parent.update(); })}"><span class="set-type ${k}">${lbl}</span><span class="grow"><b>${name}</b><br><span class="muted small">${sub}</span></span>${(st.t || 'n') === k ? icon('check', 18) : ''}</button>`).join('')}
    ${(st.t || 'n') !== 'w' && ['wr', 'bw'].includes(exInfo(e.n).type) ? `<button class="row-btn" data-a="${A(() => { countPartials(st, 4); saveLive(); s.close(); parent.update(); })}">${icon('bolt', 18)}<span class="grow">${partialsOf(st) ? `Change partials (${partialsOf(st)})` : 'Add partials'}</span></button>` : ''}
    <button class="row-btn" data-a="${A(() => { s.close(); openSetInfo(); })}">${icon('info', 18)} How sets are counted</button>
    <button class="row-btn danger-text" data-a="${A(() => { s.close(); removeSet(e, si, parent); })}">${icon('trash', 18)} Delete set</button>
    <p class="muted tiny center">Tip: swipe a set to the left to delete it.</p></div>`);
}
function exMenu(L, ei, parent) {
  const e = L.ex[ei];
  sheet(s => `${sheetHead(e.n, s)}<div class="pad menu">
    <div class="row-btn">${icon('timer', 18)}<span class="grow">Rest timer</span><select class="select sm" data-ch="${A(el => { e.rest = +el.value; saveLive(); })}">${[0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(v => `<option value="${v}" ${v === (e.rest ?? 120) ? 'selected' : ''}>${v ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : 'Off'}</option>`).join('')}</select></div>
    <button class="row-btn" data-a="${A(() => { const first = e.sets.find(x => x.t !== 'w'); const sg = suggest(e.n, e.lo ? { lo: e.lo, hi: e.hi } : null, L.start); const kg = first?.w || first?.tw || sg?.w || lastSession(e.n, L.start)?.top; if (!kg) { s.close(); toast('Enter your first working weight, then add warm-ups'); return; } const ws = warmups(kg, e.n); if (!ws.length) { s.close(); toast('Weight is too light for warm-ups'); return; } e.sets = e.sets.filter(x => x.t !== 'w' || x.done); e.sets.unshift(...ws.map(x => ({ ...blankSet('w'), w: x.w, r: x.r }))); saveLive(); s.close(); parent.update(); toast(`Added ${ws.length} warm-up sets`); })}">${icon('fire', 18)} Add warm-up sets</button>
    ${['Barbell', 'Smith'].includes(exInfo(e.n).equip) ? `<button class="row-btn" data-a="${A(() => { s.close(); const x = e.sets.find(z => !z.done && z.t !== 'w') || {}; openPlates(x.w || x.tw || null); })}">${icon('layers', 18)} Plate calculator</button>` : ''}
    ${ei < L.ex.length - 1 && !(e.sup && e.sup === L.ex[ei + 1].sup) ? `<button class="row-btn" data-a="${A(() => { const nx = L.ex[ei + 1]; const g = e.sup || nx.sup || nextSup(L); e.sup = g; nx.sup = g; saveLive(); s.close(); parent.update(); })}">${icon('link', 18)} Superset with next (${esc(L.ex[ei + 1].n.replace(/ \(.*\)/, ''))})</button>` : ''}
    ${e.sup ? `<button class="row-btn" data-a="${A(() => { const g = e.sup; delete e.sup; const rest = L.ex.filter(x => x.sup === g); if (rest.length < 2) rest.forEach(x => delete x.sup); saveLive(); s.close(); parent.update(); })}">${icon('x', 18)} Remove from superset</button>` : ''}
    ${!gymSettings().rpe && ['wr', 'bw'].includes(exInfo(e.n).type) ? `<div class="row-btn">${icon('chart', 18)}<span class="grow">Rate sets (RPE)</span><input type="checkbox" class="toggle" ${e.rpe ? 'checked' : ''} data-ch="${A(el => { e.rpe = el.checked || undefined; saveLive(); parent.update(); })}"></div>` : ''}
    ${e.note || e.noteOpen ? '' : `<button class="row-btn" data-a="${A(() => { e.noteOpen = true; s.close(); parent.update(); setTimeout(() => parent.body.querySelectorAll('.lx')[ei]?.querySelector('.lx-note')?.focus(), 80); })}">${icon('edit', 18)} Add note</button>`}
    <button class="row-btn" data-a="${A(() => { s.close(); openPicker(([n]) => { if (e.inj === 'light') { e.was = e.n; e.inj = 'swap'; } e.n = n; saveLive(); parent.update(); }, { multi: false }); })}">${icon('swap', 18)} Replace exercise</button>
    <button class="row-btn" data-a="${A(() => { s.close(); const again = () => { saveLive(); parent.update(); }; if (watching(e, L.start)?.hurts) openLiveSwap(L, e, again); else openInjury({ exercise: e.n, onDone: again }); })}">${icon('bandage', 18)} ${watching(e, L.start)?.hurts ? 'Swap for something that doesn’t hurt' : 'This hurts'}</button>
    ${ei > 0 ? `<button class="row-btn" data-a="${A(() => { [L.ex[ei - 1], L.ex[ei]] = [L.ex[ei], L.ex[ei - 1]]; saveLive(); s.close(); parent.update(); })}">${icon('chevD', 18).replace('<svg', '<svg style="transform:rotate(180deg)"')} Move up</button>` : ''}
    ${ei < L.ex.length - 1 ? `<button class="row-btn" data-a="${A(() => { [L.ex[ei + 1], L.ex[ei]] = [L.ex[ei], L.ex[ei + 1]]; saveLive(); s.close(); parent.update(); })}">${icon('chevD', 18)} Move down</button>` : ''}
    ${e.sets.length ? `<button class="row-btn" data-a="${A(() => { e.sets.pop(); saveLive(); s.close(); parent.update(); })}">${icon('minus', 18)} Remove last set</button>` : ''}
    <button class="row-btn danger-text" data-a="${A(() => { L.ex.splice(ei, 1); saveLive(); s.close(); parent.update(); })}">${icon('trash', 18)} Remove exercise</button></div>`);
}

const SUP_COLORS = ['var(--blue)', 'var(--purple)', 'var(--teal)', 'var(--warn)', 'var(--p)'];
const nextSup = L => { const used = new Set(L.ex.map(x => x.sup).filter(Boolean)); return 'ABCDEFGHIJ'.split('').find(c => !used.has(c)) || 'Z'; };
/** Unchecked sets: count the ones with numbers in them, or leave them out of the log. The routine keeps them either way. */
function finishAsk(nFilled, nEmpty, hasRoutine) {
  return new Promise(resolve => {
    let res = null;
    const pick = (v, sh) => { res = v; sh.close(); };
    sheet(sh => `<div class="pad"><h3 style="margin:4px 0 8px">Finish workout?</h3>
      ${nFilled ? `<p style="margin:0 0 6px;font-weight:600">${nFilled} set${nFilled === 1 ? ' has' : 's have'} numbers but ${nFilled === 1 ? 'isn’t' : 'aren’t'} checked off.</p>` : ''}
      ${nEmpty ? `<p class="muted small" style="margin:0 0 6px">${nEmpty} empty set${nEmpty === 1 ? '' : 's'} won’t be logged.</p>` : ''}
      ${hasRoutine ? `<p class="muted small" style="margin:0 0 12px">Your routine keeps every exercise and set. Only Remove or Replace changes it.</p>` : ''}
      ${nFilled ? `<button class="btn block" data-a="${A(() => pick('count', sh))}">Count them as done</button>
        <button class="btn ghost block mt" data-a="${A(() => pick('skip', sh))}">Leave them out</button>`
        : `<button class="btn block" data-a="${A(() => pick('skip', sh))}">Finish</button>`}
      <button class="btn ghost block mt" data-a="${A(() => pick(null, sh))}">Keep going</button></div>`,
      { onClose: () => setTimeout(() => resolve(res), 0) });
  });
}
async function finishLive(s) {
  const L = live();
  const filled = x => !x.done && (x.r > 0 || x.sec > 0);
  const nFilled = L.ex.reduce((a, e) => a + e.sets.filter(filled).length, 0);
  const nEmpty = L.ex.reduce((a, e) => a + e.sets.filter(x => !x.done && !filled(x)).length, 0);
  const anyDone = L.ex.some(e => e.sets.some(x => x.done));
  if (!anyDone && !nFilled) {
    if (await confirmBox('No sets are checked off yet. Discard this workout?', { ok: 'Discard', danger: true })) { rest.end = 0; restSync(); setSingle('liveLift', null); s.close(); }
    return;
  }
  let count = false;
  if (nFilled || nEmpty) {
    const ans = await finishAsk(nFilled, nEmpty, !!L.routineId);
    if (!ans) return;
    count = ans === 'count';
  }
  const take = x => x.done || (count && filled(x));
  const done = L.ex.map(e => ({ n: e.n, note: e.note || undefined, sup: e.sup || undefined, pain: worstPain(e), light: e.inj === 'light' || e.stopped || worstPain(e) >= 4 || undefined, sets: e.sets.filter(take).map(x => (x.done ? x : { ...x, w: x.w ?? x.tw ?? null })).map(({ done, tw, tr, tp, amrap, ...x }) => clean(x)) })).filter(e => e.sets.length);
  if (!done.length) { toast('Check off at least one set'); return; }
  const id = L.id || uid();
  const rec = { id, date: dstr(new Date(L.start)), start: L.start, end: Date.now(), title: (L.title || 'Workout').trim(), ex: done, source: 'app', routineId: L.routineId || undefined };
  if (L.prog) rec.program = L.prog.key;
  put('lifts', id, rec);
  if (L.prog) advanceProgram(L.prog.done);
  sound('finish'); buzz('success');
  rest.end = 0; restSync();
  setSingle('liveLift', null);
  s.close();
  const routine = L.routineId && get('routines', L.routineId);
  const upd = routine && routineChanges(routine, L);
  if (upd?.changes.length) offerRoutineUpdate(routine, upd, () => openRecap(id, { fresh: true }));
  else openRecap(id, { fresh: true });
}
/** What changed between a routine and the workout done from it (exercises, order, set counts). */
function routineChanges(routine, L) {
  // every exercise still in the workout counts, done or not: skipping never shrinks the routine
  // (swaps, lighter sets and skips because of an injury are for that day only, so those keep the routine's version)
  const ex = L.ex.filter(e => (e.sets.length || e.inj) && e.inj !== 'extra' && !e.blkAdd).map(e => {
    const was = routine.ex.find(r => r.n === (e.inj === 'swap' && e.was || e.n));
    if (was && (e.inj || e.stopped)) return { ...was };
    // drops and warm-ups aren't extra sets of the routine, and a specialization block only changes the day
    const sets = Math.max(1, e.sets.filter(x => x.t !== 'd' && x.t !== 'w').length - (e.blk || 0));
    return { n: e.n, sets, lo: e.lo ?? was?.lo ?? 8, hi: e.hi ?? was?.hi ?? 12, rest: e.rest ?? was?.rest ?? 90, sup: e.sup || undefined };
  });
  for (const n of L.skipped || []) { const i = routine.ex.findIndex(r => r.n === n); if (i >= 0 && !ex.some(e => e.n === n)) ex.splice(Math.min(i, ex.length), 0, { ...routine.ex[i] }); }
  const changes = [];
  const before = routine.ex.map(r => r.n), after = ex.map(e => e.n);
  for (const e of ex) {
    const was = routine.ex.find(r => r.n === e.n);
    if (!was) changes.push(`Added ${e.n} (${e.sets} set${e.sets === 1 ? '' : 's'})`);
    else if (was.sets !== e.sets) changes.push(`${e.n}: ${was.sets} → ${e.sets} sets`);
  }
  for (const r of routine.ex) if (!after.includes(r.n)) changes.push(`Removed ${r.n}`);
  const common = after.filter(n => before.includes(n));
  if (!changes.some(c => c.startsWith('Added') || c.startsWith('Removed')) && common.join('|') !== before.filter(n => after.includes(n)).join('|')) changes.push('New exercise order');
  return { ex, changes };
}
function offerRoutineUpdate(routine, { ex, changes }, then) {
  let done = false;
  const next = () => { if (!done) { done = true; then(); } };
  const sh = sheet(s => `<div class="pad"><h3 style="margin:4px 0 6px">Update “${esc(routine.name)}”?</h3>
    <p class="muted small" style="margin:0 0 10px">You changed a few things in this workout:</p>
    <div class="card" style="padding:4px 14px">${changes.map(c => `<div class="row-btn" style="pointer-events:none">${icon(c.startsWith('Removed') ? 'x' : c.startsWith('Added') ? 'plus' : 'edit', 16)}<span class="grow">${esc(c)}</span></div>`).join('')}</div>
    <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => { s.close(); })}">Keep routine</button>
    <button class="btn grow" data-a="${A(() => { put('routines', routine.id, { ...routine, ex, updated: Date.now() }); toast('Routine updated'); s.close(); })}">Update routine</button></div></div>`,
    { onClose: () => setTimeout(next, 250) });
  return sh;
}
const clean = o => { const x = {}; for (const [k, v] of Object.entries(o)) if (v != null && v !== '') x[k] = v; if (!x.t) x.t = 'n'; return x; };


/** Floating bar shown on every tab while a workout is running and its sheet is minimized. */
export function liveBarHTML() {
  const L = live();
  if (!L || (liveSheet && !liveSheet.closed)) return '';
  return `<button class="live-bar" data-a="${A(openLive)}"><span class="dot"></span><span class="grow">${esc(L.title)}</span><span class="live-rest" ${rest.end ? '' : 'hidden'}>Rest ${clock(restLeft())}</span><span class="live-elapsed" style="font-variant-numeric:tabular-nums">${elapsed(L.start)}</span>${icon('chevR', 16)}</button>`;
}
setInterval(() => { const L = live(); if (L) document.querySelectorAll('#view .live-elapsed, #livebar .live-elapsed').forEach(el => { el.textContent = elapsed(L.start); }); }, 1000);
