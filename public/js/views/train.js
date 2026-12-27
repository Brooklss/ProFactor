// Train tab: VO2 max tracking, HIIT programs, interval timer, workout log, HR zones.
import { S, list, get, put, add, del, setSingle } from '../store.js';
import { A, mount, sheet, sheetHead, toast, icon, seg, confirmBox, isDesk, dflow } from '../ui.js';
import { esc, num, r0, r1, today, addDays, prettyDate, shortDate, mmss, dayDiff, dateRange, sum, kgTo, wUnit, parseD, DOW } from '../util.js';
import { lineChart, barChart, splitBar, heatmap } from '../charts.js';
import { currentWeight, ageOf, kcalDay } from '../calc.js';
import { noteCalories } from './stepcal.js';
import { cardioStartHTML, openCardioShare, routeThumbHTML, fmtTime, fmtPace } from './cardio.js';
import { WORKOUTS, PROGRAMS, ZONES, TESTS, CATS, CAT_COLORS, programSchedule, nextSession, hrMax, zoneRange, vo2Category, fitnessAge, sessionCalories, workoutMinutes, hardMinutes, parseTime } from '../vo2.js';

const ui = { sec: 'overview', mode: 'lift', pk: 'month', poff: 0, day: null };
function cardioHeat(start, end) {
  const ws = list('workouts'), days = {};
  for (const w of ws) days[w.date] = (days[w.date] || 0) + (w.minutes || 0);
  return heatmap(days, { start, end, color: 'var(--p)', legend: ['Shorter', 'Longer'], detail: (d, v) => { const l = ws.filter(w => w.date === d); return l.length ? `${prettyDate(d, { full: true })} · ${l.map(w => w.name).join(', ')} · ${v} min` : `${prettyDate(d, { full: true })} · no cardio`; } });
}
import { periodRange, prevRange, periodHeader, delta, compareNote, calendar, legendItem, monthRows, monthsIn, weekStartOf, weekRows, dayShort } from './period.js';
import { renderLifting, startWorkout } from './lift.js';
import { openCardioDays, dayOrder } from './week.js';
import { buzz, holdScreen, startTrack, seekTrack, pauseTrack, endTrack, cue } from '../fx.js';
import { whenAway } from '../push.js';
import { phaseCues, phasePushes } from '../cues.js';
import { openSounds } from './sounds.js';

export function renderTrain() {
  const p = S().profile || {};
  const tests = list('vo2tests').sort((a, b) => (a.date < b.date ? -1 : 1));
  const latest = tests.at(-1);
  const cat = latest ? vo2Category(latest.vo2) : null;
  const sections = [{ v: 'overview', label: 'Overview' }, { v: 'workouts', label: 'Workouts' }, { v: 'programs', label: 'Programs' }, { v: 'log', label: 'History' }];
  let body = '';
  if (ui.sec === 'overview') body = overviewHTML(tests, latest, cat);
  if (ui.sec === 'workouts') body = libraryHTML();
  if (ui.sec === 'programs') body = programsHTML();
  if (ui.sec === 'log') body = historyHTML();
  const modes = seg([{ v: 'lift', label: 'Lifting' }, { v: 'cardio', label: 'Cardio & VO2' }], ui.mode, v => { ui.mode = v; window.dispatchEvent(new Event('pf:render')); window.scrollTo(0, 0); }, 'under');
  if (ui.mode === 'lift') return `<header class="top"><div><div class="eyebrow">Strength</div><h1>Train</h1></div><div class="row gap"><button class="icon-btn filled" data-a="${A(() => startWorkout())}" aria-label="Start workout">${icon('plus')}</button></div></header>${modes}${renderLifting()}`;
  return `<header class="top"><div><div class="eyebrow">Cardio</div><h1>Train</h1></div><div class="row gap"><button class="icon-btn filled" data-a="${A(() => openLogSession())}" aria-label="Log session">${icon('plus')}</button></div></header>
    ${modes}
    ${seg(sections, ui.sec, v => { ui.sec = v; window.dispatchEvent(new Event('pf:render')); window.scrollTo(0, 0); }, 'tabs')}
    ${isDesk() ? dflow(body) : body}`;
}

