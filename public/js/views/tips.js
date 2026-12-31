// Short AI coaching tips on the Today screen: at most 3 one-liners, fetched only when you tap, cached for the day.
import { S, getAuth, apiFetch } from '../store.js';
import { A, icon, toast } from '../ui.js';
import { esc, today, addDays, dateRange, avg, r0, r1 } from '../util.js';
import { dayTotals, targetsOn, baseTargetsOn, trendSeries, isLogged, stepsOn } from '../calc.js';
import { googleOn } from '../steps.js';
import { index, liftSets, liftVolume, prsFor, weekStart, blockOn } from '../lift.js';
import { PHASES, phaseOf } from '../goals.js';

const KEY = 'pf:tips';
const st = { busy: false };
const load = () => { try { const t = JSON.parse(localStorage.getItem(KEY) || 'null'); return t?.date === today() ? t : null; } catch { return null; } };
const aiOn = () => { try { return !!JSON.parse(localStorage.getItem('pf:cfg') || '{}').ai; } catch { return false; } };

// Google Health's rules: its steps, and the calories that follow them, don't go to the AI
const avgSteps = days => r0(avg(days.filter(d => !S().steps[d]?.source).map(stepsOn).filter(Boolean)) || 0) || undefined;
const targetFor = d => (googleOn() ? baseTargetsOn : targetsOn)(d);

/** A compact, numbers-only picture of the last 14 days (nothing personal like names). */
export function tipsSummary() {
  const s = S(), d = today();
  const days = dateRange(addDays(d, -14), addDays(d, -1));
  const logged = days.filter(isLogged);
  const tg = targetFor(d);
  const tot = logged.map(dayTotals);
  const tr = trendSeries();
  const wDays = days.filter(x => tr[x] != null);
  const lifts = index().lifts.filter(l => l.date >= days[0]);
  const prevLifts = index().lifts.filter(l => l.date >= addDays(d, -28) && l.date < days[0]);
  const cardio = (s.workouts ? Object.values(s.workouts) : []).filter(w => !w.del && w.date >= days[0]);
  return {
    goal: s.plan?.goal, goalType: PHASES[phaseOf(s.plan)]?.label, specializing: blockOn()?.b.focus, goalRatePctPerWeek: s.plan?.ratePct, sex: s.profile?.sex, units: s.profile?.units,
    dailyTargets: { kcal: tg.cal, protein_g: tg.p, carbs_g: tg.c, fat_g: tg.f },
    daysLogged: `${logged.length} of 14`,
    avgIntake: tot.length ? { kcal: r0(avg(tot.map(t => t.cal))), protein_g: r0(avg(tot.map(t => t.p))), carbs_g: r0(avg(tot.map(t => t.c))), fat_g: r0(avg(tot.map(t => t.f))), fiber_g: r0(avg(tot.map(t => t.fiber || 0))) } : null,
    proteinTargetHitDays: logged.filter(x => dayTotals(x).p >= targetsOn(x).p * 0.95).length,
    trendWeightKg: wDays.length > 1 ? { start: r1(tr[wDays[0]]), end: r1(tr[wDays.at(-1)]) } : null,
    strength: { workouts: lifts.length, workSets: lifts.reduce((a, l) => a + liftSets(l), 0), volumeKg: r0(lifts.reduce((a, l) => a + liftVolume(l), 0)), previous14DaysVolumeKg: r0(prevLifts.reduce((a, l) => a + liftVolume(l), 0)) },
    cardioSessions: cardio.length, avgSteps: avgSteps(days),
  };
}

