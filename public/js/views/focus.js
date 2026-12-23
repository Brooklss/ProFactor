// Specialization blocks on screen: pick a lagging muscle, see the plan, adjust each workout, follow the week, and read the result.
import { S, list, get, put, add } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox } from '../ui.js';
import { esc, num, today, addDays, dayDiff, parseD, shortDate } from '../util.js';
import { LIBRARY, exInfo, index, activeInjuries, easeFor, blocks, blockOn, blockToClose, strengthSince, muscleStats, setsByMuscle, weeklyHard, muscleColor } from '../lift.js';
import { LENGTHS, MAX_FOCUS, ramp, holdShare, blockSets, lagging } from '../blocks.js';
import { fmtSets, suits } from '../intensity.js';
import { riskOf } from '../injury.js';
import { ageOf } from '../calc.js';
import { routinesOn, hasRoutinePlan } from './week.js';
import { buzz } from '../fx.js';

const rerender = () => window.dispatchEvent(new Event('pf:render'));
const names = f => f.join(' and ');
const low = f => names(f).toLowerCase();
const plural = f => f.length > 1 || /s$/.test(f[0]);
const signed = v => `${v > 0 ? '+' : ''}${num(v, 1)}%`;

// ---------- the week ----------
/** How often a muscle gets trained: sessions a week over the last 4 weeks. */
function perWeek(m) {
  const since = addDays(today(), -27);
  return index().lifts.filter(l => l.date >= since && (l.ex || []).some(e => exInfo(e.n).muscle === m)).length / 4;
}
/** Sets a muscle still has coming in workouts after today, inside this block week. planned: sets in today's workout. */
function later(m, on, planned) {
  if (hasRoutinePlan()) {
    let n = 0;
    for (let d = addDays(today(), 1); d <= on.to; d = addDays(d, 1)) for (const r of routinesOn(parseD(d).getDay())) for (const e of r.ex || []) if (exInfo(e.n).muscle === m) n += e.sets;
    return n;
  }
  const had = index().lifts.filter(l => l.date >= on.from && l.date <= on.to && (l.ex || []).some(e => exInfo(e.n).muscle === m)).length;
  const left = Math.min(Math.round(perWeek(m)) - had - 1, dayDiff(today(), on.to));
  return Math.max(0, left) * (planned || 3);
}
const doneSets = (on, m) => setsByMuscle(on.from, on.to)[m] || 0;