function overviewHTML(tests, latest, cat) {
  const p = S().profile || {};
  const nx = nextSession();
  const prog = S().program;
  const wkStart = addDays(today(), -6);
  const sessions = list('workouts');
  const week = sessions.filter(w => w.date >= wkStart);
  const zoneMin = [1, 2, 3, 4, 5].map(z => sum(week.map(w => (w.zoneMin?.[z] || 0))));
  const hard = zoneMin[3] + zoneMin[4], easy = zoneMin[0] + zoneMin[1] + zoneMin[2];
  const delta = tests.length > 1 ? latest.vo2 - tests[0].vo2 : null;
  return `
  ${cardioStartHTML()}
  <div class="card vo2-card">
    <div class="row between"><div><div class="label">VO2 max</div>
      ${latest ? `<div class="vo2-big">${num(latest.vo2, 1)}<small> ml/kg/min</small></div>
        <div class="pill" style="background:${cat.color}22;color:${cat.color}">${cat.label}</div>
        <span class="muted small">· fitness age ${fitnessAge(latest.vo2)} (actual ${ageOf(p)})</span>`
      : `<div class="vo2-big muted">–</div><div class="muted small">Take a test to get your baseline</div>`}
    </div>${icon('lung', 40, 'accent-ic')}</div>
    ${latest ? catScale(latest.vo2, cat) : ''}
    ${tests.length > 1 ? `<div class="mt">${lineChart([{ points: tests.map(t => ({ x: t.date, y: t.vo2 })), color: 'var(--accent)', dots: true, area: true }], { height: 130 })}</div>
      <div class="muted small">${delta >= 0 ? '▲' : '▼'} ${num(Math.abs(delta), 1)} since ${shortDate(tests[0].date)}</div>` : ''}
    <div class="row gap mt"><button class="btn grow" data-a="${A(() => openVo2Test())}">${icon('plus', 16)} Add test</button>
    <button class="btn ghost grow" data-a="${A(() => openZones())}">${icon('heart', 16)} HR zones</button></div>
  </div>

  <div class="card"><div class="card-head"><h3>Consistency</h3><span class="muted small">last 6 months</span></div>${cardioHeat(addDays(today(), -182))}</div>
  <div class="card">
    <div class="row between"><h3>${prog ? esc(PROGRAMS[prog.id]?.name || 'Program') : 'Training plan'}</h3>${prog ? `<button class="link" data-a="${A(() => openProgram(prog.id))}">Schedule</button>` : ''}</div>
    ${nx ? (() => { const w = WORKOUTS[nx.workoutId]; return `<div class="next-session">
        <div class="muted small">Week ${nx.week} · ${nx.date === today() ? 'Today' : nx.date < today() ? 'Catch up (' + prettyDate(nx.date) + ')' : prettyDate(nx.date)}</div>
        <div class="ns-name">${esc(w.name)}</div><div class="muted small">${workoutMinutes(w)} min · ${esc(w.desc)}</div>
        <button class="btn block mt" data-a="${A(() => startTimer(nx.workoutId, { programKey: nx.key }))}">${icon('play', 16)} Start workout</button></div>`; })()
      : prog ? `<p class="muted">Program complete! Retest your VO2 max and pick your next block.</p><button class="btn ghost block" data-a="${A(() => { ui.sec = 'programs'; window.dispatchEvent(new Event('pf:render')); })}">Choose program</button>`
      : `<p class="muted">Follow a structured multi-week plan to raise your VO2 max.</p><button class="btn block" data-a="${A(() => { ui.sec = 'programs'; window.dispatchEvent(new Event('pf:render')); })}">Browse programs</button>`}
  </div>

  <div class="card">
    <div class="row between"><h3>Last 7 days</h3><span class="muted small">${week.length} sessions</span></div>
    <div class="stat-grid three">
      <div class="stat"><div class="stat-l">Total</div><div class="stat-v">${r0(sum(week.map(w => w.minutes || 0)))}<small> min</small></div></div>
      <div class="stat"><div class="stat-l">Zone 4–5</div><div class="stat-v">${r0(hard)}<small> min</small></div></div>
      <div class="stat"><div class="stat-l">Burned</div><div class="stat-v">${num(sum(week.map(w => w.kcal || 0)))}<small> kcal</small></div></div>
    </div>
    ${splitBar(ZONES.map((z, i) => ({ v: zoneMin[i], color: z.color, label: `Z${z.z}` })))}
    <div class="legend">${ZONES.map((z, i) => `<span><i style="background:${z.color}"></i>Z${z.z} ${r0(zoneMin[i])}m</span>`).join('')}</div>
    <p class="muted small">${hard + easy === 0 ? 'Log or time a session to see your intensity mix.' : hard / (hard + easy) > 0.3 ? 'Lots of hard work this week. Add easy Zone 2 time so you recover and adapt (aim ~80% easy).' : hard < 15 ? 'Aim for 15–30 min in zones 4–5 per week for VO2 max gains.' : 'Great balance of hard and easy training.'}</p>
  </div>

  <div class="card"><h3>Quick start</h3>
    <div class="chip-grid">${['n4x4', 's3030', 'micro', 't102030', 'bw_hiit', 'z2_30'].map(id => `<button class="wchip" data-a="${A(() => openWorkout(id))}"><b>${esc(WORKOUTS[id].name)}</b><span>${workoutMinutes(WORKOUTS[id])} min</span></button>`).join('')}</div>
  </div>`;
}

function catScale(vo2, cat) {
  const lo = cat.cuts[0] - 8, hi = cat.cuts[4] + 8;
  const pos = Math.max(0, Math.min(100, (vo2 - lo) / (hi - lo) * 100));
  const stops = [lo, ...cat.cuts, hi];
  return `<div class="cat-scale">${CATS.map((c, i) => `<div style="flex:${stops[i + 1] - stops[i]};background:${CAT_COLORS[i]}"></div>`).join('')}<span class="cat-dot" style="left:${pos}%"></span></div>
    <div class="cat-labels"><span>${CATS[0]}</span><span>${CATS[5]}</span></div>`;
}

function libraryHTML() {
  const groups = {};
  for (const [id, w] of Object.entries(WORKOUTS)) (groups[w.tag] ||= []).push([id, w]);
  return Object.entries(groups).map(([tag, ws]) => `<div class="section-label">${esc(tag)}</div>
    ${ws.map(([id, w]) => `<button class="card wcard" data-a="${A(() => openWorkout(id))}">
      <div class="row between"><b>${esc(w.name)}</b><span class="pill">${esc(w.level)}</span></div>
      <div class="muted small">${workoutMinutes(w)} min · ${hardMinutes(w)} min hard</div>
      <div class="small">${esc(w.desc)}</div>${phaseStrip(w.phases)}</button>`).join('')}`).join('');
}
function phaseStrip(phases) {
  const tot = sum(phases.map(p => p.sec));
  return `<div class="phase-strip">${phases.map(p => `<div style="flex:${p.sec / tot};background:${ZONES[p.zone - 1].color};height:${6 + p.zone * 3}px"></div>`).join('')}</div>`;
}

