// Today dashboard.
import { S, list, get, getAuth, syncStatus, sync } from '../store.js';
import { A, icon, sheet, sheetHead, isDesk, dcols } from '../ui.js';
import { esc, num, r0, today, addDays, kgTo, wUnit, mlTo, waterUnit, prettyDate, dateRange, avg, mmss, shortDate, DOW_LONG, parseD } from '../util.js';
import { miniBar, lineChart, barChart, sparkline } from '../charts.js';
import { index, weekly, liftSets, liftVolume, fmtVol } from '../lift.js';
import { startWorkout, openLive } from './lift.js';
import { dayTotals, targetsOn, tdeeOn, currentWeight, trendSeries, goalProjection, loggingStreak, checkinDue, isLogged, trendRate, waterOn, stepsOn, dataQuality, weightMap, latestVo2, waterNote } from '../calc.js';
import { openAdd } from './add.js';
import { openWeight, openWater, openSteps, openCheckin, openFasting, addWater } from './logs.js';
import { flameSVG, openStreaks, myStreaks } from './streaks.js';
import { nextSession, WORKOUTS, workoutMinutes, vo2Category } from '../vo2.js';
import { startTimer } from './train.js';
import { go } from '../app.js';
import { openSettings } from './settings.js';
import { achievementsHTML } from './achievements.js';
import { tipsHTML, reviewHTML } from './tips.js';
import { nextActionHTML, shortcutsHTML } from './quick.js';
import { recoveryCardHTML } from './body.js';
import { healthCardHTML } from './health.js';
import { stepSource } from '../steps.js';
import { stepLineHTML } from './stepcal.js';
const todayUI = { more: localStorage.getItem('pf:todayMore') === '1' };