// ---------- each workout ----------
/** Adds sets for the focus muscles and trims the rest. Exercises carry the change in `blk`; the routine itself stays as it is. */
export function applyFocus(ex) {
  const on = blockOn();
  if (!on || !ex.length) return ex;
  const hurt = activeInjuries();
  const plan = ex.map(e => { const i = exInfo(e.n), main = e.sets.filter(x => x.t !== 'w' && x.t !== 'd').length; return { n: e.n, muscle: i.muscle, sets: main, locked: !!(e.fixed || e.inj || !main || riskOf(i, hurt) || easeFor(e.n)) }; });
  const focus = Object.fromEntries(on.b.focus.map(m => [m, { target: on.targets[m], done: doneSets(on, m), later: later(m, on, plan.filter(p => p.muscle === m).reduce((a, p) => a + p.sets, 0)) }]));
  return blockSets(plan, { focus, share: on.b.share ?? 0.5, easy: on.easy }).map((r, i) => {
    if (!r.d) return ex[i];
    const sets = [...ex[i].sets];
    if (r.d > 0) { const like = sets.filter(x => x.t !== 'w' && x.t !== 'd').pop(); for (let k = 0; k < r.d; k++) sets.push({ ...like, tp: undefined, amrap: undefined }); }
    else for (let k = r.d; k < 0; k++) { const at = sets.map(x => x.t !== 'w' && x.t !== 'd').lastIndexOf(true); sets.splice(at, 1 + sets.slice(at + 1).filter(x => x.t === 'd').length); }
    return { ...ex[i], sets, blk: r.d };
  });
}
/** A lift for a muscle this workout doesn't have: one you already do, or a simple one from the library. */
function pickFor(m, L) {
  const used = new Set(L.ex.map(e => e.n.toLowerCase())), hurt = activeInjuries(), since = addDays(today(), -120);
  const ok = n => { const i = exInfo(n); return i.muscle === m && !used.has(n.toLowerCase()) && (i.type === 'wr' || i.type === 'bw') && !riskOf(i, hurt); };
  const light = n => { const f = suits(exInfo(n)); return f.partials || f.drop ? 1 : 0; };
  const mine = [...index().byEx.values()].filter(h => ok(h.name)).map(h => ({ n: h.name, s: h.filter(x => x.date >= since).length + light(h.name) * 3 })).sort((a, b) => b.s - a.s)[0];
  return mine?.n || LIBRARY.filter(e => ok(e.name) && light(e.name))[0]?.name || LIBRARY.find(e => ok(e.name))?.name || null;
}
/** The strip at the top of a running workout. */
export function focusLiveHTML(L, { blank, save }) {
  const on = blockOn(L.start);
  if (!on || L.focusOff) return '';
  const up = L.ex.reduce((a, e) => a + Math.max(0, e.blk || 0), 0), down = L.ex.reduce((a, e) => a + Math.max(0, -(e.blk || 0)), 0), f = on.b.focus;
  const what = on.easy ? 'Easy week: fewer sets today.' : [up ? `${up} more set${up === 1 ? '' : 's'} for ${low(f)}` : '', down ? `${down} fewer ${up ? 'elsewhere' : `set${down === 1 ? '' : 's'} while ${low(f)} come${plural(f) ? '' : 's'} first`}` : ''].filter(Boolean).join(', ');
  const miss = on.easy ? [] : f.filter(m => !L.ex.some(e => exInfo(e.n).muscle === m)).map(m => { const need = on.targets[m] - doneSets(on, m) - later(m, on, 0); return { m, need, n: need >= 2 ? pickFor(m, L) : null }; }).filter(x => x.n);
  if (!what && !miss.length) return '';
  return `<div class="focus-live"><div class="row between gap"><span class="small">${icon('target', 14)} <b>${esc(names(f))} focus, ${on.easy ? 'easy week' : `week ${on.week} of ${on.b.weeks}`}</b>${what ? `<br><span class="muted">${esc(what)}${on.easy ? '' : '.'}</span>` : ''}</span>
      ${up || down ? `<button class="chip mini" data-a="${A(() => { undoFocus(L, blank); save(); toast('Back to your usual sets for today'); })}">Undo</button>` : ''}</div>
    ${miss.map(x => { const k = Math.min(4, Math.max(2, Math.ceil(x.need))); return `<div class="row between gap mt"><span class="small muted">${esc(x.m)}: ${fmtSets(doneSets(on, x.m))} of ${on.targets[x.m]} sets this week</span><button class="chip mini" data-a="${A(() => { L.ex.push({ n: x.n, rest: 90, blkAdd: true, sets: Array.from({ length: k }, () => blank()) }); save(); toast(`Added ${x.n}`); })}">Add ${k} × ${esc(x.n.replace(/ \(.*\)/, ''))}</button></div>`; }).join('')}</div>`;
}
function undoFocus(L, blank) {
  for (const e of L.ex) {
    if (e.blk > 0) for (let k = 0; k < e.blk; k++) { const i = e.sets.map(x => x.t !== 'w' && x.t !== 'd' && !x.done).lastIndexOf(true); if (i >= 0) e.sets.splice(i, 1); }
    if (e.blk < 0) for (let k = e.blk; k < 0; k++) { const like = e.sets.filter(x => x.t !== 'w' && x.t !== 'd').pop(); e.sets.push({ ...blank(), tw: like?.tw, tr: like?.tr }); }
    delete e.blk;
  }
  L.focusOff = true;
}
/** The small line under an exercise whose sets changed. */
export const focusTag = e => (e.blk ? `<div class="muted small inj-was">${e.blk > 0 ? `${e.blk} extra set${e.blk === 1 ? '' : 's'} for your focus` : `${-e.blk} set${e.blk === -1 ? '' : 's'} fewer today`}</div>` : '');

