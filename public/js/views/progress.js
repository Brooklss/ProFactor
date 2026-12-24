// Progress / analytics: weight, energy, nutrition, body, check-ins.
import { S, list, get, del, put, add } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox, isDesk, dcols, dflow } from '../ui.js';
import { esc, num, r0, r1, today, addDays, dateRange, shortDate, prettyDate, kgTo, wUnit, cmTo, lenUnit, avg, sum, dayDiff, dstr } from '../util.js';
import { lineChart, barChart, donut, heatmap } from '../charts.js';
import { periodRange, prevRange, clampRange, periodHeader, delta, compareNote, calendar, legendItem, monthRows, monthsIn, weekStartOf } from './period.js';
import { index, liftVolume, liftSets, fmtVol } from '../lift.js';
import { openLiftDetail } from './lift.js';
import { diaryUI } from './diary.js';
import { go } from '../app.js';
import { trendSeries, weightMap, expenditureSeries, dayTotals, targetsOn, isLogged, goalProjection, goalPerWeek, trendRate, currentWeight, latestCheckin, dataQuality, NUTRIENTS, nutrientGoal, dayEntries, checkinDue, firstDataDate, waterEvents, algoTrendSeries } from '../calc.js';
import { openWeight, openMeasurements, MEASURES, openCheckin, openWaterEvents, waterRowHTML } from './logs.js';
import { openNutrients } from './diary.js';
import { shrinkImage, IMAGE_ACCEPT } from './add.js';
import { healthOn } from './health.js';
import { openGoal, goalNoteHTML } from './goal.js';
import { goalLabel } from '../goals.js';

export const progUI = { sec: 'overview', pk: 'month', poff: 0, day: null };
const rerender = () => window.dispatchEvent(new Event('pf:render'));

function firstDate() {
  const lifts = index().lifts, wos = list('workouts').map(w => w.date).sort();
  return [firstDataDate(), lifts[0]?.date, wos[0]].filter(Boolean).sort()[0] || today();
}
/** Current period, clamped to data/today: { a, b, R, kind } */
function rng() {
  const kind = progUI.pk || 'month';
  const R = periodRange(kind, progUI.poff || 0, firstDate());
  const c = clampRange(R, firstDate());
  return { ...c, R, kind };
}

export function renderProgress() {
  const secs = [{ v: 'overview', label: 'Overview' }, { v: 'weight', label: 'Weight' }, { v: 'energy', label: 'Energy' }, { v: 'nutrition', label: 'Nutrition' }, { v: 'body', label: 'Body' }, { v: 'checkins', label: 'Check-ins' }];
  let body = '';
  if (progUI.sec === 'overview') body = overviewHTML();
  if (progUI.sec === 'weight') body = weightHTML();
  if (progUI.sec === 'energy') body = energyHTML();
  if (progUI.sec === 'nutrition') body = nutritionHTML();
  if (progUI.sec === 'body') body = bodyHTML();
  if (progUI.sec === 'checkins') body = checkinsHTML();
  return `<header class="top"><div><div class="eyebrow">Analytics</div><h1>Progress</h1></div></header>
    ${seg(secs, progUI.sec, v => { progUI.sec = v; rerender(); window.scrollTo(0, 0); }, 'under scroll')}
    ${progUI.sec !== 'checkins' && progUI.sec !== 'body' ? periodHeader(progUI, firstDate(), rerender) : ''}
    ${isDesk() && progUI.sec !== 'overview' ? dflow(body) : body}`;
}

// ---------- shared stats for a date range ----------
function statsFor(a, b) {
  if (!a || b < a) return null;
  const days = dateRange(a, b);
  const logged = days.filter(isLogged);
  const tot = logged.map(d => ({ d, t: dayTotals(d), g: targetsOn(d) }));
  const tr = trendSeries(), ex = expenditureSeries();
  const trs = days.filter(d => tr[d] != null);
  const exs = days.filter(d => ex[d] != null);
  const lifts = index().lifts.filter(l => l.date >= a && l.date <= b);
  const cardio = list('workouts').filter(w => w.date >= a && w.date <= b);
  const t0 = trs.length ? tr[trs[0]] : null, t1 = trs.length ? tr[trs[trs.length - 1]] : null;
  const span = trs.length > 1 ? dayDiff(trs[0], trs[trs.length - 1]) : 0;
  return {
    days: days.length, logged: logged.length,
    cal: tot.length ? avg(tot.map(x => x.t.cal)) : null, tgt: tot.length ? avg(tot.map(x => x.g.cal)) : null,
    p: tot.length ? avg(tot.map(x => x.t.p)) : null,
    pHit: tot.length ? tot.filter(x => x.t.p >= x.g.p * 0.95).length / tot.length * 100 : null,
    onT: tot.length ? tot.filter(x => Math.abs(x.t.cal - x.g.cal) <= x.g.cal * 0.1).length / tot.length * 100 : null,
    w0: t0, w1: t1, dW: t0 != null && t1 != null ? t1 - t0 : null, rate: span >= 6 ? (t1 - t0) / span * 7 : null,
    exp: exs.length ? avg(exs.map(d => ex[d])) : null,
    lifts: lifts.length, vol: lifts.reduce((s, l) => s + liftVolume(l), 0), sets: lifts.reduce((s, l) => s + liftSets(l), 0),
    cardio: cardio.length, cardioMin: sum(cardio.map(w => w.minutes || 0)),
  };
}
const calColor = (c, g) => Math.abs(c - g) <= g * 0.1 ? 'var(--ok)' : c > g ? 'var(--warn)' : 'var(--blue)';

