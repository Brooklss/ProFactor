// Gym tools: plate calculator, 1RM & % table, RPE chart, warm-ups, strength score, bar & plates, programs.
import { S, setSingle, add, getAuth, apiFetch } from '../store.js';
import { voiceSupported, listen } from '../voice.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox, mount } from '../ui.js';
import { buzz, holdScreen, startTrack, seekTrack, pauseTrack, endTrack, cue } from '../fx.js';
import { whenAway } from '../push.js';
import { countCues } from '../cues.js';
import { esc, num, KG_PER_LB, today, addDays } from '../util.js';
import { currentWeight } from '../calc.js';
import { U, fmtLoad, exInfo, history, index, LIBRARY, exerciseMap, setsByMuscle } from '../lift.js';
import {
  gymSettings, platesFor, loadable, PLATE_SETS, PLATE_COLORS, warmups, oneRMs, pctAt, RPE_OPTIONS, repsAtPct,
  dots, dotsLevel, LEVELS, BIG_LIFTS, bestE1RM, levelFor, PROGRAMS, programPos, programWorkout, suggestTMs,
} from '../gym.js';
import { startWorkout, exAva } from './lift.js';

const wu = (u = U()) => u === 'metric' ? 'kg' : 'lb';
const toDisp = (kg, u = U()) => u === 'metric' ? kg : kg / KG_PER_LB;
const toKg = (v, u = U()) => u === 'metric' ? v : v * KG_PER_LB;
const r1 = v => Math.round(v * 10) / 10;
const rerender = () => window.dispatchEvent(new Event('pf:render'));
const numIn = (val, on, ph = '') => `<input class="input" type="number" inputmode="decimal" placeholder="${ph}" value="${val ?? ''}" data-in="${A(el => on(parseFloat(el.value)))}">`;

// Typing re-renders only the results under the inputs, so the phone keyboard stays open.
const outs = new WeakMap();
const outBox = (s, fn) => { outs.set(s, fn); return `<div class="tool-out">${fn()}</div>`; };
const refresh = s => { const el = s.body.querySelector('.tool-out'), fn = outs.get(s); if (el && fn) mount(el, fn); };

export const TOOLS = [
  ['aiwork', 'spark', 'AI workout', 'Tell it your time and equipment'],
  ['plates', 'layers', 'Plate calculator', 'What to load on each side'],
  ['warmup', 'fire', 'Warm-up sets', 'A ramp up to your working weight'],
  ['onerm', 'calc', '1RM & percentages', 'Estimate your max, see % tables'],
  ['rpe', 'chart', 'RPE / RIR chart', 'Effort-based loading'],
  ['strength', 'trophy', 'Strength score', 'DOTS and level per lift'],
  ['programs', 'book', 'Programs', 'PPL, Upper/Lower, 5/3/1, 5×5…'],
  ['bar', 'gear', 'Bar & plates', 'Your gym’s equipment, RPE tracking'],
];
export function openTool(k, arg) {
  ({ plates: openPlates, warmup: openWarmup, onerm: openOneRM, rpe: openRPE, strength: openStrength, programs: openPrograms, bar: openBarSettings, aiwork: openAIWorkout })[k]?.(arg);
}
export function toolsGridHTML() {
  return `<div class="tool-grid">${TOOLS.map(([k, ic, label]) => `<button class="tool-tile" data-a="${A(() => openTool(k))}">${icon(ic, 20)}<span>${label}</span></button>`).join('')}</div>`;
}