function programsHTML() {
  const cur = S().program;
  return Object.entries(PROGRAMS).map(([id, pr]) => {
    const active = cur?.id === id;
    const sch = active ? programSchedule() : [];
    const done = sch.filter(s => s.done).length;
    return `<div class="card ${active ? 'active-card' : ''}">
      <div class="row between"><b>${esc(pr.name)}</b><span class="pill">${esc(pr.level)}</span></div>
      <div class="muted small">${pr.weeks} weeks · ${pr.perWeek}×/week</div>
      <p class="small">${esc(pr.desc)}</p>
      ${active ? `<div class="minibar"><div style="width:${done / sch.length * 100}%;background:var(--accent)"></div></div><div class="muted small">${done}/${sch.length} sessions done</div>` : ''}
      <div class="row gap mt"><button class="btn ghost grow sm" data-a="${A(() => openProgram(id))}">View plan</button>
      ${active ? `<button class="btn ghost sm danger-text" data-a="${A(async () => { if (await confirmBox('Stop this program? Your logged sessions stay.', { ok: 'Stop' })) setSingle('program', null); })}">Stop</button>`
        : `<button class="btn grow sm" data-a="${A(() => startProgram(id))}">Start</button>`}</div></div>`;
  }).join('');
}
async function startProgram(id) {
  if (S().program && !(await confirmBox('Replace your current program?', { ok: 'Replace' }))) return;
  openCardioDays(id, { starting: true, onStart: () => { ui.sec = 'overview'; window.dispatchEvent(new Event('pf:render')); } });
}
function openProgram(id) {
  const pr = PROGRAMS[id];
  const cur = S().program?.id === id ? S().program : null;
  sheet(sh => {
    const sch = cur ? programSchedule(cur) : programSchedule({ id, start: today() });
    const weeks = [];
    for (const s of sch) (weeks[s.week - 1] ||= []).push(s);
    return `${sheetHead(pr.name, sh)}<div class="pad"><p class="muted">${esc(pr.desc)}</p>
      ${!cur ? `<button class="btn block" data-a="${A(() => { startProgram(id); sh.close(); })}">Start today</button>` : `<label class="field"><span>Start date</span><input type="date" class="input" value="${cur.start}" data-ch="${A(el => { if (el.value) { setSingle('program', { ...cur, start: el.value }); sh.close(); } })}"></label>
        <button class="list-row" style="width:100%" data-a="${A(() => { sh.close(); openCardioDays(id); })}">${icon('clock', 16)}<span class="grow" style="text-align:left">Days<br><span class="muted small">${cur.days?.length ? dayOrder().filter(d => cur.days.includes(d)).map(d => DOW[d]).join(' · ') : 'Plan default spacing'}</span></span><span class="link">Change</span></button>`}
      ${weeks.map((w, i) => `<div class="section-label">Week ${i + 1}</div>${w.map(s => { const wo = WORKOUTS[s.workoutId]; return `<div class="list-row ${s.done ? 'done' : ''}">
        <span class="sched-day">${cur ? `${DOW[parseD(s.date).getDay()]} ${shortDate(s.date)}` : `Day ${dayDiff(sch[0].date, s.date) + 1}`}</span>
        <span class="grow" data-a="${A(() => openWorkout(s.workoutId, cur ? { programKey: s.key } : {}))}">${esc(wo.name)} <span class="muted small">${workoutMinutes(wo)}m</span></span>
        ${s.done ? icon('check', 18, 'ok-ic') : ''}</div>`; }).join('')}`).join('')}</div>`;
  }, { full: true });
}

export function openWorkout(id, opts = {}) {
  const w = WORKOUTS[id];
  sheet(sh => `${sheetHead(w.name, sh)}<div class="pad">
    <div class="row gap"><span class="pill">${esc(w.level)}</span><span class="pill">${workoutMinutes(w)} min</span><span class="pill">${hardMinutes(w)} min hard</span></div>
    <p>${esc(w.desc)}</p><p class="muted small">${esc(w.why)}</p>
    ${phaseStrip(w.phases)}
    <h3 class="mt">Steps</h3>
    ${compressPhases(w.phases).map(p => `<div class="list-row"><span class="zdot" style="background:${ZONES[p.zone - 1].color}"></span><span class="grow">${esc(p.label)}${p.n > 1 ? ` <span class="muted">× ${p.n}</span>` : ''}</span><span class="muted">${mmss(p.sec)}</span><span class="small muted">${zoneRange(p.zone).join('–')} bpm</span></div>`).join('')}
    <div class="sticky-actions"><button class="btn grow" data-a="${A(() => { sh.close(); startTimer(id, opts); })}">${icon('play', 16)} Start</button></div></div>`, { full: true });
}
function compressPhases(phases) {
  const out = [];
  for (const p of phases) {
    const base = p.label.replace(/\s*\d+\/\d+$/, '').replace(/\s*\(R\d\)$/, '');
    const last = out.at(-1);
    if (last && last.base === base && last.sec === p.sec && last.zone === p.zone) last.n++;
    else out.push({ ...p, label: base, base, n: 1 });
  }
  return out;
}