function overviewHTML() {
  const u = S().profile?.units || 'imperial', wu = wUnit(u);
  const { a, b, R, kind } = rng();
  const P = prevRange(kind, progUI.poff || 0, R);
  const cur = statsFor(a, b) || {}, prev = P ? statsFor(P.a < firstDate() ? firstDate() : P.a, P.b) : null;
  const goal = S().plan?.goal; const wGood = goal === 'lose' ? -1 : goal === 'gain' ? 1 : 0;
  const open = sec => { progUI.sec = sec; rerender(); window.scrollTo(0, 0); };
  const head = (ic, title, sec, color) => `<div class="card-head"><h3 class="row gap" style="gap:8px"><span style="color:${color}">${icon(ic, 18)}</span>${title}</h3>${sec ? `<button class="link" data-a="${A(() => sec())}">Details</button>` : ''}</div>`;
  const st = (label, v, d = '') => `<div><div class="stat-l">${label}</div><div class="stat-v">${v}</div>${d}</div>`;
  const pct = v => v == null ? '–' : `${r0(v)}<small>%</small>`;
  let html = '';

  // calendar or month list
  if (kind === 'week' || kind === 'month') {
    const tr = weightMap();
    const lifts = new Set(index().lifts.map(l => l.date)), cardio = new Set(list('workouts').map(w => w.date));
    const info = d => {
      const lg = isLogged(d), wo = lifts.has(d) || cardio.has(d);
      if (!lg && !wo && tr[d] == null) return null;
      const t = lg ? dayTotals(d) : null, g = lg ? targetsOn(d) : null;
      return { bg: lg ? calColor(t.cal, g.cal) : null, dot: wo ? 'var(--purple)' : null, title: lg ? `${num(t.cal)} / ${num(g.cal)} kcal` : 'not logged' };
    };
    html += `<div class="card">${calendar(R, kind, info, { selected: progUI.day, onTap: d => { progUI.day = progUI.day === d ? null : d; rerender(); },
      legend: legendItem('var(--ok)', 'On target') + legendItem('var(--warn)', 'Over') + legendItem('var(--blue)', 'Under') + '<span><i class="cal-dot" style="position:static;background:var(--purple)"></i> Workout</span>' })}</div>`;
    if (progUI.day) html += dayCard(progUI.day, u);
  } else {
    const months = monthsIn(a.slice(0, 7), b.slice(0, 7)).reverse();
    const rows = months.map(m => { const last = new Date(+m.slice(0, 4), +m.slice(5), 0); const s2 = statsFor(m + '-01' < a ? a : m + '-01', dstr(last) > b ? b : dstr(last)); return { m, s2 }; }).filter(x => x.s2);
    html += `<div class="card"><div class="card-head"><h3>By month</h3><span class="muted small">tap to open</span></div>
      ${monthRows(rows.map(({ m, s2 }) => ({ m, bar: s2.logged / s2.days, color: s2.onT >= 60 ? 'var(--ok)' : s2.onT >= 30 ? 'var(--c)' : 'var(--warn)', right: `<b>${s2.cal ? num(s2.cal) : '–'}</b> <span class="muted">kcal · ${s2.lifts + s2.cardio} wo</span>` })), kind, off => { progUI.pk = 'month'; progUI.poff = off; progUI.day = null; rerender(); })}
      <div class="muted tiny" style="margin-top:8px">Bar length = days logged. Color = days on calorie target: <span class="up-text">●</span> 60%+ <span style="color:var(--c)">●</span> 30–60% <span style="color:var(--warn)">●</span> under 30%</div></div>`;
  }

  const calPart = html; html = '';
  html += `<div class="card">${head('fire', 'Nutrition', () => open('nutrition'), 'var(--c)')}
    <div class="stat-grid four" style="margin:0">
      ${st('Avg kcal', cur.cal != null ? num(cur.cal) : '–', delta(cur.cal, prev?.cal, { good: 0 }))}
      ${st('Days logged', `${cur.logged ?? 0}<small>/${cur.days ?? 0}</small>`, delta(cur.logged, prev?.logged))}
      ${st('On target', pct(cur.onT), delta(cur.onT, prev?.onT, { fmt: v => r0(v) + '%' }))}
      ${st('Protein hit', pct(cur.pHit), delta(cur.pHit, prev?.pHit, { fmt: v => r0(v) + '%' }))}</div>
    ${cur.tgt ? `<div class="muted small mt">Average target ${num(cur.tgt)} kcal · avg protein ${num(cur.p)} g</div>` : ''}</div>`;

  html += `<div class="card">${head('scale', 'Weight', () => open('weight'), 'var(--blue)')}
    <div class="stat-grid three" style="margin:0">
      ${st('Trend now', cur.w1 != null ? `${num(kgTo(cur.w1, u), 1)}<small> ${wu}</small>` : '–')}
      ${st('Change', cur.dW != null ? `<span class="${wGood && cur.dW * wGood > 0 ? 'up-text' : wGood && cur.dW * wGood < 0 ? 'down-text' : ''}">${cur.dW >= 0 ? '+' : ''}${num(kgTo(cur.dW, u), 1)}</span>` : '–')}
      ${st('Rate /wk', cur.rate != null ? `${cur.rate >= 0 ? '+' : ''}${num(kgTo(cur.rate, u), 2)}` : '–', delta(cur.rate, prev?.rate, { fmt: v => num(kgTo(v, u), 2), good: wGood }))}</div>
    ${(() => { const tr = trendSeries(); const pts = dateRange(a, b).filter(d => tr[d] != null).map(d => ({ x: d, y: kgTo(tr[d], u) })); return pts.length > 2 ? `<div class="mt">${lineChart([{ points: pts, color: 'var(--blue)', area: true }], { height: 110, tipFmt: v => `${num(v, 1)} ${wu}` })}</div>` : ''; })()}</div>`;

  html += `<div class="card">${head('bolt', 'Energy', () => open('energy'), 'var(--warn)')}
    <div class="stat-grid three" style="margin:0">
      ${st('Expenditure', cur.exp ? num(cur.exp) : '–', delta(cur.exp, prev?.exp, { good: 1 }))}
      ${st('Intake', cur.cal ? num(cur.cal) : '–')}
      ${st('Balance', cur.exp && cur.cal ? `${cur.cal - cur.exp >= 0 ? '+' : ''}${num(cur.cal - cur.exp)}` : '–')}</div></div>`;

  html += `<div class="card">${head('dumbbell', 'Training', () => go('train'), 'var(--purple)')}
    <div class="stat-grid four" style="margin:0">
      ${st('Lifts', cur.lifts ?? 0, delta(cur.lifts, prev?.lifts))}
      ${st('Volume', `${fmtVol(cur.vol || 0)}<small> ${wu}</small>`, delta(cur.vol, prev?.vol, { fmt: v => fmtVol(v) }))}
      ${st('Cardio', cur.cardio ?? 0, delta(cur.cardio, prev?.cardio))}
      ${st('Cardio min', cur.cardioMin ?? 0, delta(cur.cardioMin, prev?.cardioMin))}</div></div>
    ${compareNote(kind, P)}`;

  const statsPart = html; html = '';
  // calories chart
  const days = dateRange(a, b);
  const bars = days.length > 62 ? weeklyBars(days) : days.map(d => { const c = r0(dayTotals(d).cal), g = targetsOn(d).cal; return { x: d, y: isLogged(d) ? c : 0, color: calColor(c, g) }; });
  html += `<div class="card mt"><div class="card-head"><h3>Calories</h3><span class="muted small">${days.length > 62 ? 'weekly average' : 'daily'} · dashed = target</span></div>
    ${barChart(bars, { height: isDesk() ? 220 : 140, target: targetsOn(b).cal, labels: 'auto', tipFmt: v => `${num(v)} kcal` })}</div>`;
  // desktop: calendar beside the summary cards, chart full width below
  if (isDesk()) return dcols([calPart, statsPart], 'even') + html;
  return calPart + statsPart + html;
}
function weeklyBars(days) {
  // every week in the range gets a slot (empty weeks stay as gaps) so the time axis is even
  const m = new Map();
  for (const d of days) { const w = weekStartOf(d); if (!m.has(w)) m.set(w, { c: [], g: [] }); if (!isLogged(d)) continue; const x = m.get(w); x.c.push(dayTotals(d).cal); x.g.push(targetsOn(d).cal); }
  return [...m].map(([x, v]) => { const c = v.c.length ? r0(avg(v.c)) : 0, g = v.g.length ? avg(v.g) : 0; return { x, y: c, color: calColor(c, g || 1), label: 'Week of ' + shortDate(x) }; });
}
function dayCard(d, u) {
  const lg = isLogged(d), t = dayTotals(d), g = targetsOn(d), w = weightMap()[d];
  const lifts = index().lifts.filter(l => l.date === d), cardio = list('workouts').filter(x => x.date === d);
  return `<div class="card" style="box-shadow:inset 3px 0 0 ${lg ? calColor(t.cal, g.cal) : 'var(--faint)'}">
    <div class="row between"><b>${prettyDate(d, { full: true })}</b><button class="link" data-a="${A(() => { diaryUI.date = d; go('diary'); })}">Open diary</button></div>
    ${lg ? `<div class="stat-grid four mt" style="margin-bottom:0"><div><div class="stat-l">Calories</div><div class="stat-v">${num(t.cal)}</div><div class="delta">of ${num(g.cal)}</div></div>
      <div><div class="stat-l">Protein</div><div class="stat-v" style="color:var(--p)">${r0(t.p)}<small>g</small></div></div><div><div class="stat-l">Carbs</div><div class="stat-v" style="color:var(--c)">${r0(t.c)}<small>g</small></div></div><div><div class="stat-l">Fat</div><div class="stat-v" style="color:var(--f)">${r0(t.f)}<small>g</small></div></div></div>` : '<div class="muted small mt">No food logged.</div>'}
    ${w != null ? `<div class="list-row">${icon('scale', 16)}<span class="grow">Weigh-in</span><b>${num(kgTo(w, u), 1)} ${wUnit(u)}</b></div>` : ''}
    ${lifts.map(l => `<button class="list-row" style="width:100%" data-a="${A(() => openLiftDetail(l.id))}">${icon('dumbbell', 16)}<span class="grow">${esc(l.title || 'Workout')}</span><span class="muted small">${liftSets(l)} sets · ${fmtVol(liftVolume(l))} ${wUnit(u)}</span></button>`).join('')}
    ${cardio.map(c => `<div class="list-row">${icon('heart', 16)}<span class="grow">${esc(c.name)}</span><span class="muted small">${c.minutes} min</span></div>`).join('')}</div>`;
}