// ---------- plate calculator ----------
export function barHTML(p, gs) {
  const big = Math.max(...PLATE_SETS[U()]);
  const plate = w => `<i class="plate" style="--h:${Math.round(38 + 62 * Math.min(1, w / big))}%;--c:${PLATE_COLORS[w] || '#aaa'}" title="${w}"><b>${w}</b></i>`;
  return `<div class="barbell"><span class="bar-end"></span><span class="sleeve">${p.side.map(plate).join('')}</span><span class="bar-mid">${gs.bar} ${wu()}</span><span class="sleeve r">${[...p.side].reverse().map(plate).join('')}</span><span class="bar-end"></span></div>`;
}
export function openPlates(initKg) {
  const u = U(), gs = gymSettings(u);
  const st = { t: initKg ? r1(toDisp(initKg, u)) : (u === 'metric' ? 100 : 225) };
  const step = Math.min(...gs.plates) * 2;
  const result = s => { const p = platesFor(st.t || 0, gs);
    const close = !p.exact && st.t > gs.bar ? loadable(st.t, gs) : null;
    return `${barHTML(p, gs)}
      <div class="card pad center">${p.under ? `<b>Less than the bar (${gs.bar} ${wu(u)})</b>` : p.side.length ? `<div class="muted small">Each side</div><div class="big-num">${p.side.join(' + ')}</div>` : `<b>Just the bar</b>`}
        ${close != null ? `<div class="small mt" style="color:var(--warn)">Can’t make exactly ${st.t}. Closest: <button class="link" data-a="${A(() => { st.t = close; s.update(); })}">${close} ${wu(u)}</button></div>` : ''}</div>`; };
  sheet(s => `${sheetHead('Plate calculator', s)}<div class="pad">
      <div class="row" style="gap:8px;align-items:end"><button class="btn ghost" data-a="${A(() => { st.t = Math.max(gs.bar, r1((st.t || 0) - step)); s.update(); })}">−${step}</button>
        <label class="field grow" style="margin:0"><span>Total weight (${wu(u)})</span>${numIn(st.t, v => { st.t = v; refresh(s); })}</label>
        <button class="btn ghost" data-a="${A(() => { st.t = r1((st.t || 0) + step); s.update(); })}">+${step}</button></div>
      ${outBox(s, () => result(s))}
      <p class="muted tiny">Bar ${gs.bar} ${wu(u)} · plates ${gs.plates.join(', ')}. <button class="link tiny" data-a="${A(() => { s.close(); openBarSettings(); })}">Change</button></p>
    </div>`);
}

// ---------- warm-ups ----------
export function openWarmup(arg = {}) {
  const u = U();
  const st = { w: arg.kg ? r1(toDisp(arg.kg, u)) : '', n: arg.name || 'Squat (Barbell)' };
  const gs = gymSettings(u);
  const isBar = () => ['Barbell', 'Smith'].includes(exInfo(st.n).equip);
  const result = () => { const sets = st.w > 0 ? warmups(toKg(st.w, u), st.n) : [], barbell = isBar();
    return sets.length ? `<div class="card mt">${sets.map((x, i) => { const d = r1(toDisp(x.w, u)); const p = barbell ? platesFor(d, gs) : null;
        return `<div class="row between" style="padding:8px 0;${i ? 'border-top:1px solid var(--line)' : ''}"><span><b>${d} ${wu(u)}</b> × ${x.r}</span><span class="muted small">${p ? (p.side.length ? p.side.join(' + ') + ' a side' : 'empty bar') : ''}</span></div>`; }).join('')}
        <div class="row between" style="padding:8px 0;border-top:1px solid var(--line)"><span><b>${st.w} ${wu(u)}</b> working sets</span>${icon('dumbbell', 16)}</div></div>` : '<div class="empty">Enter your working weight.</div>'; };
  sheet(s => { const barbell = isBar();
    return `${sheetHead('Warm-up sets', s)}<div class="pad">
      <label class="field"><span>Working weight (${wu(u)})</span>${numIn(st.w, v => { st.w = v; refresh(s); }, u === 'metric' ? '100' : '225')}</label>
      ${seg([{ v: 'Squat (Barbell)', label: 'Barbell' }, { v: 'Bench Press (Dumbbell)', label: 'Dumbbell' }, { v: 'Leg Press (Machine)', label: 'Machine' }], barbell ? 'Squat (Barbell)' : exInfo(st.n).equip === 'Dumbbell' ? 'Bench Press (Dumbbell)' : 'Leg Press (Machine)', v => { st.n = v; s.update(); }, 'mini')}
      ${outBox(s, result)}
      <p class="muted tiny">Tip: in a workout, open an exercise’s ••• menu and tap “Add warm-up sets” to drop these straight in.</p></div>`;
  });
}