// ---------- Train tab ----------
const bar = (m, done, target) => `<div class="hbar-row"><span class="hl"><i class="zdot" style="background:${muscleColor(m)}"></i>${m}</span><span class="hb"><div style="width:${Math.min(100, done / Math.max(1, target) * 100)}%;--bc:${done >= target ? 'var(--ok)' : 'var(--blue)'}"></div></span><span class="hv" style="width:58px">${fmtSets(done)} / ${target}</span></div>`;
export function focusCardHTML() {
  const over = blockToClose();
  if (over) return `<div class="card inj-card"><div class="card-head"><h3>${icon('target', 18)} ${esc(names(over.focus))} block done</h3></div><div class="muted small">${over.weeks} weeks and an easy one. See what changed.</div>
    <button class="btn block mt" data-a="${A(() => openResults(over.id))}">See results</button></div>`;
  const on = blockOn();
  if (!on) return '';
  const days = dayDiff(today(), on.to);
  return `<button class="card inj-card press" style="width:100%;text-align:left" data-a="${A(() => openBlock(on.b.id))}"><div class="card-head"><h3>${icon('target', 18)} ${esc(names(on.b.focus))} focus</h3><span class="muted small">${on.easy ? 'Easy week' : `Week ${on.week} of ${on.b.weeks}`}</span></div>
    ${on.b.focus.map(m => bar(m, doneSets(on, m), on.targets[m])).join('')}
    <div class="muted small">Hard sets this week, ${days < 1 ? 'last day' : `${days} day${days === 1 ? '' : 's'} left`}. ${on.b.share < 1 ? 'The rest gets fewer sets, enough to hold it.' : 'The rest stays as usual.'}</div></button>`;
}
export const focusRowHTML = () => `<button class="row-btn" data-a="${A(() => { const on = blockOn(); on ? openBlock(on.b.id) : openFocus(); })}">${icon('target', 18)}<span class="grow">Specialization <span class="muted small">bring up a lagging muscle</span></span>${icon('chevR', 16)}</button>`;

/** One bar per week. now: the current week (1-based), or 0. */
const rampHTML = (sets, now = 0) => { const top = Math.max(...sets, 1); return `<div class="ramp">${sets.map((n, i) => `<div class="${i + 1 === now ? 'now' : ''}${i === sets.length - 1 ? ' easy' : ''}"><b>${n}</b><i style="height:${Math.round(n / top * 44) + 4}px"></i><span>${i === sets.length - 1 ? 'Easy' : i + 1}</span></div>`).join('')}</div>`; };