function weightHTML() {
  const u = S().profile?.units || 'imperial';
  const { a: start, b: end } = rng();
  const wm = weightMap(), tr = trendSeries();
  const days = dateRange(start, end);
  const scale = days.filter(d => wm[d] != null).map(d => ({ x: d, y: kgTo(wm[d], u) }));
  const trend = days.filter(d => tr[d] != null).map(d => ({ x: d, y: kgTo(tr[d], u) }));
  const atr = waterEvents().length ? algoTrendSeries() : null;
  const dry = atr ? days.filter(d => atr[d] != null && d >= waterEvents()[0].date).map(d => ({ x: d, y: kgTo(atr[d], u) })) : [];
  const plan = S().plan;
  const first = trend[0]?.y, last = trend.at(-1)?.y;
  const proj = goalProjection();
  const tDays = days.filter(d => tr[d] != null);
  const rate = tDays.length > 1 && dayDiff(tDays[0], tDays[tDays.length - 1]) >= 6 ? (tr[tDays[tDays.length - 1]] - tr[tDays[0]]) / dayDiff(tDays[0], tDays[tDays.length - 1]) * 7 : null;
  const goalW = plan?.targetWeightKg ? kgTo(plan.targetWeightKg, u) : null;
  const expected = plan ? goalPerWeek(plan, currentWeight() || 0) : 0;
  return `<div class="card">
    ${lineChart([
      { points: scale, color: 'var(--muted)', line: false, dots: true, r: 2.2, dotOpacity: 0.6, label: 'Scale' },
      { points: trend, color: 'var(--blue)', width: 2.6, label: 'Trend', area: true },
      ...(dry.length > 1 ? [{ points: dry, color: 'var(--blue)', width: 1.6, dash: '4 4', label: 'Without water', smooth: true }] : []),
    ], { height: 220, target: goalW ? { y: goalW, label: 'Goal', color: 'var(--ok)' } : null, empty: 'Log your weight to see your trend', yFmt: v => num(v, 1), tipFmt: v => `${num(v, 1)} ${wUnit(u)}` })}
    <div class="stat-grid three mt">
      <div class="stat"><div class="stat-l">Trend</div><div class="stat-v">${last ? num(last, 1) : '–'}<small> ${wUnit(u)}</small></div></div>
      <div class="stat"><div class="stat-l">Change</div><div class="stat-v">${first != null ? `${last - first >= 0 ? '+' : ''}${num(last - first, 1)}` : '–'}</div></div>
      <div class="stat"><div class="stat-l">Rate</div><div class="stat-v">${rate != null ? `${rate >= 0 ? '+' : ''}${num(kgTo(rate, u), 2)}` : '–'}<small> /wk</small></div></div>
    </div>
    ${plan ? `<div class="row between small" style="padding:8px 0 0"><span class="muted">Goal</span><button class="link small" data-a="${A(() => openGoal())}">${goalLabel(plan)}</button></div>` : ''}
    ${plan && plan.goal !== 'maintain' ? `<p class="small muted">Goal rate ${expected >= 0 ? '+' : ''}${num(kgTo(expected, u), 2)} ${wUnit(u)}/wk. ${proj ? (proj.reached ? 'Goal reached! Update your goal in Settings.' : proj.stalled ? 'At your current pace the goal isn’t getting closer.' : `Projected to reach ${num(goalW, 1)} ${wUnit(u)} around <b>${prettyDate(proj.date, { full: true })}</b>.`) : ''}</p>` : ''}
    <button class="btn block mt" data-a="${A(() => openWeight())}">${icon('plus', 16)} Log weight</button>
    ${waterRowHTML(u, () => openWaterEvents(() => window.dispatchEvent(new Event('pf:render'))))}
  </div>
  ${goalNoteHTML()}
  ${weeklyChangeHTML(u, start, tr, end)}
  <div class="card"><h3>Weigh-ins</h3>
    ${list('weights').filter(w => w.date >= start && w.date <= end).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40).map(w => `<div class="list-row" data-a="${A(() => openWeight(w.date))}"><span>${prettyDate(w.date)}</span><span class="grow"></span><b>${num(kgTo(w.kg, u), 1)}</b><span class="muted small">trend ${num(kgTo(tr[w.date], u), 1)}</span></div>`).join('') || '<div class="empty">No weigh-ins in this range</div>'}
  </div>`;
}