export function tipsHTML() {
  if (!aiOn() || !getAuth()) return '';
  const t = load();
  if (t?.hidden) return '';
  const get = async () => {
    if (!navigator.onLine) return toast('Tips need internet');
    st.busy = true; window.dispatchEvent(new Event('pf:render'));
    try {
      const r = await apiFetch('/api/ai/tips', { method: 'POST', body: { summary: tipsSummary() } });
      localStorage.setItem(KEY, JSON.stringify({ date: today(), tips: r.tips || [] }));
      if (!r.tips?.length) toast('No tips right now');
    } catch (e) { toast(e.message); }
    st.busy = false; window.dispatchEvent(new Event('pf:render'));
  };
  const hide = () => { localStorage.setItem(KEY, JSON.stringify({ ...(t || {}), date: today(), hidden: true })); window.dispatchEvent(new Event('pf:render')); };
  if (!t?.tips?.length) return `<div class="tip-card"><span class="tip-ico">${icon('spark', 15)}</span><span class="grow muted small">Quick AI tips from your last 2 weeks</span>
    <button class="chip mini" ${st.busy ? 'disabled' : ''} data-a="${A(get)}">${st.busy ? '<span class="spinner"></span>' : 'Get tips'}</button></div>`;
  return `<div class="tip-card open"><div class="row between"><span class="label">${icon('spark', 15)} AI tips</span><button class="link small muted" data-a="${A(hide)}">Hide today</button></div>
    <ul class="tips">${t.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
}

// ---------- weekly review: three lines about the last 7 days ----------
const RKEY = 'pf:review';
const rst = { busy: false };
function weekNums(a, b) {
  const s = S();
  const days = dateRange(a, b), logged = days.filter(isLogged), tot = logged.map(dayTotals);
  const tr = trendSeries(), wd = days.filter(x => tr[x] != null);
  const lifts = index().lifts.filter(l => l.date >= a && l.date <= b);
  const cardio = Object.values(s.workouts || {}).filter(w => !w.del && w.date >= a && w.date <= b);
  return {
    daysLogged: `${logged.length} of 7`, avgKcal: tot.length ? r0(avg(tot.map(t => t.cal))) : null, avgProtein_g: tot.length ? r0(avg(tot.map(t => t.p))) : null,
    proteinTargetHitDays: logged.filter(x => dayTotals(x).p >= targetsOn(x).p * 0.95).length,
    trendWeightKg: wd.length > 1 ? { start: r1(tr[wd[0]]), end: r1(tr[wd.at(-1)]) } : null,
    workouts: lifts.length, workSets: lifts.reduce((x, l) => x + liftSets(l), 0), volumeKg: r0(lifts.reduce((x, l) => x + liftVolume(l), 0)),
    prs: lifts.reduce((x, l) => x + prsFor(l.id).length, 0), cardioSessions: cardio.length, cardioMinutes: r0(cardio.reduce((x, c) => x + (c.minutes || 0), 0)),
    avgSteps: avgSteps(days),
  };
}
export function reviewSummary() {
  const d = today(), tg = targetFor(d);
  return { goal: S().plan?.goal, goalType: PHASES[phaseOf(S().plan)]?.label, dailyTargets: { kcal: tg.cal, protein_g: tg.p }, last7Days: weekNums(addDays(d, -7), addDays(d, -1)), previous7Days: weekNums(addDays(d, -14), addDays(d, -8)) };
}
export function reviewHTML() {
  if (!aiOn() || !getAuth()) return '';
  const wk = weekStart(today());
  let r = null; try { r = JSON.parse(localStorage.getItem(RKEY) || 'null'); } catch { }
  if (r?.week !== wk) r = null;
  if (r?.hidden) return '';
  const get = async () => {
    if (!navigator.onLine) return toast('The review needs internet');
    rst.busy = true; window.dispatchEvent(new Event('pf:render'));
    try {
      const res = await apiFetch('/api/ai/review', { method: 'POST', body: { summary: reviewSummary() } });
      localStorage.setItem(RKEY, JSON.stringify({ week: wk, lines: res.lines || [] }));
    } catch (e) { toast(e.message); }
    rst.busy = false; window.dispatchEvent(new Event('pf:render'));
  };
  const hide = () => { localStorage.setItem(RKEY, JSON.stringify({ ...(r || {}), week: wk, hidden: true })); window.dispatchEvent(new Event('pf:render')); };
  if (!r?.lines?.length) return `<div class="tip-card"><span class="tip-ico">${icon('chart', 15)}</span><span class="grow muted small">Your week in 3 lines</span>
    <button class="chip mini" ${rst.busy ? 'disabled' : ''} data-a="${A(get)}">${rst.busy ? '<span class="spinner"></span>' : 'Review'}</button></div>`;
  const labels = ['Food', 'Training', 'Next week'];
  return `<div class="tip-card open"><div class="row between"><span class="label">${icon('chart', 15)} Week in review</span><button class="link small muted" data-a="${A(hide)}">Hide</button></div>
    <div class="review">${r.lines.map((x, i) => `<div><b>${labels[i] || ''}</b><span>${esc(x)}</span></div>`).join('')}</div></div>`;
}
