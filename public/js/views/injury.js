// Injury mode screens: mark what hurts, swap or lighten those lifts when a workout starts, rate pain while training, ease back in.
import { list, add, put, del, get } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox } from '../ui.js';
import { esc, today, dayDiff, shortDate, wUnit } from '../util.js';
import { LIBRARY, exInfo, index, injuries, activeInjuries, easeFor, easingLifts, suggest, fmtLoad, U } from '../lift.js';
import { AREAS, MOVES, SEVERITY, injuryName, movesOf, riskOf, swapsFor, kindOf, painAdvice, easeSteps } from '../injury.js';
import { buzz } from '../fx.js';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const rerender = () => window.dispatchEvent(new Event('pf:render'));
const pct = x => `${Math.round(x * 100)}%`;
const RED_FLAGS = 'See a doctor before training it if you felt a pop, it’s very swollen or out of shape, it’s numb or tingling, or it can’t take your weight.';

// ---------- mark / edit / heal ----------
/** The injury sheet. id: open that one for editing. exercise: opened from a lift that hurts, so its movements are offered first. */
export function openInjury({ id, exercise, onDone } = {}) {
  const from = id && get('injuries', id), hit = exercise ? movesOf(exInfo(exercise)) : null;
  const blank = () => ({ area: null, side: 'right', sev: 'moderate', moves: [], start: today() });
  const st = { step: from || exercise || !injuries().length ? 'edit' : 'list', id: from?.id || null, d: from ? { ...blank(), ...from, moves: [...(from.moves || [])] } : blank() };
  return sheet(sh => (st.step === 'list' ? listHTML(sh, st, blank, onDone) : editHTML(sh, st, hit, onDone)), { full: true });
}
function listHTML(sh, st, blank, onDone) {
  const all = injuries(), open = all.filter(i => !i.end), past = all.filter(i => i.end);
  const edit = i => { st.id = i.id; st.d = { ...blank(), ...i, moves: [...(i.moves || [])] }; st.step = 'edit'; sh.update(); };
  const refresh = () => { sh.update(); rerender(); onDone?.(); };
  return `${sheetHead('Injuries', sh)}<div class="pad">
    ${open.map(i => `<div class="card"><div class="row between"><h3 style="margin:0">${esc(cap(injuryName(i)))}</h3><span class="pill">${SEVERITY[i.sev]?.label || ''}</span></div>
      <div class="muted small">Since ${shortDate(i.start)}${i.sev !== 'severe' && i.moves?.length ? ` · ${esc(i.moves.map(m => MOVES[m]).filter(Boolean).join(', '))}` : ''}</div>
      <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => edit(i))}">Update</button><button class="btn grow" data-a="${A(() => openHeal(i, refresh))}">It’s better</button></div></div>`).join('')}
    ${open.length ? '' : '<p class="muted">Nothing marked right now. If something hurts, add it and your workouts will change around it.</p>'}
    <button class="btn ${open.length ? 'ghost ' : ''}block mt" data-a="${A(() => { st.id = null; st.d = blank(); st.step = 'edit'; sh.update(); })}">${icon('plus', 16)} Add an injury</button>
    ${past.length ? `<h3 class="mt">Past</h3>${past.map(i => `<div class="list-row"><span class="grow"><b>${esc(cap(injuryName(i)))}</b><br><span class="muted small">${shortDate(i.start)} – ${shortDate(i.end)}</span></span>
      <button class="chip" data-a="${A(() => { st.id = null; st.d = { ...blank(), area: i.area, side: i.side || 'right', sev: i.sev, moves: [...(i.moves || [])] }; st.step = 'edit'; sh.update(); })}">It’s back</button>
      <button class="icon-btn" aria-label="Remove" data-a="${A(async () => { if (await confirmBox(`Remove “${cap(injuryName(i))}” from your history? The weeks it paused will count as missed in your gym streak.`, { ok: 'Remove', danger: true })) { del('injuries', i.id); refresh(); } })}">${icon('trash', 16)}</button></div>`).join('')}` : ''}
  </div>`;
}
/** Your routine lifts that an injury would change. */
function affected(d) {
  const names = [...new Set(list('routines').flatMap(r => (r.ex || []).map(e => e.n)))];
  return names.filter(n => riskOf(exInfo(n), [d])?.level === 'avoid');
}
function editHTML(sh, st, hit, onDone) {
  const d = st.d, area = AREAS[d.area];
  // opened from an exercise: areas it loads come first
  const keys = Object.keys(AREAS), order = hit ? [...keys.filter(k => AREAS[k].moves.some(m => hit.has(m))), ...keys.filter(k => !AREAS[k].moves.some(m => hit.has(m)))] : keys;
  const ready = area && (d.sev === 'severe' || d.moves.length), names = ready ? affected(d) : [];
  return `${sheetHead(st.id ? 'Update injury' : 'What hurts?', sh)}<div class="pad">
    <div class="chip-row">${order.map(k => `<button class="chip ${d.area === k ? 'on' : ''}" data-a="${A(() => { d.area = k; d.moves = hit ? AREAS[k].moves.filter(m => hit.has(m)) : []; sh.update(); })}">${AREAS[k].label}</button>`).join('')}</div>
    ${area?.sided ? seg([{ v: 'left', label: 'Left' }, { v: 'right', label: 'Right' }, { v: 'both', label: 'Both' }], d.side, v => { d.side = v; sh.update(); }) : ''}
    ${area ? `<h3 class="mt">How bad is it?</h3>${Object.entries(SEVERITY).map(([k, x]) => `<button class="choice ${d.sev === k ? 'on' : ''}" data-a="${A(() => { d.sev = k; sh.update(); })}">${x.label}<span>${x.desc}</span></button>`).join('')}
    ${d.sev === 'severe' ? '<p class="muted small">Every lift that loads it gets changed. With pain this bad, get it checked before you train it.</p>'
      : `<h3 class="mt">What hurts to do?</h3><div class="chip-row">${area.moves.map(m => `<button class="chip ${d.moves.includes(m) ? 'on' : ''}" data-a="${A(() => { d.moves = d.moves.includes(m) ? d.moves.filter(x => x !== m) : [...d.moves, m]; sh.update(); })}">${MOVES[m]}</button>`).join('')}</div>`}
    <label class="field mt"><span>Since</span><input class="input" type="date" max="${today()}" value="${esc(d.start)}" data-ch="${A(el => { if (el.value && el.value <= today()) d.start = el.value; })}"></label>
    ${ready ? `<p class="muted small">${names.length ? `In your routines this changes <b>${esc(names.slice(0, 4).map(n => n.replace(/ \(.*\)/, '')).join(', '))}${names.length > 4 ? ` and ${names.length - 4} more` : ''}</b>. When you start a workout you choose a swap, a lighter weight or a skip. The routines themselves stay as they are.` : 'None of your routine lifts use these. Anything you add later will be checked.'}</p>` : ''}
    <div class="card outline inj-flag">${icon('info', 18)}<span class="small">${RED_FLAGS} This is a training aid, not a diagnosis.</span></div>
    <button class="btn block mt" data-a="${A(() => {
      if (!ready) { toast('Pick what hurts to do'); return; }
      const rec = { area: d.area, side: area.sided ? d.side : null, sev: d.sev, moves: d.moves.filter(m => area.moves.includes(m)), start: d.start };
      if (st.id) put('injuries', st.id, { ...get('injuries', st.id), ...rec }); else add('injuries', rec);
      buzz('light'); toast(st.id ? 'Updated' : 'Saved. Your workouts will work around it'); sh.close(); rerender(); onDone?.();
    })}">Save</button>
    ${st.id ? `<button class="btn ghost block mt danger-text" data-a="${A(async () => { if (await confirmBox('Remove this injury? Use “It’s better” instead if it healed.', { ok: 'Remove', danger: true })) { const old = get('injuries', st.id); del('injuries', st.id); sh.close(); rerender(); onDone?.(); toast('Removed', () => { put('injuries', old.id, old); rerender(); }); } })}">Remove</button>` : ''}` : ''}
  </div>`;
}
function openHeal(i, onDone) {
  const steps = easeSteps(dayDiff(i.start, today()), i.sev);
  sheet(s => `${sheetHead('Ready to train it again?', s)}<div class="pad">
    <p class="muted">Good signs for your ${esc(injuryName(i))}:</p>
    <ul class="inj-list"><li>It doesn’t hurt in daily life</li><li>It moves as freely as it used to</li><li>A light set stays at 2 out of 10 or lower</li></ul>
    <div class="card"><div class="label">Your way back</div><div class="inj-steps">${[...steps, 1].map(x => `<span>${pct(x)}</span>`).join(icon('chevR', 13))}</div>
      <div class="muted small">The lifts that hurt restart at about ${pct(steps[0])} of your old weight, or higher if you’ve been training them pain-free. They go up about once a week while pain stays at 3 or lower.</div></div>
    <button class="btn block mt" data-a="${A(() => { put('injuries', i.id, { ...get('injuries', i.id), end: today() }); buzz('success'); s.close(); rerender(); onDone?.(); toast('Welcome back. Your weights will build up again', () => { const cur = get('injuries', i.id); if (cur) { delete cur.end; put('injuries', i.id, cur); rerender(); } }); })}">Ease me back in</button>
    <button class="btn ghost block mt" data-a="${A(() => s.close())}">Not yet</button></div>`);
}

// ---------- Train tab ----------
/** Card for Train ▸ Lifting while something hurts or is being built back up. Empty when all is well. */
export function injuryCardHTML() {
  const open = activeInjuries(), back = easingLifts(), u = U();
  const now = open.map(i => { const days = dayDiff(i.start, today()); return `<div class="card inj-card"><div class="card-head"><h3>${icon('bandage', 18)} ${esc(cap(injuryName(i)))}</h3><span class="muted small">${days < 1 ? 'Since today' : `${days} day${days === 1 ? '' : 's'}`}</span></div>
    <div class="muted small">${days >= 21 ? 'Still sore after 3 weeks? That’s worth showing a doctor or physio.' : 'Lifts that hurt get a swap or a lighter weight when you start a workout. Your gym streak is paused, not lost.'}</div>
    <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => openInjury({ id: i.id }))}">Update</button><button class="btn ghost grow" data-a="${A(() => openHeal(i))}">It’s better</button></div></div>`; }).join('');
  const ease = back.length ? `<div class="card inj-card"><div class="card-head"><h3>Easing back in</h3><button class="link small" data-a="${A(async () => { if (await confirmBox('Go back to full weights now? The build-up stops for these lifts.', { ok: 'Full weights' })) { new Set(back.map(p => p.inj.id)).forEach(id => put('injuries', id, { ...get('injuries', id), noEase: true })); rerender(); } })}">End early</button></div>
    ${back.slice(0, 5).map(p => { const sg = suggest(p.name, null); return `<div class="row between small inj-back"><span>${esc(p.name)}</span><span class="muted">${sg?.w ? `<b>${fmtLoad(sg.w)}</b> of ${fmtLoad(p.base.top)} ${wUnit(u)}` : sg?.r ? `<b>${sg.r}</b> of ${p.base.maxReps} reps` : ''}</span></div>`; }).join('')}
    ${back.length > 5 ? `<div class="muted small">and ${back.length - 5} more</div>` : ''}</div>` : '';
  return now + ease;
}
/** Way in from the menu on the same page. */
export const injuryRowHTML = () => `<button class="row-btn" data-a="${A(() => openInjury())}">${icon('bandage', 18)}<span class="grow">Injuries <span class="muted small">train around pain, then ease back in</span></span>${icon('chevR', 16)}</button>`;