function energyHTML() {
  const { a: start, b: end } = rng();
  const days = dateRange(start, end);
  const ex = expenditureSeries();
  const tdee = days.filter(d => ex[d] != null).map(d => ({ x: d, y: ex[d] }));
  const intake = days.filter(isLogged).map(d => ({ x: d, y: dayTotals(d).cal }));
  const target = days.map(d => ({ x: d, y: targetsOn(d).cal }));
  const logged = days.filter(isLogged);
  const avgIn = logged.length ? avg(logged.map(d => dayTotals(d).cal)) : null;
  const avgEx = tdee.length ? avg(tdee.map(p => p.y)) : null;
  const q = dataQuality();
  // Apple Health's own burn estimate (resting + active), shown next to ProFactor's for comparison
  const hd = days.map(d => ({ d, h: healthOn(d) })).filter(x => x.h?.active != null && x.h?.resting != null && x.d < today());
  const watch = hd.map(x => ({ x: x.d, y: x.h.active + x.h.resting }));
  const both = hd.filter(x => ex[x.d] != null);
  const healthCard = watch.length >= 3 ? `<div class="card"><div class="card-head"><h3>Apple Health burn</h3><span class="muted small">${watch.length} days</span></div>
    ${lineChart([
      { points: watch, color: 'var(--text)', width: 1.6, dash: '4 3', label: 'Apple Health' },
      { points: tdee.filter(p => p.x >= watch[0].x && p.x <= watch.at(-1).x), color: 'var(--warn)', width: 2.4, label: 'ProFactor' },
    ], { height: 160, tipFmt: v => `${num(v)} kcal` })}
    <div class="stat-grid three mt">
      <div class="stat"><div class="stat-l">Resting</div><div class="stat-v">${num(avg(hd.map(x => x.h.resting)))}</div></div>
      <div class="stat"><div class="stat-l">Active</div><div class="stat-v">${num(avg(hd.map(x => x.h.active)))}</div></div>
      <div class="stat"><div class="stat-l">vs ProFactor</div><div class="stat-v">${both.length ? `${avg(both.map(x => x.h.active + x.h.resting - ex[x.d])) >= 0 ? '+' : ''}${num(avg(both.map(x => x.h.active + x.h.resting - ex[x.d])))}` : '–'}</div></div>
    </div>
    <p class="muted tiny" style="margin:6px 0 0">Your watch’s estimate (resting + active energy). ProFactor’s expenditure comes from what you eat and how your weight moves, so it already includes everything you burn. Watches often read high on active energy, so this is for comparison only.</p></div>` : '';
  return `<div class="card"><h3>Expenditure vs intake</h3>
    ${lineChart([
      { points: intake, color: 'var(--c)', line: false, dots: true, r: 2.4, dotOpacity: 0.85, label: 'Intake' },
      { points: target, color: 'var(--faint)', width: 1.4, dash: '3 3', label: 'Target', smooth: false },
      { points: tdee, color: 'var(--warn)', width: 2.6, label: 'Expenditure', area: true },
    ], { height: 220, empty: 'Log food and weight to estimate expenditure', tipFmt: v => `${num(v)} kcal` })}
    <div class="stat-grid three mt">
      <div class="stat"><div class="stat-l">Avg intake</div><div class="stat-v">${avgIn ? num(avgIn) : '–'}</div></div>
      <div class="stat"><div class="stat-l">Avg expend.</div><div class="stat-v">${avgEx ? num(avgEx) : '–'}</div></div>
      <div class="stat"><div class="stat-l">Balance</div><div class="stat-v">${avgIn && avgEx ? `${avgIn - avgEx >= 0 ? '+' : ''}${num(avgIn - avgEx)}` : '–'}</div></div>
    </div></div>
  <div class="card"><h3>How your expenditure is estimated</h3>
    <p class="small muted">Every day ProFactor compares what you ate over the past two weeks with how your trend weight moved. Eating 7,700 kcal more than you burn adds about 1 kg, so the gap reveals your true burn, including metabolism changes, NEAT and training. No step counts or fitness-tracker guesses needed. Steps from Apple Health and cardio sessions only move a day’s target up or down, not this estimate.</p>
    <div class="row between"><span>Data quality (last 14 days)</span><b>${q.score}%</b></div>
    <div class="muted small">${q.logged}/14 days logged · ${q.weighed}/14 weigh-ins</div></div>${healthCard}`;
}