// ---------------- interval timer ----------------
// Saved as it goes, so it carries on if iPhone closes the app in the background.
const TIMER_KEY = 'pf:timer';
let running = null; // { t, w } while a session is on screen
whenAway(() => {
  if (!running?.t.started || running.t.paused) return [];
  const { t, w } = running;
  return phasePushes(w.phases, t.idx, t.phaseStart + w.phases[t.idx].sec * 1000, w.name, mmss);
});
setTimeout(() => {
  try {
    const r = JSON.parse(localStorage.getItem(TIMER_KEY)); if (!r) return;
    const at = r.t.paused ? r.t.pausedAt : r.t.phaseStart;
    if (!running && WORKOUTS[r.id]?.phases[r.t.idx] && Date.now() - at < 4 * 36e5) startTimer(r.id, { ...r.opts, saved: r.t }); else localStorage.removeItem(TIMER_KEY);
  } catch { }
}, 0);
export function startTimer(id, opts = {}) {
  const w = WORKOUTS[id];
  const phases = w.phases;
  const t = { idx: 0, phaseStart: 0, paused: true, pausedAt: 0, startedAt: 0, done: false, lastBeep: null, zoneSec: [0, 0, 0, 0, 0, 0], started: false, ...opts.saved };
  const save = () => { try { if (t.started && !t.done) localStorage.setItem(TIMER_KEY, JSON.stringify({ id, t, opts: { programKey: opts.programKey } })); } catch { } };
  running = { t, w };
  const el = document.createElement('div');
  el.className = 'timer-screen';
  document.body.appendChild(el);
  document.body.classList.add('timer-open');

  const lock = () => holdScreen('timer', true);

  const elapsedInPhase = () => ((t.paused ? t.pausedAt : Date.now()) - t.phaseStart) / 1000;
  // with the phone locked, the sounds come from one track of the whole session
  const play = () => startTrack('timer', phaseCues(phases), totalSec + 1.7, { from: totalElapsed(), title: w.name, text: 'Interval timer', on: { play: () => { if (t.paused) togglePause(); }, pause: () => { if (!t.paused) togglePause(); } } });
  function announce() {
    const p = phases[t.idx];
    cue('timer', p.kind === 'work' ? 'go' : 'easy'); buzz(p.kind === 'work' ? 'heavy' : 'success');
    try { navigator.vibrate?.([200, 80, 200]); } catch { }
  }
  function goto(i, { carry = 0, silent = false } = {}) {
    // credit time spent in the phase we're leaving
    const p = phases[t.idx];
    if (t.started && p) t.zoneSec[p.zone] += Math.min(p.sec, Math.max(0, elapsedInPhase()));
    if (i >= phases.length) return finish(silent);
    t.idx = Math.max(0, i);
    t.phaseStart = (t.paused ? t.pausedAt : Date.now()) - carry * 1000;
    t.lastBeep = null;
    if (!carry && !t.paused) seekTrack('timer', totalElapsed()); // skipped here by hand
    if (!silent) announce();
    save(); draw();
  }
  function tick() {
    if (t.done) return;
    if (!t.paused) {
      let e = elapsedInPhase();
      while (!t.done && e >= phases[t.idx].sec) {
        const over = e - phases[t.idx].sec;
        goto(t.idx + 1, { carry: over, silent: over > 3 });
        e = elapsedInPhase();
      }
      if (t.done) return;
      const left = Math.ceil(phases[t.idx].sec - e);
      if (left <= 3 && left >= 1 && t.lastBeep !== left) { t.lastBeep = left; cue('timer', 'tick'); buzz('light'); }
      if (left === 10 && t.lastBeep !== 10 && phases[t.idx].sec >= 60) { t.lastBeep = 10; if (phases[t.idx + 1]) cue('timer', 'soon'); }
    }
    updateLive();
    requestAnimationFrame(() => setTimeout(tick, 200));
  }
  function totalElapsed() { return sum(phases.slice(0, t.idx).map(p => p.sec)) + Math.min(phases[t.idx]?.sec || 0, elapsedInPhase()); }
  const totalSec = sum(phases.map(p => p.sec));
  function updateLive() {
    const p = phases[t.idx]; if (!p) return;
    const left = Math.max(0, p.sec - (t.started ? elapsedInPhase() : 0));
    const q = s => el.querySelector(s);
    q('.t-count').textContent = mmss(left);
    q('.t-prog-in').style.width = `${(t.started ? totalElapsed() : 0) / totalSec * 100}%`;
    q('.t-phase-bar').style.width = `${(1 - left / p.sec) * 100}%`;
    q('.t-total').textContent = `${mmss(t.started ? totalElapsed() : 0)} / ${mmss(totalSec)}`;
  }
  function draw() {
    const p = phases[t.idx]; const nx = phases[t.idx + 1];
    const z = ZONES[p.zone - 1]; const zr = zoneRange(p.zone);
    el.style.setProperty('--zc', z.color);
    mount(el, () => `<div class="t-bg"></div>
      <div class="t-top"><button class="icon-btn" data-a="${A(quit)}">${icon('x')}</button><div class="t-title">${esc(w.name)}</div><div class="t-total"></div></div>
      <div class="t-prog"><div class="t-prog-in"></div></div>
      <div class="t-main">
        <div class="t-kind">${p.kind === 'work' ? 'WORK' : p.kind === 'rec' || p.kind === 'rest' ? 'RECOVER' : p.kind === 'warm' ? 'WARM-UP' : p.kind === 'cool' ? 'COOL-DOWN' : 'STEADY'}</div>
        <div class="t-label">${esc(p.label)}</div>
        <div class="t-count">${mmss(p.sec)}</div>
        <div class="t-phase"><div class="t-phase-bar"></div></div>
        <div class="t-zone"><span class="zdot" style="background:${z.color}"></span>Zone ${z.z} · ${z.name} · <b>${zr[0]}–${zr[1]} bpm</b></div>
        ${p.cue ? `<div class="t-cue">${esc(p.cue)}</div>` : ''}
      </div>
      <div class="t-next">${nx ? `Next: <b>${esc(nx.label)}</b> · ${mmss(nx.sec)}` : 'Last step!'}</div>
      <div class="t-controls">
        <button class="t-btn" data-a="${A(() => goto(t.idx - 1))}" ${t.idx === 0 ? 'disabled' : ''}>${icon('back', 26)}</button>
        <button class="t-btn big" data-a="${A(togglePause)}">${icon(t.paused ? 'play' : 'pause', 34)}</button>
        <button class="t-btn" data-a="${A(() => goto(t.idx + 1))}">${icon('skip', 26)}</button>
      </div>
      ${!t.started ? '<div class="t-hint">Tap play to begin. A sound marks every change.</div>' : ''}
      ${!t.started ? `<button class="link small" style="margin:12px auto 0;position:relative" data-a="${A(() => openSounds())}">Sounds and notifications</button>` : ''}`);
    updateLive();
  }
  function togglePause() {
    if (!t.started) {
      t.started = true; t.paused = false; t.startedAt = Date.now(); t.phaseStart = Date.now();
      play(); announce(); lock(); save(); draw(); return;
    }
    if (t.paused) { const pausedFor = Date.now() - t.pausedAt; t.phaseStart += pausedFor; t.paused = false; play(); lock(); }
    else { t.paused = true; t.pausedAt = Date.now(); pauseTrack('timer'); holdScreen('timer', false); }
    save(); draw();
  }
  function cleanup() {
    t.done = true; running = null; localStorage.removeItem(TIMER_KEY);
    endTrack('timer'); holdScreen('timer', false);
    el.remove(); document.body.classList.remove('timer-open');
  }
  async function quit() {
    if (!t.started) { cleanup(); return; }
    const wasPaused = t.paused;
    if (!wasPaused) togglePause();
    if (await confirmBox('End workout early? You can still log what you did.', { ok: 'End workout' })) {
      const p = phases[t.idx]; t.zoneSec[p.zone] += Math.min(p.sec, elapsedInPhase());
      cleanup();
      openLogSession({ workoutId: id, minutes: Math.max(1, r0(sum(t.zoneSec) / 60)), zoneSec: t.zoneSec, programKey: opts.programKey, partial: true });
    } else if (!wasPaused) togglePause();
  }
  function finish(silent) {
    if (t.done) return;
    if (!silent) cue('timer', 'finish');
    cleanup(); buzz('success');
    openLogSession({ workoutId: id, minutes: Math.max(1, r0(sum(t.zoneSec) / 60)), zoneSec: t.zoneSec, programKey: opts.programKey });
  }
  if (t.started && !t.paused) { lock(); play(); }
  draw();
  tick();
}