export function renderToday() {
  const st = S();
  const d = today();
  const u = st.profile?.units || 'imperial';
  const t = dayTotals(d), tg = targetsOn(d);
  const left = tg.cal - t.cal;
  const kg = currentWeight();
  const proj = goalProjection();
  const streak = loggingStreak();
  const rate = trendRate(21);
  const trend = trendSeries();
  const last30 = dateRange(addDays(d, -29), d).filter(x => trend[x] != null).map(x => ({ x, y: kgTo(trend[x], u) }));
  const wm = weightMap();
  const weighedToday = wm[d] != null;
  const water = waterOn(d), wGoal = st.settings.waterGoalMl || 2500;
  const steps = stepsOn(d), sGoal = st.settings.stepGoal || 10000;
  const nx = nextSession();
  const vo2 = latestVo2();
  const fast = st.fastActive;
  const last7 = dateRange(addDays(d, -7), addDays(d, -1)).filter(isLogged);
  const avgCal = last7.length ? avg(last7.map(x => dayTotals(x).cal)) : null;
  const pHit = last7.filter(x => dayTotals(x).p >= targetsOn(x).p * 0.95).length;
  const name = st.profile?.name || getAuth()?.user?.display || '';
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const syncDot = getAuth() ? `<button class="icon-btn sync-${syncStatus.state}" data-a="${A(() => sync())}" aria-label="Sync">${icon('sync', 20)}</button>` : '';

  const tdeeSeries = dateRange(addDays(d, -20), d).map(x => tdeeOn(x));
  const wk = dateRange(addDays(d, -6), d);
  const lastLift = index().lifts.at(-1);
  const liftWeek = weekly(1)[0];
  const L = S().liveLift?.active ? S().liveLift : null;
  const col = (k, label, v, goal, unit) => { const pct = goal > 0 ? Math.min(100, v / goal * 100) : 0; const over = goal > 0 && v > goal * 1.05; return `<div class="mcol"><div class="vbar ${over ? 'over' : ''}"><div style="height:${pct}%;background:var(--${k})"></div></div><div class="mcol-l">${label}</div><div class="mcol-v">${num(r0(v))}<small> / ${num(goal)}${unit}</small></div></div>`; };

  const desk = isDesk(), chartH = desk ? 190 : 120;
  const header = `<header class="top"><div><div class="eyebrow">${DOW_LONG[new Date().getDay()]}, ${prettyDate(d, { full: true, noWeekday: true })}</div><h1>${greet}${name ? ', ' + esc(name.split(' ')[0]) : ''}</h1></div>
    <div class="row">${syncDot}<button class="icon-btn" data-a="${A(openSettings)}" aria-label="Settings">${icon('gear')}</button></div></header>`;
  const nutri = `<div class="card nutri press" data-a="${A(() => go('diary'))}">
    <div class="nutri-top"><div><div class="label">Calories ${left >= 0 ? 'remaining' : 'over'}</div><div class="nutri-big">${num(Math.abs(r0(left)))}<small>kcal</small></div></div>
      <div class="right muted small" style="text-align:right">${num(r0(t.cal))} eaten<br>${num(tg.cal)} target</div></div>
    <div class="macro-cols">${col('p', 'Calories', t.cal, tg.cal, '').replace('var(--p)', 'var(--text)')}${col('p', 'Protein', t.p, tg.p, 'g')}${col('f', 'Fat', t.f, tg.f, 'g')}${col('c', 'Carbs', t.c, tg.c, 'g')}</div>
  </div>`;
  const quick = `<div class="row gap quick-row">
    <button class="qbtn" data-a="${A(() => openAdd())}">${icon('search', 20)}<span>Search</span></button>
    <button class="qbtn" data-a="${A(() => openAdd({ tab: 'scan' }))}">${icon('barcode', 20)}<span>Scan</span></button>
    <button class="qbtn" data-a="${A(() => openAdd({ tab: 'quick' }))}">${icon('bolt', 20)}<span>Quick</span></button>
    <button class="qbtn" data-a="${A(() => openAdd({ tab: 'ai' }))}">${icon('spark', 20)}<span>AI</span></button>
  </div>`;
  const insightTiles = () => `<div class="tiles">
    <div class="card tile" data-a="${A(() => go('progress', 'energy'))}"><div class="label">${icon('fire', 15)} Expenditure</div><div class="tile-v">${num(tdeeOn(d))}<small> kcal</small></div><div class="tile-sub">Data quality ${dataQuality(d).score}%</div>${sparkline(tdeeSeries, 'var(--warn)')}</div>
    <div class="card tile" data-a="${A(() => go('progress', 'weight'))}"><div class="label">${icon('scale', 15)} Trend weight</div><div class="tile-v">${kg ? num(kgTo(kg, u), 1) : '–'}<small> ${wUnit(u)}</small></div>
      <div class="tile-sub">${rate != null ? `${rate >= 0 ? '+' : ''}${num(kgTo(rate, u), 2)} ${wUnit(u)}/wk` : 'Log weight to start'}</div>${(() => { const n = waterNote(); return n && Math.abs(n.kg) >= 0.05 ? `<div class="tile-sub">${icon('drop', 11)} ${n.kg > 0 ? '+' : ''}${num(kgTo(n.kg, u), 1)} water left out</div>` : n?.holding ? `<div class="tile-sub">${icon('drop', 11)} ${esc(n.labels.join(', ') || 'Water')}: on hold</div>` : ''; })()}${sparkline(last30.map(p => p.y), 'var(--blue)')}</div>
    <div class="card tile" data-a="${A(() => go('train'))}"><div class="label">${icon('dumbbell', 15)} Lifting</div><div class="tile-v">${liftWeek.n}<small> this week</small></div>
      <div class="tile-sub">${lastLift ? `Last: ${esc(lastLift.title || 'Workout')} · ${prettyDate(lastLift.date)}` : 'No workouts yet'}</div>${sparkline(weekly(8).map(w => w.vol), 'var(--ok)')}</div>
    <div class="card tile" data-a="${A(() => go('diary'))}"><div class="label">${icon('target', 15)} Avg intake</div><div class="tile-v">${avgCal ? num(avgCal) : '–'}<small> kcal</small></div><div class="tile-sub">${last7.length}/7 days logged · protein ${pHit}/${last7.length || 0}</div>${sparkline(wk.map(x => isLogged(x) ? dayTotals(x).cal : null), 'var(--c)')}</div>
  </div>`;
  const calWeek = () => `<div class="card"><div class="card-head"><h3>Calories this week</h3><span class="muted small">dashed = target</span></div>
    ${barChart(wk.map(x => { const c = r0(dayTotals(x).cal), g = targetsOn(x).cal; return { x, y: c, color: x === d ? 'var(--faint)' : Math.abs(c - g) <= g * 0.1 ? 'var(--ok)' : c > g ? 'var(--warn)' : 'var(--blue)' }; }), { height: chartH, target: tg.cal, color: 'var(--text)', tipFmt: v => `${num(v)} kcal`, labels: x => x === d ? 'Today' : DOW_LONG[parseD(x).getDay()].slice(0, 3) })}
    <div class="legend"><span><i style="background:var(--ok)"></i>On target</span><span><i style="background:var(--warn)"></i>Over</span><span><i style="background:var(--blue)"></i>Under</span><span><i style="background:var(--faint)"></i>Today</span></div></div>`;
  const weightCard = () => last30.length > 2 ? `<div class="card press" data-a="${A(() => go('progress', 'weight'))}"><div class="card-head"><h3>Weight trend</h3><span class="muted small">30 days</span></div>
    ${lineChart([{ points: last30, color: 'var(--blue)', area: true }], { height: chartH, tipFmt: v => `${num(v, 1)} ${wUnit(u)}` })}
    </div>` : '';
  const trackerTiles = () => `<div class="tiles">
    <div class="card tile" data-a="${A(() => openWater())}"><div class="label">${icon('drop', 15)} Water</div><div class="tile-v">${num(mlTo(water, u))}<small> / ${num(mlTo(wGoal, u))} ${waterUnit(u)}</small></div>
      ${miniBar(water, wGoal, 'var(--water)')}<button class="chip mt" style="align-self:flex-start" data-a="${A((el, e) => { e.stopPropagation(); addWater(d, u === 'metric' ? 250 : 236.6); })}">+ ${u === 'metric' ? '250 ml' : '8 oz'}</button></div>
    <div class="card tile" data-a="${A(() => openSteps())}"><div class="label">${icon('walk', 15)} Steps</div><div class="tile-v">${num(steps)}<small> / ${num(sGoal)}</small></div>${miniBar(steps, sGoal, 'var(--ok)')}${/health|part/.test(st.steps?.[d]?.src) ? `<div class="tile-sub">from ${stepSource(st.steps[d])}</div>` : ''}</div>
    <div class="card tile" data-a="${A(openFasting)}"><div class="label">${icon('clock', 15)} Fasting</div>
      ${fast ? `<div class="tile-v" id="fast-tick">${mmss((Date.now() - fast.start) / 1000)}</div><div class="tile-sub">${fast.hours}h goal</div>` : `<div class="tile-v muted">Off</div><div class="tile-sub">Tap to start a fast</div>`}</div>
    ${(() => { const k = myStreaks(); return k.lifts || k.gw
      ? `<div class="card tile" data-a="${A(() => openStreaks())}"><div class="label">${flameSVG(k.gw * 7, k.gymState, 14)} Gym streak</div><div class="tile-v">${k.gw}<small> wk${k.gw === 1 ? '' : 's'}</small></div><div class="tile-sub">${flameSVG(k.n, k.logState, 11)} ${k.n}-day food log</div></div>`
      : `<div class="card tile" data-a="${A(() => openStreaks())}"><div class="label">${flameSVG(k.n, k.logState, 14)} Streak</div><div class="tile-v">${k.n}<small> day${k.n === 1 ? '' : 's'}</small></div><div class="tile-sub">${k.logState === 'lit' ? 'Logged today' : 'Log food to keep it'}</div></div>`; })()}
  </div>`;
  const cardio = () => `<div class="card press" data-a="${A(() => go('train'))}">
    <div class="card-head"><h3>Cardio fitness</h3>${vo2 ? `<span class="pill">VO2 ${num(vo2, 1)} · ${vo2Category(vo2).label}</span>` : ''}</div>
    ${nx ? `<div class="row between"><div><div class="muted small">${nx.date === today() ? 'Today' : prettyDate(nx.date)} · Week ${nx.week}</div><b>${esc(WORKOUTS[nx.workoutId].name)}</b> <span class="muted small">${workoutMinutes(WORKOUTS[nx.workoutId])} min</span></div>
      <button class="btn sm" data-a="${A((el, e) => { e.stopPropagation(); startTimer(nx.workoutId, { programKey: nx.key }); })}">${icon('play', 14)} Start</button></div>`
      : `<p class="muted small" style="margin:0">${vo2 ? 'Pick a HIIT program to keep improving.' : 'Test your VO2 max and follow a HIIT program in Train › Cardio.'}</p>`}
  </div>`;
  const insightLine = () => avgCal ? `<p class="muted small" style="padding:0 4px">${insight(avgCal, tg, pHit, last7.length)}</p>` : '';

  // desktop: everything at once, as a two-column dashboard (no "Insights & trackers" toggle)
  if (desk) return `${header}${nextActionHTML()}
    ${dcols([
      `${nutri}${stepLineHTML()}${goalLineHTML(proj, u)}${quick}${shortcutsHTML()}${calWeek()}${weightCard()}${tipsHTML()}${reviewHTML()}`,
      `${insightTiles()}${trackerTiles()}${healthCardHTML()}${recoveryCardHTML(true)}${cardio()}${insightLine()}${achievementsHTML(true)}`,
    ])}`;

  return `${header}

  ${nextActionHTML()}

  ${nutri}
  ${stepLineHTML()}
  ${goalLineHTML(proj, u)}

  ${quick}
  ${shortcutsHTML()}
  ${recoveryCardHTML(true)}

  <button class="more-toggle" data-a="${A(() => { todayUI.more = !todayUI.more; localStorage.setItem('pf:todayMore', todayUI.more ? '1' : '0'); window.dispatchEvent(new Event('pf:render')); })}">
    <span>${todayUI.more ? 'Hide insights & trackers' : 'Insights & trackers'}</span><span class="muted small">${todayUI.more ? '' : 'expenditure, weight, water, steps, cardio…'}</span>${icon('chevD', 18).replace('<svg', `<svg style="transform:rotate(${todayUI.more ? 180 : 0}deg)"`)}</button>
  ${todayUI.more ? `<div class="more-body">

  <div class="section-title">Insights</div>
  ${insightTiles()}

  ${calWeek()}

  ${weightCard()}

  ${trackerTiles()}
  ${healthCardHTML()}

  ${cardio()}

  ${insightLine()}
  ${tipsHTML()}${reviewHTML()}
  ${achievementsHTML(true)}
  </div>` : ''}
  `;
}