function nutritionHTML() {
  const { a: start, b: end } = rng();
  const days = dateRange(start, end);
  const logged = days.filter(isLogged);
  const bars = days.length > 62 ? weeklyBars(days) : days.map(d => ({ x: d, y: isLogged(d) ? dayTotals(d).cal : 0, color: Math.abs(dayTotals(d).cal - targetsOn(d).cal) <= targetsOn(d).cal * 0.1 ? 'var(--ok)' : dayTotals(d).cal > targetsOn(d).cal ? 'var(--warn)' : 'var(--blue)' }));
  const a = k => logged.length ? avg(logged.map(d => dayTotals(d)[k])) : 0;
  const tg = targetsOn(end);
  const pHit = logged.filter(d => dayTotals(d).p >= targetsOn(d).p * 0.95).length;
  const inRange = logged.filter(d => Math.abs(dayTotals(d).cal - targetsOn(d).cal) <= targetsOn(d).cal * 0.1).length;
  const macroCal = a('p') * 4 + a('c') * 4 + a('f') * 9 || 1;
  // top foods by calories
  const foods = {};
  for (const d of logged) for (const e of dayEntries(d)) { const k = e.name; foods[k] = foods[k] || { cal: 0, p: 0, n: 0 }; foods[k].cal += e.n?.cal || 0; foods[k].p += e.n?.p || 0; foods[k].n++; }
  const top = Object.entries(foods).sort((x, y) => y[1].cal - x[1].cal).slice(0, 8);
  const micro = ['fiber', 'sodium', 'potassium', 'calcium', 'iron', 'vitc', 'vitd', 'magnesium', 'satfat', 'addsugar'];
  const macroBars = days.slice(-Math.min(days.length, 31)).map(d => { const t = dayTotals(d); return isLogged(d) ? { x: d, p: r0(t.p * 4), c: r0(t.c * 4), f: r0(t.f * 9) } : { x: d }; });
  const dowAvg = [1, 2, 3, 4, 5, 6, 0].map(w => { const ds = logged.filter(d => new Date(d + 'T12:00').getDay() === w); return { x: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w], y: ds.length ? r0(avg(ds.map(d => dayTotals(d).cal))) : 0 }; });
  const heat = {}; for (const d of logged) { const t = dayTotals(d), g = targetsOn(d); heat[d] = Math.abs(t.cal - g.cal) <= g.cal * 0.1 ? 4 : Math.abs(t.cal - g.cal) <= g.cal * 0.2 ? 2 : 1; }
  return `<div class="card"><div class="card-head"><h3>Daily calories</h3><span class="muted small">dashed = target</span></div>${barChart(bars, { target: tg.cal, labels: 'auto', height: 160, tipFmt: v => `${num(v)} kcal` })}
    <div class="legend"><span><i style="background:var(--ok)"></i>Within 10%</span><span><i style="background:var(--warn)"></i>Over</span><span><i style="background:var(--blue)"></i>Under</span></div>
    <div class="stat-grid three mt"><div class="stat"><div class="stat-l">Days logged</div><div class="stat-v">${logged.length}<small>/${days.length}</small></div></div>
    <div class="stat"><div class="stat-l">On target ±10%</div><div class="stat-v">${logged.length ? r0(inRange / logged.length * 100) : 0}<small>%</small></div></div>
    <div class="stat"><div class="stat-l">Protein hit</div><div class="stat-v">${logged.length ? r0(pHit / logged.length * 100) : 0}<small>%</small></div></div></div></div>
  <div class="card"><div class="card-head"><h3>Adherence</h3><span class="muted small">bright = within 10%</span></div>${heatmap(heat, { start, end, raw: true, color: 'var(--ok)', legend: ['Off', 'On target'], detail: (d, v) => v ? `${prettyDate(d, { full: true })} · ${num(dayTotals(d).cal)} of ${num(targetsOn(d).cal)} kcal` : `${prettyDate(d, { full: true })} · not logged` })}</div>
  <div class="card"><h3>Average macros</h3>
    <div class="donut-row">${donut([{ v: a('p') * 4, color: 'var(--p)', label: 'Protein' }, { v: a('c') * 4, color: 'var(--c)', label: 'Carbs' }, { v: a('f') * 9, color: 'var(--f)', label: 'Fat' }], { size: 128, center: num(a('cal')), sub: 'kcal/day' })}
    <div class="donut-legend">${[['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']].map(([k, l]) => `<div><i style="background:var(--${k})"></i>${l} ${r0(a(k))} g<b>${r0(a(k) * (k === 'f' ? 9 : 4) / macroCal * 100)}%</b></div>`).join('')}<div class="muted small">Targets ${tg.p}P · ${tg.c}C · ${tg.f}F</div></div></div></div>
  <div class="card"><div class="card-head"><h3>Calories from macros</h3><span class="muted small">last ${Math.min(days.length, 31)} days</span></div>${barChart(macroBars, { height: 150, stack: [{ key: 'p', color: 'var(--p)', label: 'Protein' }, { key: 'c', color: 'var(--c)', label: 'Carbs' }, { key: 'f', color: 'var(--f)', label: 'Fat' }], target: tg.cal, labels: 'auto', tipFmt: v => `${num(v)} kcal` })}</div>
  <div class="card"><h3>Average by weekday</h3>${barChart(dowAvg, { height: 120, color: 'var(--c)', target: tg.cal, labels: x => x, tipFmt: v => `${num(v)} kcal` })}</div>
  <div class="card"><div class="row between"><h3>Micronutrients (avg)</h3><button class="link" data-a="${A(() => openNutrients(end, Math.min(days.length, 90)))}">All</button></div>
    ${micro.map(k => { const g = nutrientGoal(k); const v = a(k); const pct = g ? Math.min(100, v / g * 100) : 0; return `<div class="nut-row"><div class="row between small"><span>${NUTRIENTS[k].label}</span><span>${num(v, v < 10 ? 1 : 0)} / ${num(g)} ${NUTRIENTS[k].unit}</span></div><div class="minibar"><div style="width:${pct}%;background:${NUTRIENTS[k].kind === 'max' && v > g ? 'var(--warn)' : 'var(--text)'}"></div></div></div>`; }).join('')}</div>
  <div class="card"><h3>Top foods by calories</h3>
    ${top.map(([n, f]) => `<div class="list-row"><span class="grow">${esc(n)}</span><span class="muted small">${f.n}×</span><b>${num(f.cal)}</b></div>`).join('') || '<div class="empty">Nothing logged in this range</div>'}</div>`;
}