// ---------- starting a workout ----------
/** Movements of a lift that load an injured area but aren't marked as painful yet. */
const unmarked = (name, inj) => { const ms = movesOf(exInfo(name)); return (AREAS[inj.area]?.moves || []).filter(m => ms.has(m) && !(inj.moves || []).includes(m)); };
// hurtsNow: the lift being swapped hurts today, so nothing with the same painful movements is offered
const swapOptions = (name, used, max = 6, hurtsNow = false) => {
  const inj = activeInjuries().map(i => (hurtsNow ? { ...i, moves: [...(i.moves || []), ...unmarked(name, i)] } : i));
  const custom = list('exercises').filter(e => e.name).map(e => exInfo(e.name)), done = new Map([...index().byEx].map(([k, h]) => [k, h.length]));
  return swapsFor(exInfo(name), inj, [...LIBRARY, ...custom], { used, kinds: new Set([...used].map(n => kindOf(exInfo(n))).filter(Boolean)), done, max });
};
const lightRange = { lo: 12, hi: 15 };
const empty = x => ({ w: null, r: null, t: x.t === 'w' ? 'w' : 'n', done: false });
/** Turn a planned exercise into its swapped or lighter version. The original name stays on it so the routine isn't touched. */
function applyTo(e, act, to) {
  if (act === 'swap') return { n: to, was: e.n, inj: 'swap', rest: e.rest, sup: e.sup, sets: e.sets.filter(x => x.t !== 'w').map(empty) };
  if (act === 'light') { const reps = ['wr', 'bw'].includes(exInfo(e.n).type); return { n: e.n, inj: 'light', rest: e.rest, sup: e.sup, ...(reps ? lightRange : { lo: e.lo, hi: e.hi }), sets: e.sets.map(empty) }; }
  return e;
}
/** Program weights are fixed numbers: while a lift is being built back up, the easing-in weights replace them. */
export function easePlanned(ex) {
  return ex.map(e => (e.sets.some(x => x.tw) && easeFor(e.n) ? { ...e, inj: 'ease', fixed: undefined, note: '', sets: e.sets.map(empty) } : e));
}
/**
 * Before a workout with lifts that hurt: choose a swap, a lighter weight or a skip for each. go(exercises, skippedNames) starts it.
 * Returns false when nothing in the workout hurts.
 */