// ---------- the running block ----------
function openBlock(id) {
  sheet(s => {
    const b = get('blocks', id), on = blockOn();
    if (!b || on?.b.id !== id) return `${sheetHead('Specialization', s)}<div class="empty">This block has ended.</div>`;
    const rest = strengthSince(b.start);
    return `${sheetHead(`${names(b.focus)} focus`, s)}<div class="pad">
      <p class="muted" style="margin-top:0">${on.easy ? 'Easy week. Lighter weights and half the sets let the extra work pay off.' : `Week ${on.week} of ${b.weeks}, until ${shortDate(on.to)}. After week ${b.weeks} comes one easy week.`}</p>
      ${b.focus.map(m => { const g = strengthSince(b.start, m); return `<div class="card">${bar(m, doneSets(on, m), on.targets[m])}
        ${rampHTML(ramp(b.base?.[m] || 0, b.weeks), on.week)}
        <div class="muted small">Hard sets a week. You did about ${fmtSets(b.base?.[m] || 0)} before.${g ? ` Strength so far: <b style="color:var(--text)">${signed(g.pct)}</b>.` : ' Strength changes show after two weeks.'}</div></div>`; }).join('')}
      <div class="card"><h3>Everything else</h3><div class="small">${b.share < 1 ? `Gets about ${Math.round(b.share * 100)}% of its usual sets. Keep the weights as heavy as before: heavy sets are what hold muscle.` : 'Stays as you planned it.'}${rest ? ` Overall strength: <b>${signed(rest.pct)}</b>.` : ''}</div></div>
      <ul class="inj-list small muted"><li>Train the focus muscle first, while you’re fresh.</li><li>Extra sets are added when you start a workout. Your routines stay the same.</li><li>From week 2 the last set may get a drop or partials to beat.</li></ul>
      <button class="btn ghost block mt" data-a="${A(async () => { if (await confirmBox('End this block now? Your workouts go back to their usual sets.', { ok: 'End block' })) { s.close(); finishBlock(id, today()); openResults(id); } })}">End block early</button></div>`;
  }, { full: true });
}
/** Close a block and keep its numbers. */
function finishBlock(id, end) {
  const b = get('blocks', id), full = Math.max(1, Math.min(b.weeks, dayDiff(b.start, end) / 7)), upTo = addDays(b.start, Math.round(full * 7) - 1);
  const by = setsByMuscle(b.start, upTo), res = {};
  for (const m of b.focus) res[m] = { sets: Math.round((by[m] || 0) / full * 2) / 2, pct: strengthSince(b.start, m)?.pct ?? null };
  put('blocks', id, { ...b, end, res });
  rerender();
}
function openResults(id) {
  let b = get('blocks', id); if (!b) return;
  if (!b.end) { finishBlock(id, today()); b = get('blocks', id); }
  sheet(s => `${sheetHead('Block results', s)}<div class="pad">
    <p class="muted" style="margin-top:0">${shortDate(b.start)} – ${shortDate(b.end)}</p>
    ${b.focus.map(m => { const r = b.res?.[m] || {}; return `<div class="card"><h3>${m}</h3><div class="stat-grid"><div class="stat"><div class="stat-l">Sets a week</div><div class="stat-v">${fmtSets(b.base?.[m] || 0)}<small> → </small>${fmtSets(r.sets || 0)}</div></div>
      <div class="stat"><div class="stat-l">Strength</div><div class="stat-v">${r.pct == null ? '–' : signed(r.pct)}</div></div></div>${r.pct == null ? '<div class="muted small">Not enough sessions of the same lifts to compare strength.</div>' : ''}</div>`; }).join('')}
    <p class="small">Your workouts are back to their usual sets. Keep a couple of the extra ${esc(low(b.focus))} sets if you recovered well, and give the rest of your body as many weeks before the next block.</p>
    <p class="muted small">Muscle shows slower than strength. Compare photos or a tape measure from before the block.</p>
    <button class="btn block mt" data-a="${A(() => s.close())}">Done</button></div>`);
}

