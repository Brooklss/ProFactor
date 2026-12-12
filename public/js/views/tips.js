// Short AI coaching tips on the Today screen: at most 3 one-liners, fetched only when you tap, cached for the day.
import { S, getAuth, apiFetch } from '../store.js';
import { A, icon, toast } from '../ui.js';
import { esc, today, addDays, dateRange, avg, r0, r1 } from '../util.js';
import { dayTotals, targetsOn, trendSeries, isLogged, stepsOn } from '../calc.js';
import { index, liftSets, liftVolume } from '../lift.js';

const KEY = 'pf:tips';
const st = { busy: false };
const load = () => { try { const t = JSON.parse(localStorage.getItem(KEY) || 'null'); return t?.date === today() ? t : null; } catch { return null; } };
const aiOn = () => { try { return !!JSON.parse(localStorage.getItem('pf:cfg') || '{}').ai; } catch { return false; } };

/** A compact, numbers-only picture of the last 14 days (nothing personal like names). */
export function tipsSummary() {
  const s = S(), d = today();
  const days = dateRange(addDays(d, -14), addDays(d, -1));
  const logged = days.filter(isLogged);
  const tg = targetsOn(d);
  const tot = logged.map(dayTotals);
  const tr = trendSeries();
  const wDays = days.filter(x => tr[x] != null);
  const lifts = index().lifts.filter(l => l.date >= days[0]);
  const prevLifts = index().lifts.filter(l => l.date >= addDays(d, -28) && l.date < days[0]);
  const cardio = (s.workouts ? Object.values(s.workouts) : []).filter(w => !w.del && w.date >= days[0]);
  return {
    goal: s.plan?.goal, goalRatePctPerWeek: s.plan?.ratePct, sex: s.profile?.sex, units: s.profile?.units,
    dailyTargets: { kcal: tg.cal, protein_g: tg.p, carbs_g: tg.c, fat_g: tg.f },
    daysLogged: `${logged.length} of 14`,
    avgIntake: tot.length ? { kcal: r0(avg(tot.map(t => t.cal))), protein_g: r0(avg(tot.map(t => t.p))), carbs_g: r0(avg(tot.map(t => t.c))), fat_g: r0(avg(tot.map(t => t.f))), fiber_g: r0(avg(tot.map(t => t.fiber || 0))) } : null,
    proteinTargetHitDays: logged.filter(x => dayTotals(x).p >= targetsOn(x).p * 0.95).length,
    trendWeightKg: wDays.length > 1 ? { start: r1(tr[wDays[0]]), end: r1(tr[wDays.at(-1)]) } : null,
    strength: { workouts: lifts.length, workSets: lifts.reduce((a, l) => a + liftSets(l), 0), volumeKg: r0(lifts.reduce((a, l) => a + liftVolume(l), 0)), previous14DaysVolumeKg: r0(prevLifts.reduce((a, l) => a + liftVolume(l), 0)) },
    cardioSessions: cardio.length, avgSteps: r0(avg(days.map(stepsOn).filter(Boolean)) || 0),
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