// ----- body: measurements, body fat, photos -----
function bodyHTML() {
  const u = S().profile?.units || 'imperial';
  const ms = list('measurements').sort((a, b) => (a.date < b.date ? -1 : 1));
  const bf = list('bodyfat').sort((a, b) => (a.date < b.date ? -1 : 1));
  const colors = ['#ff6b4a', '#4a9dff', '#36c98e', '#b46bff', '#ffb020', '#ff4a8d', '#2ec4d6'];
  const series = Object.keys(MEASURES).map((k, i) => ({ points: ms.filter(m => m[k]).map(m => ({ x: m.date, y: cmTo(m[k], u) })), color: colors[i], dots: true, label: MEASURES[k] })).filter(s => s.points.length);
  const lastM = ms.at(-1), firstM = ms[0];
  setTimeout(loadPhotos, 0);
  return `<div class="card"><div class="row between"><h3>Measurements</h3><button class="btn sm" data-a="${A(() => openMeasurements())}">${icon('plus', 14)} Log</button></div>
    ${series.length ? lineChart(series, { height: 170 }) : '<div class="empty">Track waist, hips, chest and more. Waist is the best single fat-loss indicator.</div>'}
    ${lastM ? Object.keys(MEASURES).filter(k => lastM[k]).map(k => `<div class="list-row"><span>${MEASURES[k]}</span><span class="grow"></span><b>${num(cmTo(lastM[k], u), 1)} ${lenUnit(u)}</b>${firstM[k] && firstM !== lastM ? `<span class="delta">${lastM[k] - firstM[k] >= 0 ? '+' : ''}${num(cmTo(lastM[k] - firstM[k], u), 1)}</span>` : ''}</div>`).join('') : ''}</div>
  <div class="card"><h3>Body fat %</h3>${bf.length ? lineChart([{ points: bf.map(b => ({ x: b.date, y: b.pct })), color: 'var(--f)', dots: true }], { height: 130 }) : '<div class="empty">Add body fat when logging weight (smart scale, calipers or DEXA).</div>'}</div>
  <div class="card"><div class="row between"><h3>Progress photos</h3><label class="btn sm">${icon('camera', 14)} Add<input type="file" accept="${IMAGE_ACCEPT}" hidden data-ch="${A(async el => { const f = el.files[0]; el.value = ''; if (!f) return; let data; try { data = await shrinkImage(f, 1200, 0.8); } catch (e) { toast(e.message); return; } await photoDB('put', { id: Date.now().toString(36), date: today(), data }); toast('Photo saved on this device'); loadPhotos(); })}"></label></div>
    <div id="photos" class="photo-grid"><div class="muted small">Loading…</div></div>
    <p class="muted tiny">Photos stay private on this device and are never uploaded.</p></div>`;
}
function photoDB(op, val) {
  return new Promise((res, rej) => {
    const req = indexedDB.open('pf-photos', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos', { keyPath: 'id' });
    req.onerror = () => rej(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('photos', op === 'all' ? 'readonly' : 'readwrite');
      const st = tx.objectStore('photos');
      const r = op === 'all' ? st.getAll() : op === 'put' ? st.put(val) : st.delete(val);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    };
  });
}
async function loadPhotos() {
  const el = document.getElementById('photos'); if (!el) return;
  try {
    const all = (await photoDB('all')).sort((a, b) => (a.id < b.id ? 1 : -1));
    el.innerHTML = all.length ? all.map(p => `<figure><img src="${p.data}" loading="lazy"><figcaption>${shortDate(p.date)} <button class="link danger-text" data-a="${A(async () => { if (await confirmBox('Delete this photo?', { ok: 'Delete', danger: true })) { await photoDB('del', p.id); loadPhotos(); } })}">✕</button></figcaption></figure>`).join('') : '<div class="empty">No photos yet</div>';
  } catch { el.innerHTML = '<div class="empty">Photos unavailable in this browser mode</div>'; }
}

function checkinsHTML() {
  const u = S().profile?.units || 'imperial';
  const cks = list('checkins').sort((a, b) => (a.date < b.date ? 1 : -1));
  return `<div class="card"><h3>Coaching</h3>
    <p class="small muted">${S().plan?.program === 'manual' ? 'You’re on manual targets. Check-ins still show what the coach would recommend.' : `Check-ins run weekly on ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][S().plan?.checkinDay ?? 1]}. Your targets adjust to your real expenditure and goal rate.`}</p>
    <button class="btn block" data-a="${A(openCheckin)}">${checkinDue() ? 'Run weekly check-in' : 'Run check-in now'}</button></div>
  ${cks.map(c => `<div class="card"><div class="row between"><b>${prettyDate(c.date, { full: true })}</b><span class="muted small">${c.quality != null ? `quality ${c.quality}%` : ''}</span></div>
    <div class="stat-grid three"><div class="stat"><div class="stat-l">Expenditure</div><div class="stat-v">${num(c.tdee)}</div></div>
    <div class="stat"><div class="stat-l">Trend</div><div class="stat-v">${c.trendKg ? num(kgTo(c.trendKg, u), 1) : '–'}</div></div>
    <div class="stat"><div class="stat-l">Target</div><div class="stat-v">${num(c.targets?.cal)}</div></div></div>
    <div class="small"><span class="m p">${c.targets?.p}P</span> · <span class="m c">${c.targets?.c}C</span> · <span class="m f">${c.targets?.f}F</span></div></div>`).join('') || '<div class="empty">No check-ins yet</div>'}`;
}