// ---------- start one ----------
export function openFocus() {
  const stats = muscleStats(), rank = lagging(stats), first = index().lifts[0]?.date, known = first && dayDiff(first, today()) >= 21;
  const st = { focus: [], weeks: 6, share: holdShare(ageOf(S().profile || {}) || 30), all: false };
  const half = st.share, past = blocks().filter(b => b.end);
  sheet(s => {
    const shown = st.all ? rank : rank.slice(0, 6), hurt = activeInjuries();
    const flag = r => known && r.score >= 0.75;
    const sore = st.focus.filter(m => LIBRARY.filter(e => e.muscle === m).slice(0, 4).some(e => riskOf(exInfo(e.name), hurt)?.level === 'avoid'));
    const rare = st.focus.filter(m => perWeek(m) < 1.5 && !(hasRoutinePlan() && [0, 1, 2, 3, 4, 5, 6].filter(d => routinesOn(d).some(r => r.ex.some(e => exInfo(e.n).muscle === m))).length >= 2));
    return `${sheetHead('Specialization', s)}<div class="pad">
      <p class="muted" style="margin-top:0">A few weeks of extra sets for one or two muscles that lag behind, while everything else is held. Then an easy week.</p>
      <h3>Which muscle?</h3>
      <p class="muted small" style="margin-top:-4px">${known ? 'Sorted by what looks behind in your log. The mirror knows better.' : 'With a few weeks of workouts logged, the app can point out what’s behind.'}</p>
      <div class="card" style="padding:2px 14px">${shown.map(r => { const on = st.focus.includes(r.m); return `<button class="list-row" style="width:100%" aria-pressed="${on}" data-a="${A(() => {
        if (on) st.focus = st.focus.filter(x => x !== r.m); else if (st.focus.length >= MAX_FOCUS) return toast('Two at most, or nothing is the focus'); else st.focus = [...st.focus, r.m];
        buzz('light'); s.update();
      })}"><span class="check-box${on ? ' on' : ''}">${on ? icon('check', 14) : ''}</span><span class="grow" style="text-align:left"><b>${r.m}</b><br><span class="muted small">${fmtSets(stats[r.m].sets)} sets a week${flag(r) && r.why.length ? ` · ${esc(r.why.filter(w => !/sets/.test(w)).join(', ') || r.why[0])}` : ''}</span></span>${flag(r) ? '<span class="pill" style="color:var(--warn)">Lagging</span>' : ''}</button>`; }).join('')}
        ${st.all ? '' : `<button class="link small" style="padding:12px 0" data-a="${A(() => { st.all = true; s.update(); })}">Show all muscles</button>`}</div>
      <h3 class="mt">How long?</h3>${seg(LENGTHS.map(v => ({ v, label: `${v} weeks` })), st.weeks, v => { st.weeks = v; s.update(); })}
      <h3 class="mt">The rest of your body</h3>${seg([{ v: half, label: half < 0.7 ? 'Half the sets' : 'A quarter fewer' }, { v: 1, label: 'As usual' }], st.share, v => { st.share = v; s.update(); })}
      <p class="muted small">${st.share < 1 ? `Recovery is limited, so the extra sets come from somewhere. ${half < 0.7 ? 'In 20 to 35 year olds, a third of the usual sets was enough to keep muscle for 32 weeks.' : 'Past 60, muscle needs more sets to hold, so less is cut.'}` : 'Only if you recover well and have the time.'}</p>
      ${st.focus.map(m => `<div class="card"><h3>${m}, sets a week</h3>${rampHTML(ramp(stats[m].sets, st.weeks))}<div class="muted small">Now about ${fmtSets(stats[m].sets)}.</div></div>`).join('')}
      ${sore.length ? `<div class="card outline inj-flag">${icon('bandage', 18)}<span class="small">You have an injury that ${esc(low(sore))} exercises load. Let it heal first.</span></div>` : ''}
      ${rare.length ? `<div class="card outline inj-flag">${icon('info', 18)}<span class="small">You train ${esc(low(rare))} about once a week. Put ${rare.length > 1 || plural(rare) ? 'them' : 'it'} on a second day so the extra sets fit. Workouts without ${rare.length > 1 || plural(rare) ? 'them' : 'it'} will offer to add some.</span></div>` : ''}
      ${S().plan?.goal === 'lose' ? `<div class="card outline inj-flag">${icon('info', 18)}<span class="small">You’re losing weight right now, which slows muscle growth. A block pays off more when you maintain or gain.</span></div>` : ''}
      <button class="btn block mt" ${st.focus.length ? '' : 'disabled'} data-a="${A(() => {
        if (!st.focus.length) return;
        add('blocks', { focus: st.focus, weeks: st.weeks, share: st.share, start: today(), base: Object.fromEntries(st.focus.map(m => [m, weeklyHard(m)])) });
        buzz('success'); s.close(); rerender(); toast(`${names(st.focus)} block started`);
      })}">${st.focus.length ? `Start ${esc(low(st.focus))} block` : 'Pick a muscle'}</button>
      ${past.length ? `<h3 class="mt">Past blocks</h3>${past.slice(0, 6).map(b => `<button class="list-row" style="width:100%" data-a="${A(() => openResults(b.id))}"><span class="grow" style="text-align:left"><b>${esc(names(b.focus))}</b><br><span class="muted small">${shortDate(b.start)} – ${shortDate(b.end)}</span></span>${icon('chevR', 16)}</button>`).join('')}` : ''}</div>`;
  }, { full: true });
}