export function askInjurySwaps(ex, go) {
  const inj = activeInjuries();
  if (!inj.length) return false;
  const risks = new Map(ex.map(e => [e.n, riskOf(exInfo(e.n), inj)]));
  const bad = [...risks].filter(([, r]) => r?.level === 'avoid'), near = [...risks].filter(([, r]) => r?.level === 'watch').map(([n]) => n);
  if (!bad.length) return false;
  const used = new Set(ex.map(e => e.n.toLowerCase())), plan = new Map();
  for (const [n, r] of bad) {
    const opts = swapOptions(n, used), same = opts.filter(o => exInfo(o.name).muscle === exInfo(n).muscle), to = (same[0] || opts[0])?.name || null;
    const act = same.length && r.inj.sev !== 'mild' ? 'swap' : r.inj.sev === 'mild' ? 'light' : 'skip';
    if (act === 'swap') used.add(to.toLowerCase());
    plan.set(n, { act, to, opts, risk: r });
  }
  const u = U(), what = [...new Set(bad.map(([, r]) => injuryName(r.inj)))].join(' and ');
  sheet(s => `${sheetHead('Work around it', s)}<div class="pad">
    <p class="muted">${bad.length === 1 ? 'One lift loads' : `${bad.length} lifts load`} your ${esc(what)} in a way that hurts. This only changes today.</p>
    ${bad.map(([n]) => { const p = plan.get(n), sg = p.act === 'light' ? suggest(n, null) : null;
      const set = act => { p.act = act; s.update(); };
      return `<div class="card inj-ex"><b>${esc(n)}</b><div class="muted small">${esc(p.risk.moves.map(m => MOVES[m]).join(', '))}</div>
        ${seg([...(p.opts.length ? [{ v: 'swap', label: 'Swap' }] : []), { v: 'light', label: 'Lighter' }, { v: 'skip', label: 'Skip' }, { v: 'keep', label: 'As is' }], p.act, set)}
        ${p.act === 'swap' ? `<div class="chip-row" style="margin:0">${p.opts.map(o => { const taken = [...plan].some(([k, q]) => k !== n && q.act === 'swap' && q.to === o.name); return `<button class="chip ${p.to === o.name ? 'on' : ''}" ${taken ? 'disabled style="opacity:.35"' : ''} data-a="${A(() => { if (!taken) { p.to = o.name; s.update(); } })}">${esc(o.name)}</button>`; }).join('')}</div>`
          : `<div class="muted small">${p.act === 'light' ? (sg?.w ? `<b>${fmtLoad(sg.w)} ${wUnit(u)} × ${sg.r}</b>. ` : '') + esc(sg?.msg || '') : p.act === 'skip' ? 'Left out today. It stays in your routine.' : 'Your normal weights. Rate the pain after each set, and stop if it climbs.'}</div>`}</div>`; }).join('')}
    ${near.length ? `<p class="muted small">${esc(near.slice(0, 4).join(', '))}${near.length > 4 ? ` and ${near.length - 4} more` : ''} also work${near.length === 1 ? 's' : ''} the area. Weights hold steady and you’ll get a pain check.</p>` : ''}
    <button class="btn block mt" data-a="${A(() => {
      const skipped = [...plan].filter(([, p]) => p.act === 'skip').map(([n]) => n);
      const taken = new Set([...plan.values()].filter(p => p.act === 'swap').map(p => p.to));
      if (taken.size < [...plan.values()].filter(p => p.act === 'swap').length) { toast('Two lifts have the same swap. Pick another'); return; }
      const out = ex.filter(e => !skipped.includes(e.n)).map(e => { const p = plan.get(e.n); return p ? (p.act === 'keep' ? { ...e, keep: true } : applyTo(e, p.act, p.to)) : e; });
      if (!out.length) { toast('That skips the whole workout. Rest up, or swap one'); return; }
      s.close(); go(out, skipped);
    })}">Start workout</button></div>`, { full: true });
  return true;
}