// ---------- 1RM ----------
export function openOneRM(arg = {}) {
  const u = U();
  const st = { w: '', r: 5 };
  if (arg.name) { const b = history(arg.name).reduce((m, h) => h.best > m.best ? h : m, { best: 0 }); if (b.bestSet) { st.w = r1(toDisp(b.bestSet.w, u)); st.r = b.bestSet.r; } }
  const tops = [...index().byEx.values()].filter(a => a.rec.best > 0).sort((a, b) => b.length - a.length).slice(0, 8);
  const result = () => { const f = oneRMs(st.w, st.r);
    return f ? `<div class="card pad center"><div class="muted small">Estimated 1RM</div><div class="big-num">${r1(f.avg)} <small>${wu(u)}</small></div>
        <div class="muted tiny">Epley ${r1(f.epley)} · Brzycki ${r1(f.brzycki)} · Lombardi ${r1(f.lombardi)}</div>${st.r > 12 ? '<div class="tiny" style="color:var(--warn)">Estimates get rough above 12 reps.</div>' : ''}</div>
      <table class="tbl"><thead><tr><th>%</th><th>Weight</th><th>≈ Reps</th></tr></thead><tbody>
        ${[100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50].map(p => `<tr><td>${p}%</td><td><b>${r1(f.avg * p / 100)}</b> ${wu(u)}</td><td>${repsAtPct(p)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Enter a set you did to estimate your max.</div>'; };
  sheet(s => {
    return `${sheetHead('1RM calculator', s)}<div class="pad">
      ${tops.length ? `<div class="chip-row" style="margin-bottom:8px">${tops.map(a => `<button class="chip" data-a="${A(() => { const b = a.reduce((m, h) => h.best > m.best ? h : m, { best: 0 }); st.w = r1(toDisp(b.bestSet.w, u)); st.r = b.bestSet.r; s.update(); })}">${esc(a.name.replace(/ \(.*\)/, ''))}</button>`).join('')}</div>` : ''}
      <div class="grid2"><label class="field"><span>Weight (${wu(u)})</span>${numIn(st.w, v => { st.w = v; refresh(s); })}</label>
        <label class="field"><span>Reps</span>${numIn(st.r, v => { st.r = Math.round(v); refresh(s); })}</label></div>
      ${outBox(s, result)}
    </div>`;
  }, { full: true });
}

// ---------- RPE chart ----------
export function openRPE() {
  const u = U();
  const st = { max: '' };
  sheet(s => `${sheetHead('RPE / RIR chart', s)}<div class="pad">
    <p class="muted small" style="margin-top:0">RPE 10 = nothing left, 9 = 1 rep in reserve (RIR), 8 = 2 left, and so on. Enter your 1RM to see weights instead of %.</p>
    <label class="field"><span>Your 1RM (${wu(u)}, optional)</span>${numIn(st.max, v => { st.max = v; refresh(s); })}</label>
    ${outBox(s, () => `<div style="overflow-x:auto"><table class="tbl rpe-tbl"><thead><tr><th>Reps</th>${[10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6].map(r => `<th>@${r}</th>`).join('')}</tr></thead><tbody>
      ${Array.from({ length: 12 }, (_, i) => i + 1).map(rep => `<tr><td><b>${rep}</b></td>${[10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6].map(rpe => { const p = pctAt(rep, rpe); return `<td>${st.max > 0 ? Math.round(st.max * p / 100) : p.toFixed(1).replace(/\.0$/, '') + '%'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`)}
    <p class="muted tiny">Turn on RPE logging in Bar &amp; plates to rate every set during a workout.</p></div>`, { full: true });
}

// ---------- strength score ----------
export function openStrength() {
  const u = U(), p = S().profile || {};
  const sex = p.sex === 'female' ? 'female' : 'male';
  const bw = currentWeight() || p.weightKg || 0;
  const lifts = BIG_LIFTS.map(b => ({ ...b, ...bestE1RM(b.names) }));
  const sq = lifts.find(l => l.key === 'squat').kg, be = lifts.find(l => l.key === 'bench').kg, dl = lifts.find(l => l.key === 'deadlift').kg;
  const total = sq + be + dl;
  const d = total && bw ? dots(total, bw, sex) : 0;
  sheet(s => `${sheetHead('Strength score', s)}<div class="pad">
    <div class="card pad center"><div class="muted small">DOTS score (squat + bench + deadlift)</div>
      <div class="big-num">${d ? Math.round(d) : '–'}</div>
      ${d ? `<div class="pill solid" style="display:inline-block">${LEVELS[dotsLevel(d)]}</div><div class="muted tiny mt">Total ${r1(toDisp(total, u))} ${wu(u)} at ${r1(toDisp(bw, u))} ${wu(u)} body weight</div>`
        : `<div class="muted small">${!bw ? 'Log your weight first.' : 'Log squat, bench press and deadlift to get a score.'}</div>`}</div>
    <div class="section-label">By lift <span class="muted tiny">best estimated 1RM</span></div>
    ${lifts.map(l => { const lv = levelFor(l.key, l.kg, bw, sex);
      return `<div class="card pad"><div class="row between"><b>${l.label}</b><span>${l.kg ? `${r1(toDisp(l.kg, u))} ${wu(u)}` : '<span class="muted small">no data</span>'}</span></div>
        ${lv ? `<div class="row between small mt"><span>${lv.below ? 'Below beginner' : LEVELS[lv.level]} · ${lv.ratio.toFixed(2)}× body weight</span><span class="muted">${lv.next ? `next: ${r1(toDisp(lv.next, u))} ${wu(u)}` : 'top level'}</span></div>
          <div class="lvl-bar">${LEVELS.map((_, i) => `<i class="${i < lv.level || (i === lv.level && !lv.below) ? 'on' : ''}"></i>`).join('')}</div>` : ''}</div>`; }).join('')}
    <p class="muted tiny">DOTS compares lifters of different body weights. Levels are a rough guide from common strength standards for ${sex === 'female' ? 'women' : 'men'}, not a competition ranking.</p></div>`, { full: true });
}

// ---------- bar & plates ----------
export function openBarSettings() {
  const u = U();
  const save = patch => { const g = S().settings.gym || {}; setSingle('settings', { ...S().settings, gym: { ...g, ...patch } }); };
  const saveU = patch => { const g = S().settings.gym || {}; save({ [u]: { ...(g[u] || {}), ...patch } }); };
  const all = u === 'metric' ? [25, 20, 15, 10, 5, 2.5, 1.25, 0.5] : [55, 45, 35, 25, 10, 5, 2.5, 1.25];
  sheet(s => {
    const gs = gymSettings(u);
    return `${sheetHead('Bar & plates', s)}<div class="pad">
      <label class="field"><span>Bar weight (${wu(u)})</span>${seg((u === 'metric' ? [20, 15, 10] : [45, 35, 25, 15]).map(v => ({ v, label: String(v) })), gs.bar, v => { saveU({ bar: v }); s.update(); }, 'mini')}</label>
      <div class="field"><span>Plates your gym has (${wu(u)})</span><div class="chip-row">${all.map(p => `<button class="chip ${gs.plates.includes(p) ? 'on' : ''}" data-a="${A(() => { const cur = gymSettings(u).plates; const next = cur.includes(p) ? cur.filter(x => x !== p) : [...cur, p].sort((a, b) => b - a); if (!next.length) return toast('Keep at least one plate'); saveU({ plates: next }); s.update(); })}">${p}</button>`).join('')}</div></div>
      <div class="section-label">Logging</div>
      <div class="row-btn">${icon('chart', 18)}<span class="grow">Rate each set (RPE / RIR)<div class="muted tiny">Adds an RPE column to every exercise. You can also turn it on per exercise.</div></span><input type="checkbox" class="toggle" ${gs.rpe ? 'checked' : ''} data-ch="${A(el => save({ rpe: el.checked }))}"></div>
      <div class="row-btn">${icon('bolt', 18)}<span class="grow">Suggest drops and partials<div class="muted tiny">Ways to go past failure on the last set, when they’d help.</div></span><input type="checkbox" class="toggle" ${gs.push ? 'checked' : ''} data-ch="${A(el => save({ push: el.checked }))}"></div>
    </div>`;
  });
}

// ---------- programs ----------
const prog = () => S().liftProgram?.key && PROGRAMS[S().liftProgram.key] ? S().liftProgram : null;
const setRx = (st, u) => {
  const ws = st.map(x => x.tw ? r1(toDisp(x.tw, u)) : null);
  const reps = st.map(x => `${x.tr}${x.amrap ? '+' : ''}`);
  const same = ws.every(w => w === ws[0]) && reps.every(r => r === reps[0]);
  return same ? `${st.length}×${reps[0]}${ws[0] ? ` @ ${ws[0]}` : ''}` : st.map((x, i) => `${reps[i]}${ws[i] ? '@' + ws[i] : ''}`).join(', ');
};
/** "Next workout" card on the Lift tab. */
export function programCardHTML() {
  const p = prog();
  if (!p) return `<button class="banner subtle mt" data-a="${A(openPrograms)}">${icon('book', 20)}<div class="grow"><b>Follow a program</b><div class="small">PPL, Upper/Lower, 5/3/1, 5×5 with auto progression &amp; deloads</div></div>${icon('chevR', 18)}</button>`;
  const u = U();
  const wk = programWorkout(p), pos = wk.pos;
  if (pos.finished) return `<div class="card"><div class="card-head"><h3>${esc(pos.def.name)}</h3></div><p class="small">🎉 You finished all ${pos.total} weeks. Start it again with your new weights or pick another program.</p>
    <div class="row gap"><button class="btn grow" data-a="${A(() => { setSingle('liftProgram', { ...p, done: 0, startedAt: Date.now(), tm: p.key === 'w531' ? suggestTMs() : p.tm }); rerender(); })}">Run it again</button><button class="btn ghost grow" data-a="${A(openPrograms)}">Other programs</button></div></div>`;
  return `<div class="card prog-card"><div class="card-head"><h3>Next: ${esc(wk.day.name)}</h3><button class="icon-btn" data-a="${A(programMenu)}" aria-label="Program options">${icon('dots')}</button></div>
    <div class="muted small">${esc(pos.def.name)} · week ${pos.week} of ${pos.total}${pos.waveWeek ? ` · ${['5s', '3s', '5/3/1', 'deload'][pos.waveWeek - 1]} week` : ''}${pos.deload ? ' · <b style="color:var(--warn)">Deload</b>' : ''}</div>
    <div class="prog-ex">${wk.ex.map(e => `<div class="row between"><span>${esc(e.n.replace(/ \(.*\)/, ''))}</span><span class="muted small">${setRx(e.sets, u)}</span></div>`).join('')}</div>
    ${pos.deload ? '<p class="tiny muted">Deload: fewer sets and lighter weight this week so you recover and come back stronger.</p>' : ''}
    <button class="btn block mt" data-a="${A(() => startProgramWorkout())}">Start ${esc(wk.day.name)}</button></div>`;
}
export function startProgramWorkout() {
  const p = prog(); if (!p) return;
  const wk = programWorkout(p);
  startWorkout({ program: { key: p.key, done: p.done || 0, title: wk.title, ex: wk.ex } });
}
/** Called when a program workout is finished. */
export function advanceProgram(done) {
  const p = prog(); if (!p) return;
  if ((p.done || 0) !== done) return; // already advanced (e.g. finished twice)
  const next = { ...p, done: done + 1, lastAt: Date.now() };
  next.nextTitle = programWorkout(next).day.name;
  setSingle('liftProgram', next);
}
function programMenu() {
  const p = prog(); if (!p) return;
  sheet(s => `${sheetHead(PROGRAMS[p.key].name, s)}<div class="pad menu">
    <button class="row-btn" data-a="${A(() => { s.close(); openProgramView(); })}">${icon('list', 18)} See every day</button>
    <button class="row-btn" data-a="${A(() => { advanceProgram(p.done || 0); s.close(); rerender(); toast('Skipped to the next day'); })}">${icon('skip', 18)} Skip this day</button>
    ${p.done ? `<button class="row-btn" data-a="${A(() => { setSingle('liftProgram', { ...p, done: p.done - 1 }); s.close(); rerender(); })}">${icon('back', 18)} Go back one day</button>` : ''}
    <button class="row-btn" data-a="${A(() => { s.close(); openProgramSetup(p.key, p); })}">${icon('edit', 18)} Settings${p.key === 'w531' ? ' & training maxes' : ''}</button>
    <button class="row-btn danger-text" data-a="${A(async () => { if (await confirmBox('Stop following this program? Your workout history stays.', { ok: 'Stop', danger: true })) { setSingle('liftProgram', null); s.close(); rerender(); } })}">${icon('x', 18)} Stop program</button></div>`);
}
function openProgramView() {
  const p = prog(), u = U(), def = PROGRAMS[p.key];
  sheet(s => `${sheetHead(def.name, s)}<div class="pad">${def.days.map((d, i) => {
    const wk = programWorkout({ ...p, done: Math.floor((p.done || 0) / def.days.length) * def.days.length + i });
    return `<div class="card"><h3 style="margin:0 0 6px">${esc(d.name)}</h3>${wk.ex.map(e => `<div class="row between small" style="padding:3px 0"><span>${esc(e.n)}</span><span class="muted">${setRx(e.sets, u)}</span></div>`).join('')}</div>`;
  }).join('')}</div>`, { full: true });
}
export function openPrograms() {
  const cur = prog();
  sheet(s => `${sheetHead('Programs', s)}<div class="pad">
    <p class="muted small" style="margin-top:0">Pick a plan and the app tells you what to do each session: the exercises, sets, reps and weights, adding weight when you earn it and scheduling deload weeks.</p>
    ${Object.entries(PROGRAMS).map(([k, d]) => `<div class="card"><div class="row between"><h3 style="margin:0">${esc(d.name)}</h3>${cur?.key === k ? '<span class="pill solid">Active</span>' : ''}</div>
      <div class="muted tiny">${d.perWeek.join(' or ')} days/week · ${d.weeks} weeks${d.deload ? ` · deload every ${d.deload}${d.kind === '531' ? 'th week of the wave' : ' weeks'}` : ''}</div>
      <p class="small">${esc(d.desc)}</p>
      <div class="routine-ex">${d.days.map(x => esc(x.name)).join(' · ')}</div>
      <button class="btn ${cur?.key === k ? 'ghost' : ''} block mt" data-a="${A(() => { s.close(); openProgramSetup(k, cur?.key === k ? cur : null); })}">${cur?.key === k ? 'Settings' : 'Set up'}</button></div>`).join('')}
  </div>`, { full: true });
}
function openProgramSetup(key, existing) {
  const def = PROGRAMS[key], u = U();
  const st = { perWeek: existing?.perWeek || def.perWeek[0], weeks: existing?.weeks || def.weeks, deload: existing?.deload ?? def.deload, tm: { ...(existing?.tm || (key === 'w531' ? suggestTMs() : {})) } };
  sheet(s => `${sheetHead(def.name, s)}<div class="pad">
    ${def.perWeek.length > 1 ? `<label class="field"><span>Days per week</span>${seg(def.perWeek.map(v => ({ v, label: String(v) })), st.perWeek, v => { st.perWeek = v; s.update(); }, 'mini')}</label>` : ''}
    <label class="field"><span>Length: ${st.weeks} weeks</span><input type="range" min="4" max="24" step="1" value="${st.weeks}" data-ch="${A(el => { st.weeks = +el.value; s.update(); })}"></label>
    ${def.kind === 'dp' ? `<label class="field"><span>Deload week</span>${seg([{ v: 0, label: 'Never' }, { v: 4, label: 'Every 4th' }, { v: 6, label: 'Every 6th' }, { v: 8, label: 'Every 8th' }], st.deload, v => { st.deload = v; s.update(); }, 'mini')}</label>` : ''}
    ${key === 'w531' ? `<div class="section-label">Training maxes (${wu(u)})</div><p class="muted tiny" style="margin-top:0">90% of your true 1RM. Filled in from your history where possible. Goes up by ${u === 'metric' ? '2.5 / 5 kg' : '5 / 10 lb'} every wave.</p>
      ${def.days.map(d => `<label class="field"><span>${esc(d.main)}</span>${numIn(st.tm[d.main] ? r1(toDisp(st.tm[d.main], u)) : '', v => { st.tm[d.main] = v > 0 ? toKg(v, u) : 0; })}</label>`).join('')}` : ''}
    <button class="btn block mt" data-a="${A(() => {
      if (key === 'w531' && def.days.some(d => !(st.tm[d.main] > 0))) return toast('Enter a training max for each lift');
      const base = existing && existing.key === key ? existing : { key, done: 0, startedAt: Date.now() };
      const next = { ...base, name: def.name, perWeek: st.perWeek, weeks: st.weeks, deload: st.deload, tm: st.tm };
      next.nextTitle = programWorkout(next).day.name;
      setSingle('liftProgram', next); s.close(); rerender(); toast(existing ? 'Program updated' : `${def.name} started`);
    })}">${existing ? 'Save' : 'Start program'}</button></div>`, { full: true });
}

// ---------- countdown for timed sets ----------
let counting = null; // the countdown on screen
whenAway(() => (counting && !counting.st.paused ? [{ at: counting.st.end, title: 'Time’s up', body: counting.title, url: '/#lift', now: counting.title }] : []));
export function openCountdown(sec, { title = 'Timer', onDone } = {}) {
  // five seconds to put the phone down and get into position, then it starts by itself
  const st = { ready: Date.now() + 5000, end: Date.now() + 5000 + sec * 1000, total: sec, paused: 0, last: 0 };
  let t = null;
  holdScreen('count', true); counting = { st, title };
  const play = ready => startTrack('count', countCues(sec, ready), ready + sec + 1.3, { title, text: `${sec} seconds` });
  play(5);
  const begin = early => { const now = Date.now(); st.ready = 0; st.end = now + st.total * 1000; st.last = 0; if (early) play(0); cue('count', 'go'); buzz('medium'); s.update(); };
  const remain = () => Math.max(0, (st.paused ? st.end - st.paused : st.end - Date.now()) / 1000);
  const s = sheet(s => { const r = Math.ceil(remain());
    if (st.ready) return `${sheetHead(title, s)}<div class="pad center">
      <div class="count-ring" style="--p:0"><span class="count-n">${Math.max(1, Math.ceil((st.ready - Date.now()) / 1000))}</span><small>get ready</small></div>
      <button class="btn block mt" data-a="${A(() => begin(true))}">Start now</button></div>`;
    return `${sheetHead(title, s)}<div class="pad center">
      <div class="count-ring" style="--p:${(1 - remain() / st.total) * 100}"><span class="count-n">${r}</span><small>seconds</small></div>
      <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => { if (st.paused) { st.end += Date.now() - st.paused; st.paused = 0; play(0); seekTrack('count', st.total - remain()); } else { st.paused = Date.now(); pauseTrack('count'); } s.update(); })}">${st.paused ? 'Resume' : 'Pause'}</button>
        <button class="btn grow" data-a="${A(() => { const done = Math.round(st.total - remain()); clearInterval(t); s.close(); onDone?.(Math.max(1, done)); })}">Done</button></div></div>`; },
    { onClose: () => { clearInterval(t); counting = null; endTrack('count'); holdScreen('count', false); } });
  t = setInterval(() => {
    if (s.closed) return clearInterval(t);
    if (st.ready) {
      const g = Math.ceil((st.ready - Date.now()) / 1000);
      if (g <= 0) return begin();
      const el = s.body.querySelector('.count-n'); if (el) el.textContent = g;
      if (g <= 3 && st.last !== g) { st.last = g; cue('count', 'tick'); buzz('light'); }
      return;
    }
    const r = Math.ceil(remain());
    const ring = s.body.querySelector('.count-ring'); if (ring) { ring.style.setProperty('--p', (1 - remain() / st.total) * 100); ring.querySelector('.count-n').textContent = r; }
    if (!st.paused && !st.half && st.total >= 40 && remain() <= st.total / 2) { st.half = true; cue('count', 'half'); }
    if (!st.paused && !st.soon && st.total >= 25 && r <= 10 && r > 6) { st.soon = true; cue('count', 'soon'); }
    if (r <= 3 && r > 0 && st.last !== r && !st.paused) { st.last = r; cue('count', 'tick'); buzz('light'); }
    if (r <= 0 && !st.paused) { clearInterval(t); cue('count', 'time'); buzz('success'); s.close(); onDone?.(st.total); }
  }, 200);
}

// ---------- AI workout builder ----------
const norm = n => String(n).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Map an AI-written exercise name onto the library (exact, then best word overlap). */
export function matchExercise(n) {
  const m = exerciseMap(), k = norm(n);
  if (m.has(k)) return m.get(k).name;
  const words = new Set(k.split(' ').filter(w => w.length > 2));
  let best = null, score = 0;
  for (const e of m.values()) {
    const ew = norm(e.name).split(' ').filter(w => w.length > 2);
    if (!ew.length) continue;
    const hit = ew.filter(w => words.has(w)).length;
    const sc = hit / Math.max(words.size, ew.length) + (e.builtin ? 0.05 : 0);
    if (sc > score) { score = sc; best = e.name; }
  }
  return score >= 0.6 ? best : n;
}
const EQUIP = {
  gym: { label: 'Full gym', eq: null, text: 'full commercial gym' },
  db: { label: 'Dumbbells', eq: ['Dumbbell', 'Bodyweight'], text: 'dumbbells and a bench only' },
  home: { label: 'Home', eq: ['Dumbbell', 'Bodyweight', 'Band', 'Kettlebell'], text: 'home: dumbbells, kettlebell, resistance bands' },
  bw: { label: 'No equipment', eq: ['Bodyweight'], text: 'bodyweight only, no equipment' },
};
export function openAIWorkout() {
  const cfgAI = (() => { try { return !!JSON.parse(localStorage.getItem('pf:cfg') || '{}').ai; } catch { return false; } })();
  const st = { text: '', minutes: 45, equip: 'gym', busy: false, res: null, listening: false };
  const gen = async s => {
    if (!navigator.onLine) return toast('Needs internet');
    st.busy = true; s.update();
    const eq = EQUIP[st.equip];
    const names = LIBRARY.filter(e => !eq.eq || eq.eq.includes(e.equip)).filter(e => e.muscle !== 'Cardio').map(e => e.name);
    const recentSets = setsByMuscle(addDays(today(), -2));
    const recent = Object.entries(recentSets).filter(([, n]) => n >= 6).map(([m]) => m).join(', ');
    try {
      const r = await apiFetch('/api/ai/workout', { method: 'POST', body: { text: st.text, minutes: st.minutes, equipment: eq.text, names, recent, level: index().lifts.length > 40 ? 'intermediate' : 'beginner' } });
      st.res = { ...r, ex: r.ex.map(e => ({ ...e, n: matchExercise(e.n) })) };
    } catch (e) { toast(e.message); }
    st.busy = false; s.update();
  };
  sheet(s => {
    if (!cfgAI || !getAuth()) return `${sheetHead('AI workout', s)}<div class="pad"><div class="empty">${!getAuth() ? 'Sign in (Friends tab) to use the AI workout builder.' : 'AI is off on this server.'}</div></div>`;
    const r = st.res;
    return `${sheetHead('AI workout', s)}<div class="pad">
      <div class="voice-row"><textarea class="input grow aiw-text" rows="2" placeholder="e.g. “chest and back, I’m a bit sore in the legs” or “quick pump before work”" data-in="${A(el => { st.text = el.value; })}">${esc(st.text)}</textarea>
        <button class="icon-btn filled mic-btn ${st.listening ? 'on' : ''}" aria-label="Speak" data-a="${A(() => {
          if (!voiceSupported()) { s.body.querySelector('.aiw-text')?.focus(); return toast('Tap the 🎤 key on your keyboard'); }
          st.listening = true; s.update();
          listen({ onText: t => { st.text = t; const ta = s.body.querySelector('.aiw-text'); if (ta) ta.value = t; }, onEnd: () => { st.listening = false; s.update(); }, onError: e => { st.listening = false; s.update(); toast(e.message); } });
        })}">${icon('mic', 20)}</button></div>
      <label class="field"><span>Time</span>${seg([30, 45, 60, 75, 90].map(v => ({ v, label: v + 'm' })), st.minutes, v => { st.minutes = v; s.update(); }, 'mini')}</label>
      <label class="field"><span>Equipment</span>${seg(Object.entries(EQUIP).map(([v, e]) => ({ v, label: e.label })), st.equip, v => { st.equip = v; s.update(); }, 'mini')}</label>
      <button class="btn block" ${st.busy ? 'disabled' : ''} data-a="${A(() => gen(s))}">${st.busy ? '<span class="spinner"></span> Building your workout…' : `${icon('spark', 16)} ${r ? 'Make another' : 'Build workout'}`}</button>
      ${r ? `<div class="card mt"><h3 style="margin:0">${esc(r.title)}</h3>${r.notes ? `<p class="muted small" style="margin:4px 0 8px">${esc(r.notes)}</p>` : ''}
        ${r.ex.map((e, i) => `<div class="row" style="gap:10px;align-items:center;padding:7px 0;${i ? 'border-top:1px solid var(--line)' : ''}">${exAva(e.n)}<div class="grow"><b style="font-size:14.5px">${esc(e.n)}</b><div class="muted small">${e.sets} × ${e.lo === e.hi ? e.lo : e.lo + '–' + e.hi}${exInfo(e.n).type === 'dur' ? ' s' : ''} · rest ${e.rest}s</div></div>
          <button class="icon-btn" aria-label="Remove" data-a="${A(() => { r.ex.splice(i, 1); s.update(); })}">${icon('x', 16)}</button></div>`).join('')}
        <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => { add('routines', { name: r.title, ex: r.ex.map(e => ({ ...e })) }); toast('Saved to your routines'); })}">${icon('list', 16)} Save routine</button>
          <button class="btn go grow" data-a="${A(() => { s.close(); startWorkout({ routine: { name: r.title, ex: r.ex } }); })}">${icon('play', 16)} Start</button></div></div>` : ''}
    </div>`;
  }, { full: true });
}