function weeklyChangeHTML(u, start, tr, end = today()) {
  const weeks = [];
  for (let d = end; d >= start && weeks.length < 26; d = addDays(d, -7)) {
    const a = tr[addDays(d, -7)], b = tr[d];
    if (a != null && b != null) weeks.unshift({ x: d, y: kgTo(b - a, u), label: 'Week ending ' + shortDate(d) });
  }
  if (weeks.length < 2) return '';
  const g = S().plan?.goal; const goalDir = g === 'lose' ? -1 : g === 'gain' ? 1 : 0;
  const max = Math.max(...weeks.map(w => Math.abs(w.y))) || 1;
  return `<div class="card"><div class="card-head"><h3>Weekly change</h3><span class="muted small">trend, ${wUnit(u)}</span></div>
    <div class="chart-wrap" style="--h:120px" data-scrub="${esc(JSON.stringify(weeks.map((w, i) => ({ px: (i + 0.5) / weeks.length, l: esc(w.label), r: [{ c: 'var(--text)', t: `<b>${w.y >= 0 ? '+' : ''}${num(w.y, 2)} ${wUnit(u)}</b>` }] }))))}">
    <svg class="chart" viewBox="0 0 340 120" preserveAspectRatio="none"><line x1="0" x2="340" y1="60" y2="60" class="grid"/>
    ${weeks.map((w, i) => { const bw = 340 / weeks.length, h = Math.abs(w.y) / max * 54; const good = goalDir === 0 ? Math.abs(w.y) < 0.3 : Math.sign(w.y) === goalDir; return `<rect x="${i * bw + bw * 0.18}" width="${bw * 0.64}" y="${w.y >= 0 ? 60 - h : 60}" height="${Math.max(1, h)}" rx="3" fill="${good ? 'var(--ok)' : 'var(--warn)'}"/>`; }).join('')}
    <line class="cursor" x1="0" x2="0" y1="0" y2="120"/></svg><div class="tip"></div></div>
    <div class="legend"><span><i style="background:var(--ok)"></i>Toward your goal</span><span><i style="background:var(--warn)"></i>Away from it</span></div></div>`;
}