// ---------- during the workout ----------
/** The injury an exercise in the running workout should be watched for: { inj, easing }, or null. */
export function watching(e, start) {
  const hurt = riskOf(exInfo(e.n), activeInjuries());
  if (hurt) return { inj: hurt.inj, hurts: hurt.level === 'avoid' };
  const p = easeFor(e.n, start);
  return p ? { inj: p.inj, hurts: false } : null;
}
const doneSets = e => e.sets.filter(x => x.done && x.t !== 'w').length;
/** Pain scores given so far today: [[after set, score], ...] in order. */
const scores = e => Object.entries(e.pains || {}).map(([k, v]) => [+k, v]).filter(([k]) => k <= doneSets(e)).sort((a, b) => a[0] - b[0]);
export const worstPain = e => { const s = scores(e).map(x => x[1]); return s.length ? Math.max(...s) : undefined; };
/** What today's pain says about the next set, or null: { tone, msg, p }. */
export function painNow(e) {
  const s = scores(e), last = s[s.length - 1], prev = s[s.length - 2];
  return last ? { ...painAdvice(last[1], prev ? prev[1] : null), p: last[1], after: last[0] } : null;
}
/** 0–10 pain scale under an exercise, once a set is done. */
export function painHTML(e, w, { save, swap }) {
  const n = doneSets(e);
  if (!w || !n) return '';
  const cur = e.pains?.[n], now = painNow(e), left = e.sets.some(x => !x.done);
  const more = now?.tone === 'stop' && !w.inj.end && w.inj.sev !== 'severe' ? unmarked(e.n, w.inj) : [];
  return `<div class="pain-box"><div class="small"><b>${esc(cap(injuryName(w.inj)))} pain in set ${n}?</b> <span class="muted">0 none, 10 worst</span></div>
    <div class="pain-scale" role="group" aria-label="Pain from 0 to 10">${Array.from({ length: 11 }, (_, i) => `<button class="${cur === i ? `on ${painAdvice(i).tone}` : ''}" aria-pressed="${cur === i}" data-a="${A(() => { e.pains = { ...(e.pains || {}), [n]: i }; buzz('light'); save(); })}">${i}</button>`).join('')}</div>
    ${now && now.after === n ? `<div class="small pain-msg ${now.tone}">${esc(now.msg)}</div>` : ''}
    ${now?.tone === 'stop' && left ? `<div class="row gap mt"><button class="btn sm ghost grow" data-a="${A(() => { e.sets = e.sets.filter(x => x.done); e.stopped = true; save(); toast('Rest of the sets removed for today'); })}">Stop here</button><button class="btn sm ghost grow" data-a="${A(swap)}">Swap it</button></div>` : ''}
    ${more.length ? `<button class="link small mt" data-a="${A(() => { const i = get('injuries', w.inj.id); if (i) put('injuries', i.id, { ...i, moves: [...(i.moves || []), ...more] }); save(); toast('Got it. You’ll be offered a swap for these next time'); })}">Next time, flag ${esc(more.map(m => MOVES[m].toLowerCase()).join(' and '))} too</button>` : ''}</div>`;
}
/** Swap an exercise in the running workout for one that doesn't hurt. Sets already done stay logged under the old one. */
export function openLiveSwap(L, e, save) {
  const opts = swapOptions(e.n, new Set(L.ex.map(x => x.n.toLowerCase())), 8, true);
  sheet(s => `${sheetHead('Swap for today', s)}<div class="pad menu">
    ${opts.map(o => `<button class="row-btn" data-a="${A(() => {
      const left = e.sets.filter(x => !x.done && x.t !== 'w').map(empty);
      if (!e.sets.some(x => x.done)) Object.assign(e, { ...applyTo({ ...e, n: e.was || e.n }, 'swap', o.name), lo: undefined, hi: undefined, fixed: undefined, note: '', pains: undefined });
      else { e.sets = e.sets.filter(x => x.done); e.stopped = true; L.ex.splice(L.ex.indexOf(e) + 1, 0, { n: o.name, was: e.n, inj: 'extra', rest: e.rest, sets: left.length ? left : [empty({})] }); }
      s.close(); save();
    })}"><span class="grow">${esc(o.name)}<br><span class="muted small">${esc(exInfo(o.name).muscle)}${o.risk ? ' · works the sore area another way' : ''}</span></span>${icon('swap', 16)}</button>`).join('') || '<p class="muted">Nothing in the library trains this without loading the sore spot. Skip it today.</p>'}</div>`);
}