function insight(avgCal, tg, pHit, n) {
  const diff = avgCal - tg.cal;
  if (n < 4) return 'Log more days this week for a clearer picture.';
  if (pHit < n / 2) return 'Protein is your biggest lever: try adding a lean protein to each meal.';
  if (Math.abs(diff) < tg.cal * 0.05) return 'You’re right on target. Consistency like this is what drives results.';
  if (diff > 0) return `You’re averaging ${num(diff)} kcal above target. Your coach will adapt, but small swaps add up.`;
  return `You’re averaging ${num(-diff)} kcal under target. Under-eating hurts training; make sure you’re fueling.`;
}

/** One quiet line: when you'd hit your goal weight at how you're eating and training now. Tap for the math. */
function goalLineHTML(proj, u) {
  const plan = S().plan;
  if (!plan || plan.goal === 'maintain') return '';
  if (!plan.targetWeightKg) return `<button class="goal-line" data-a="${A(() => openSettings())}">${icon('target', 14)}<span>Set a goal weight to see when you'll get there</span></button>`;
  const goal = `${num(kgTo(plan.targetWeightKg, u), 1)} ${wUnit(u)}`;
  if (!proj) return '';
  if (proj.reached) return `<div class="goal-line done">${icon('check', 14)}<span>Goal of ${goal} reached</span></div>`;
  const open = `data-a="${A(() => openGoalMath(u))}"`;
  if (proj.stalled) return `<button class="goal-line" ${open}>${icon('target', 14)}<span>${goal} goal · <b>not getting closer</b> at this pace</span>${icon('chevR', 13)}</button>`;
  const w = proj.weeks, when = w < 1.5 ? `~${Math.max(1, Math.round(w * 7))} days` : w < 9 ? `~${Math.round(w)} weeks` : `~${Math.round(w / 4.35)} months`;
  return `<button class="goal-line" ${open}>${icon('target', 14)}<span>${goal} goal · <b>${when}</b> (${shortDate(proj.date)}) at this pace</span>${icon('chevR', 13)}</button>`;
}
function openGoalMath(u) {
  const proj = goalProjection(), e = proj?.eb; if (!e) return;
  const wu = wUnit(u), rate = kgTo(proj.perWeek, u);
  const row = (l, v, sub = '') => `<div class="row between recov-row"><span>${l}${sub ? `<br><span class="muted tiny">${sub}</span>` : ''}</span><b>${v}</b></div>`;
  sheet(s => `${sheetHead('Your pace', s)}<div class="pad">
    <div class="card">${row('Eating', `${num(e.intake)} kcal/day`, e.fromLogs ? `average of ${e.loggedDays} logged days` : 'your target (log 3+ days to use real intake)')}
      ${row('Everyday burn', `${num(e.base)} kcal`, 'your expenditure without workouts')}
      ${row('Lifting', `+${num(e.lift)} kcal/day`, `last ${e.days} days`)}
      ${row('Cardio', `+${num(e.cardio)} kcal/day`, `last ${e.days} days`)}
      ${Math.abs(e.steps) >= 5 ? row('Steps', `${e.steps > 0 ? '+' : '−'}${num(Math.abs(e.steps))} kcal/day`, `last ${e.days} days against the month before`) : ''}
      ${row('Total burn', `${num(e.burn)} kcal/day`)}</div>
    <div class="card center"><div class="muted small">${e.intake < e.burn ? 'Deficit' : 'Surplus'} ${num(Math.abs(e.intake - e.burn))} kcal/day</div>
      <div class="vo2-big" style="font-size:30px">${rate > 0 ? '+' : ''}${num(rate, 2)} ${wu}/wk</div>
      <div class="muted small">${proj.stalled ? 'At this pace you are not moving toward your goal.' : `Goal ${num(kgTo(S().plan.targetWeightKg, u), 1)} ${wu} around <b>${prettyDate(proj.date)}</b>`}</div></div>
    <p class="muted tiny center">Updates every time you log food, a workout or cardio. More lifting or cardio, or eating less, moves the date closer.</p></div>`);
}