// ---------------- log a session ----------------
const MODALITIES = ['Run', 'Bike', 'Row', 'Ski erg', 'Swim', 'Elliptical', 'Stairs', 'Bodyweight', 'Other'];
export function openLogSession(pre = {}) {
  const w = pre.workoutId ? WORKOUTS[pre.workoutId] : null;
  const st = {
    date: today(), name: w?.name || 'Cardio session', workoutId: pre.workoutId || '', minutes: pre.minutes || 30, avgHr: '', maxHr: '', rpe: w?.tag === 'Base' ? 4 : 8,
    modality: 'Run', distance: '', notes: '', zone: w ? null : 2,
  };
  const s = sheet(sh => {
    return `${sheetHead(pre.workoutId ? 'Workout done!' : 'Log cardio', sh)}<div class="pad">
      ${pre.workoutId ? `<p class="muted">${pre.partial ? 'Ended early, but every minute counts.' : 'Nice work. Add details for better calorie and fitness tracking.'}</p>` : ''}
      ${!pre.workoutId ? `<label class="field"><span>Workout</span><select class="select" data-ch="${A(el => { st.workoutId = el.value; st.name = el.value ? WORKOUTS[el.value].name : 'Cardio session'; if (el.value) st.minutes = workoutMinutes(WORKOUTS[el.value]); sh.update(); })}">
        <option value="">Free-form cardio</option>${Object.entries(WORKOUTS).map(([id, x]) => `<option value="${id}" ${id === st.workoutId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
      <div class="grid2">
        <label class="field"><span>Date</span><input type="date" class="input" value="${st.date}" data-ch="${A(el => { st.date = el.value || st.date; })}"></label>
        <label class="field"><span>Activity</span><select class="select" data-ch="${A(el => { st.modality = el.value; })}">${MODALITIES.map(m => `<option ${m === st.modality ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label class="field"><span>Minutes</span><input type="number" inputmode="numeric" class="input" value="${st.minutes}" data-in="${A(el => { st.minutes = el.value; })}"></label>
        <label class="field"><span>Distance (${(S().profile?.units === 'metric') ? 'km' : 'mi'}, opt.)</span><input type="number" inputmode="decimal" step="any" class="input" value="${st.distance}" data-in="${A(el => { st.distance = el.value; })}"></label>
        <label class="field"><span>Avg HR (opt.)</span><input type="number" inputmode="numeric" class="input" value="${st.avgHr}" data-in="${A(el => { st.avgHr = el.value; })}"></label>
        <label class="field"><span>Max HR (opt.)</span><input type="number" inputmode="numeric" class="input" value="${st.maxHr}" data-in="${A(el => { st.maxHr = el.value; })}"></label>
      </div>
      ${!st.workoutId && !pre.zoneSec ? `<label class="field"><span>Main intensity</span>${seg(ZONES.map(z => ({ v: z.z, label: 'Z' + z.z })), st.zone, v => { st.zone = v; sh.update(); })}</label>` : ''}
      <label class="field"><span>Effort (RPE ${st.rpe}/10)</span><input type="range" min="1" max="10" value="${st.rpe}" data-in="${A(el => { st.rpe = Number(el.value); el.previousElementSibling.textContent = `Effort (RPE ${st.rpe}/10)`; })}"></label>
      <label class="field"><span>Notes</span><input class="input" value="${esc(st.notes)}" placeholder="How did it feel?" data-in="${A(el => { st.notes = el.value; })}"></label>
      <button class="btn block mt" data-a="${A(save)}">Save session</button></div>`;
  }, { full: true });
  function save() {
    const minutes = Number(st.minutes) || 0;
    if (minutes <= 0) { toast('Enter minutes'); return; }
    const wo = st.workoutId ? WORKOUTS[st.workoutId] : null;
    let zoneMin = {};
    if (pre.zoneSec) pre.zoneSec.forEach((sec, z) => { if (z && sec) zoneMin[z] = r1(sec / 60); });
    else if (wo) { const scaleK = minutes / workoutMinutes(wo); for (const p of wo.phases) zoneMin[p.zone] = r1((zoneMin[p.zone] || 0) + p.sec / 60 * scaleK); }
    else zoneMin[st.zone || 2] = minutes;
    const kg = currentWeight() || 75;
    const phases = Object.entries(zoneMin).map(([z, m]) => ({ zone: Number(z), sec: m * 60 }));
    const kcal = sessionCalories({ minutes, avgHr: Number(st.avgHr) || 0, phases }, S().profile, kg);
    const hard = (zoneMin[4] || 0) + (zoneMin[5] || 0);
    const eat = noteCalories(() => add('workouts', {
      date: st.date, kday: kcalDay(st.date), name: st.name, workoutId: st.workoutId || null, kind: hard >= 4 || wo?.tag === 'VO2 max' || wo?.tag === 'Sprint' || wo?.tag === 'Anaerobic' ? 'hiit' : 'cardio',
      minutes, avgHr: Number(st.avgHr) || null, maxHr: Number(st.maxHr) || null, rpe: st.rpe, modality: st.modality,
      distance: Number(st.distance) || null, notes: st.notes, zoneMin, kcal, programKey: pre.programKey || null,
    }), true);
    if (Number(st.maxHr) > (S().profile?.hrMax || hrMax())) {
      toast(`New max HR ${st.maxHr} bpm saved to your profile`);
      setSingle('profile', { ...S().profile, hrMax: Number(st.maxHr) });
    } else toast(`Session saved · ~${kcal} kcal${eat ? `. ${eat}` : ''}`);
    s.close();
    if (wo?.test === 'cooper') openVo2Test('cooper');
  }
}

function historyHTML() {
  const ws = list('workouts').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.u || 0) - (a.u || 0)));
  const units = S().profile?.units === 'metric' ? 'km' : 'mi';
  const first = ws.length ? ws[ws.length - 1].date : today();
  const kind = ui.pk || 'month';
  const R = periodRange(kind, ui.poff || 0, first);
  const P = prevRange(kind, ui.poff || 0, R);
  const inR = (w, r) => w.date >= r.a && w.date <= r.b;
  const cur = ws.filter(w => inR(w, R)), prev = P ? ws.filter(w => inR(w, P)) : null;
  const stat = arr => ({ n: arr.length, min: sum(arr.map(w => w.minutes || 0)), hard: sum(arr.map(w => (w.zoneMin?.[4] || 0) + (w.zoneMin?.[5] || 0))), kcal: sum(arr.map(w => w.kcal || 0)) });
  const c = stat(cur), p = prev ? stat(prev) : null;
  const isHiit = w => w.kind === 'hiit';
  const kindLabel = w => isHiit(w) ? 'HIIT' : w.kind === 'strength' ? 'Strength' : 'Cardio';
  let html = periodHeader(ui, first, () => window.dispatchEvent(new Event('pf:render')));
  html += `<div class="card"><div class="stat-grid four" style="margin:0">
    <div><div class="stat-l">Sessions</div><div class="stat-v">${c.n}</div>${delta(c.n, p?.n)}</div>
    <div><div class="stat-l">Minutes</div><div class="stat-v">${num(c.min)}</div>${delta(c.min, p?.min)}</div>
    <div><div class="stat-l">Hard min</div><div class="stat-v" style="color:var(--p)">${num(c.hard)}</div>${delta(c.hard, p?.hard)}</div>
    <div><div class="stat-l">Calories</div><div class="stat-v">${num(c.kcal)}</div>${delta(c.kcal, p?.kcal)}</div></div>${compareNote(kind, P)}</div>`;
  if (kind === 'week' || kind === 'month') {
    const byDay = {}; for (const w of cur) (byDay[w.date] = byDay[w.date] || []).push(w);
    html += `<div class="card">${calendar(R, kind, d => { const l = byDay[d]; if (!l) return null; return { bg: l.some(isHiit) ? 'var(--p)' : 'var(--teal)', dot: l.length > 1 ? '#fff' : null, title: l.map(w => w.name).join(', ') }; },
      { selected: ui.day, onTap: d => { ui.day = ui.day === d ? null : d; window.dispatchEvent(new Event('pf:render')); }, legend: legendItem('var(--p)', 'HIIT') + legendItem('var(--teal)', 'Steady cardio') + legendItem('var(--text)', 'Today', true) })}</div>`;
  } else {
    html += `<div class="card"><div class="card-head"><h3>Consistency</h3></div>${cardioHeat(kind === 'all' ? first : R.a, R.b)}</div>`;
    const months = monthsIn(R.a.slice(0, 7), (R.b > today() ? today() : R.b).slice(0, 7)).reverse();
    const per = months.map(m => ({ m, l: ws.filter(w => w.date.startsWith(m)) })).filter(x => x.l.length);
    const max = Math.max(1, ...per.map(x => x.l.length));
    html += `<div class="card"><div class="card-head"><h3>By month</h3><span class="muted small">tap to open</span></div>${monthRows(per.map(x => ({ m: x.m, bar: x.l.length / max, color: 'var(--teal)', right: `<b>${x.l.length}</b> <span class="muted">· ${num(stat(x.l).min)} min</span>` })), kind, off => { ui.pk = 'month'; ui.poff = off; ui.day = null; window.dispatchEvent(new Event('pf:render')); }) || '<div class="empty">No sessions</div>'}</div>`;
  }
  // zone mix chart for the weeks in this period
  const wkStarts = []; for (let d = weekStartOf(R.a); d <= (R.b > today() ? today() : R.b) && wkStarts.length < 60; d = addDays(d, 7)) wkStarts.push(d);
  if (kind !== 'week' && wkStarts.length > 1) {
    const weeks = wkStarts.map(x => { const inW = ws.filter(w => w.date >= x && w.date <= addDays(x, 6)); return { x, easy: sum(inW.map(w => (w.zoneMin?.[1] || 0) + (w.zoneMin?.[2] || 0) + (w.zoneMin?.[3] || 0))), hard: sum(inW.map(w => (w.zoneMin?.[4] || 0) + (w.zoneMin?.[5] || 0))) }; });
    html += `<div class="card"><h3>Weekly training minutes</h3>${barChart(weeks, { stack: [{ key: 'easy', color: 'var(--teal)', label: 'Easy (zones 1–3)' }, { key: 'hard', color: 'var(--p)', label: 'Hard (zones 4–5)' }], labels: 'auto', height: 140, tipFmt: v => `${v} min`, empty: 'No sessions in this period' })}</div>`;
  }
  const dist = w => (w.distanceKm != null ? num(units === 'km' ? w.distanceKm : w.distanceKm / 1.609344, 2) : w.distance); // in today's units, whichever it was saved in
  const runLine = w => w.gps ? `<div class="small"><b>${dist(w)} ${units}</b> · ${fmtTime(w.gps.sec)} · ${fmtPace(w.gps.sec, w.distanceKm)} /${units}${w.gps.weather ? ` · ${Math.round(S().profile?.units === 'metric' ? w.gps.weather.c : w.gps.weather.c * 9 / 5 + 32)}°` : ''}</div>` : '';
  const card = w => `<div class="card session-row" style="box-shadow:inset 3px 0 0 ${isHiit(w) ? 'var(--p)' : 'var(--teal)'}">
      <div class="row between"><b>${esc(w.name)}</b><span class="muted small">${prettyDate(w.date)}</span></div>
      <div class="small muted">${kindLabel(w)}${w.modality && w.modality !== w.name ? ' · ' + esc(w.modality) : ''} · ${num(w.minutes)} min${w.distance ? ` · ${dist(w)} ${units}` : ''}${w.avgHr ? ` · avg ${w.avgHr} bpm` : ''}${w.src === 'health' ? '' : ` · RPE ${w.rpe || '–'}`}${w.kcal ? ` · ~${num(w.kcal)} kcal` : ''}${w.src === 'health' ? ` · ${esc(w.source || 'Apple Health')}` : ''}</div>
      ${runLine(w)}${routeThumbHTML(w)}${splitBar(ZONES.map(z => ({ v: w.zoneMin?.[z.z] || 0, color: z.color, label: 'Z' + z.z })))}
      ${w.notes ? `<div class="small">${esc(w.notes)}</div>` : ''}
      <div class="row end gap">${w.gps || w.machine ? `<button class="link" data-a="${A(() => openCardioShare(w.id))}">Share card</button>` : ''}<button class="link danger-text" data-a="${A(() => { const old = get('workouts', w.id); del('workouts', w.id); toast('Deleted', () => put('workouts', w.id, old)); })}">Delete</button></div></div>`;
  if (ui.day) {
    const l = cur.filter(w => w.date === ui.day);
    html += `<div class="row between" style="margin:14px 4px 6px"><b>${prettyDate(ui.day, { full: true })}</b><button class="link" data-a="${A(() => { ui.day = null; window.dispatchEvent(new Event('pf:render')); })}">Close</button></div>`;
    html += l.length ? l.map(card).join('') : '<div class="empty">No session on this day.</div>';
  } else if (kind === 'week' || kind === 'month') {
    if (!cur.length) html += `<div class="empty">${ws.length ? 'No cardio sessions in this period.' : 'No cardio sessions yet. Run a workout from Workouts or Programs, or log one with +.'}</div>`;
    else html += `<div class="section-label">${kind === 'week' ? 'This week’s sessions' : 'By week'}</div>` + weekRows(cur, {
      open: kind === 'week' ? weekStartOf(R.a) : ui.week, onToggle: w => { ui.week = w; window.dispatchEvent(new Event('pf:render')); }, color: 'var(--p)',
      summary: l => { const st = stat(l); return `${l.length} session${l.length === 1 ? '' : 's'} · ${num(st.min)} min · ${num(st.hard)} hard`; },
      row: w => `<button class="wk-item" data-a="${A(() => { ui.day = w.date; window.dispatchEvent(new Event('pf:render')); })}"><span class="wd">${dayShort(w.date)}</span><div class="grow"><b>${esc(w.name)}</b><span class="muted small">${kindLabel(w)} · ${num(w.minutes)} min${w.avgHr ? ` · ${w.avgHr} bpm` : ''}</span></div>${icon('chevR', 14)}</button>`,
    });
  }
  html += `<div class="section-label">VO2 max tests</div>
    ${list('vo2tests').sort((a, b) => (a.date < b.date ? 1 : -1)).map(t => `<div class="list-row"><span>${prettyDate(t.date)}</span><span class="grow muted small">${esc(TESTS[t.method]?.name || t.method)}</span><b>${num(t.vo2, 1)}</b>
      <button class="icon-btn" data-a="${A(() => del('vo2tests', t.id))}">${icon('trash', 16)}</button></div>`).join('') || '<div class="empty">No tests yet</div>'}`;
  return html;
}

// ---------------- VO2 test entry ----------------
export function openVo2Test(method = 'cooper') {
  const st = { method, date: today(), v: {} };
  const metric = S().profile?.units === 'metric';
  sheet(sh => {
    const T = TESTS[st.method];
    const est = compute();
    return `${sheetHead('VO2 max test', sh)}<div class="pad">
      <label class="field"><span>Method</span><select class="select" data-ch="${A(el => { st.method = el.value; st.v = {}; sh.update(); })}">${Object.entries(TESTS).map(([k, x]) => `<option value="${k}" ${k === st.method ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <p class="muted small">${testHelp(st.method, metric)}</p>
      ${T.fields.map(f => `<label class="field"><span>${f.unit === 'dist' ? `${f.label} (${metric ? 'meters' : 'miles'})` : f.label}</span>
        <input class="input" ${f.unit === 'time' ? 'inputmode="numeric" placeholder="mm:ss"' : 'type="number" inputmode="decimal" step="any"'} value="${esc(st.v[f.k] || '')}" data-in="${A(el => { st.v[f.k] = el.value; const e = compute(); const o = sh.body.querySelector('#vo2-est'); if (o) o.innerHTML = estHTML(e); })}"></label>`).join('')}
      <label class="field"><span>Date</span><input type="date" class="input" value="${st.date}" data-ch="${A(el => { st.date = el.value || st.date; })}"></label>
      <div class="card pad center" id="vo2-est">${estHTML(est)}</div>
      <button class="btn block mt" data-a="${A(() => {
        const e = compute();
        if (!e || e < 10 || e > 95) { toast('Check your numbers'); return; }
        add('vo2tests', { date: st.date, method: st.method, vo2: r1(e), inputs: st.v });
        if (st.method === 'resting' && Number(st.v.hrRest) > 25) setSingle('profile', { ...S().profile, hrRest: Number(st.v.hrRest) });
        toast(`VO2 max ${r1(e)} saved`); sh.close();
      })}">Save result</button></div>`;
  }, { full: true });
  function compute() {
    const T = TESTS[st.method], p = S().profile || {};
    const v = { ...st.v };
    for (const f of T.fields) {
      if (f.unit === 'time') { v.timeSec = parseTime(v[f.k]); if (!(v.timeSec > 0)) return null; }
      else if (f.k === 'hrMax' && !v[f.k]) v.hrMax = 0;
      else { v[f.k] = Number(v[f.k]); if (!(v[f.k] > 0)) return null; }
    }
    if (st.method === 'cooper') v.distM = metric ? v.dist : v.dist * 1609.344;
    const r = T.calc(v, p, currentWeight() || 75, ageOf(p));
    return isFinite(r) ? r : null;
  }
}
function estHTML(e) {
  if (!e || e < 10 || e > 95) return '<div class="muted">Enter your result to see the estimate</div>';
  const c = vo2Category(e);
  return `<div class="muted small">Estimated VO2 max</div><div class="vo2-big">${r1(e)}</div><div class="pill" style="background:${c.color}22;color:${c.color}">${c.label}</div><div class="muted small mt">Fitness age ≈ ${fitnessAge(e)}</div>`;
}
function testHelp(m, metric) {
  return {
    cooper: 'After a 10-min warm-up, run as far as you can in exactly 12 minutes on a track or flat route (use the Cooper workout timer). Enter the distance.',
    mile15: 'Run 1.5 miles (2.41 km) as fast as you can on flat ground. Enter your time.',
    rockport: 'Walk 1 mile (1.61 km) as fast as possible (no running), then immediately take your heart rate.',
    race: 'Use a recent all-out race or time trial (e.g. 5 km = 5). Works best for 1.5–42 km efforts.',
    resting: 'Measure your heart rate lying still right after waking up. Least accurate method, but needs no exercise.',
    watch: 'Enter a value from Apple Watch (Health › Cardio Fitness), Garmin, or a lab test.',
  }[m];
}

// ---------------- HR zones ----------------
function openZones() {
  const p = S().profile || {};
  const st = { max: p.hrMax || '', rest: p.hrRest || '' };
  sheet(sh => `${sheetHead('Heart-rate zones', sh)}<div class="pad">
    <div class="grid2"><label class="field"><span>Max HR (blank = ${r0(208 - 0.7 * ageOf(p))} est.)</span><input class="input" type="number" inputmode="numeric" value="${esc(st.max)}" data-in="${A(el => { st.max = el.value; })}"></label>
    <label class="field"><span>Resting HR (optional)</span><input class="input" type="number" inputmode="numeric" value="${esc(st.rest)}" data-in="${A(el => { st.rest = el.value; })}"></label></div>
    <button class="btn ghost block" data-a="${A(() => { setSingle('profile', { ...S().profile, hrMax: Number(st.max) || null, hrRest: Number(st.rest) || null }); sh.update(); toast('Zones updated'); })}">Update zones</button>
    <div class="mt">${ZONES.map(z => { const [lo, hi] = zoneRange(z.z); return `<div class="zone-row" style="--zc:${z.color}"><b>Z${z.z}</b><span class="grow">${z.name}</span><b>${lo}–${hi}</b><span class="muted small">bpm</span></div>`; }).join('')}</div>
    <p class="muted small mt">${p.hrRest ? 'Using heart-rate reserve (Karvonen) since you set a resting HR.' : 'Add your resting HR for more personal zones.'} VO2 max intervals target zone 5; easy base work lives in zone 2.</p></div>`);
}
