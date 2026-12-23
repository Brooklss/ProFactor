// Builds the full Excel export: every kind of data gets its own sheet.
import { S, list } from './store.js';
import { today, dateRange, r1 } from './util.js';
import { dayTotals, targetsOn, trendSeries, dayStatus, NUTRIENTS } from './calc.js';
import { exInfo, e1rm, liftVolume, liftSets, liftReps, liftMinutes, isWork } from './lift.js';
import { recipeFood } from './foods.js';
import { makeXlsx } from './xlsx.js';

const LB = 2.20462;
const n1 = v => (v == null || v === '' || !isFinite(+v) ? '' : Math.round(+v * 10) / 10);
const n0 = v => (v == null || v === '' || !isFinite(+v) ? '' : Math.round(+v));
const pad = x => String(x).padStart(2, '0');
const stamp = ms => { if (!ms) return ''; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const byDate = arr => [...arr].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.t || a.start || 0) - (b.t || b.start || 0));
const SET_TYPE = { w: 'Warm-up', n: 'Normal', d: 'Drop set', f: 'Failure', l: 'Lengthened partials' };

export function buildWorkbook() {
  const st = S();
  const sheets = [];
  const entries = byDate(list('entries'));
  const weights = byDate(list('weights')), bodyfat = byDate(list('bodyfat'));
  const lifts = byDate(list('lifts')), cardio = byDate(list('workouts'));
  const water = Object.fromEntries(list('water').map(w => [w.date, w.ml]));
  const steps = Object.fromEntries(list('steps').map(w => [w.date, w.n]));
  const notes = Object.fromEntries(list('notes').map(w => [w.date, w.text]));
  const wmap = Object.fromEntries(weights.map(w => [w.date, w.kg]));
  const bfmap = Object.fromEntries(bodyfat.map(w => [w.date, w.pct]));
  const trend = trendSeries();

  // ---- daily summary across every day that has any data ----
  const all = [...entries, ...weights, ...lifts, ...cardio, ...list('water'), ...list('steps')].map(x => x.date).filter(Boolean).sort();
  if (all.length) {
    const rows = [['Date', 'Day status', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Fiber (g)', 'Sodium (mg)', 'Target kcal', 'Target protein (g)', 'Target carbs (g)', 'Target fat (g)',
      'Scale weight (kg)', 'Trend weight (kg)', 'Body fat %', 'Water (ml)', 'Steps', 'Workouts', 'Lifting volume (kg)', 'Cardio minutes', 'Note']];
    for (const d of dateRange(all[0], all[all.length - 1] > today() ? all[all.length - 1] : today())) {
      const t = dayTotals(d), tg = targetsOn(d);
      const dl = lifts.filter(l => l.date === d), dc = cardio.filter(c => c.date === d);
      const any = t.cal || wmap[d] || dl.length || dc.length || water[d] || steps[d] || notes[d];
      if (!any) continue;
      rows.push([d, dayStatus(d), n0(t.cal), n1(t.p), n1(t.c), n1(t.f), n1(t.fiber), n0(t.sodium), n0(tg.cal), n0(tg.p), n0(tg.c), n0(tg.f),
        n1(wmap[d]), n1(trend[d]), n1(bfmap[d]), n0(water[d]), n0(steps[d]), dl.length + dc.length || '', n0(dl.reduce((a, l) => a + liftVolume(l), 0)) || '',
        n0(dc.reduce((a, c) => a + (c.minutes || 0), 0)) || '', notes[d] || '']);
    }
    sheets.push({ name: 'Daily summary', rows });
  }

  // ---- food log with every nutrient that appears ----
  const nk = Object.keys(NUTRIENTS).filter(k => entries.some(e => e.n?.[k] > 0));
  sheets.push({ name: 'Food log', rows: [['Date', 'Meal', 'Food', 'Brand / source', 'Amount', 'Unit', 'Grams', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', ...nk.map(k => `${NUTRIENTS[k].label} (${NUTRIENTS[k].unit})`), 'Logged at'],
    ...entries.map(e => [e.date, e.meal, e.name, e.food?.brand || (e.quick ? 'Quick add' : ''), n1(e.qty), e.unit, n0(e.grams), n0(e.n?.cal), n1(e.n?.p), n1(e.n?.c), n1(e.n?.f), ...nk.map(k => n1(e.n?.[k])), stamp(e.t)])] });

  sheets.push({ name: 'Weight', rows: [['Date', 'Weight (kg)', 'Weight (lb)', 'Trend (kg)', 'Body fat %'], ...weights.map(w => [w.date, n1(w.kg), n1(w.kg * LB), n1(trend[w.date]), n1(bfmap[w.date])])] });
  const onlyBf = bodyfat.filter(b => wmap[b.date] == null);
  if (onlyBf.length) sheets.push({ name: 'Body fat', rows: [['Date', 'Body fat %'], ...onlyBf.map(b => [b.date, n1(b.pct)])] });
  const meas = byDate(list('measurements'));
  const mk = ['waist', 'hips', 'chest', 'neck', 'arm', 'thigh', 'calf'].filter(k => meas.some(m => m[k]));
  if (meas.length) sheets.push({ name: 'Measurements', rows: [['Date', ...mk.map(k => `${k[0].toUpperCase() + k.slice(1)} (cm)`)], ...meas.map(m => [m.date, ...mk.map(k => n1(m[k]))])] });
  const wl = byDate(list('water')), sl = byDate(list('steps'));
  if (wl.length) sheets.push({ name: 'Water', rows: [['Date', 'Water (ml)'], ...wl.map(w => [w.date, n0(w.ml)])] });
  if (sl.length) sheets.push({ name: 'Steps', rows: [['Date', 'Steps'], ...sl.map(w => [w.date, n0(w.n)])] });

  // ---- strength ----
  if (lifts.length) {
    sheets.push({ name: 'Workouts', rows: [['Date', 'Workout', 'Started', 'Finished', 'Minutes', 'Exercises', 'Work sets', 'Reps', 'Volume (kg)', 'Volume (lb)', 'Notes'],
      ...lifts.map(l => [l.date, l.title || 'Workout', stamp(l.start), stamp(l.end), n0(liftMinutes(l)), (l.ex || []).length, liftSets(l), liftReps(l), n0(liftVolume(l)), n0(liftVolume(l) * LB), l.notes || ''])] });
    const rows = [['Date', 'Workout', 'Exercise', 'Muscle', 'Equipment', 'Set', 'Set type', 'Weight (kg)', 'Weight (lb)', 'Reps', 'Partials after', 'Seconds', 'Distance (m)', 'RPE', 'Est. 1RM (kg)', 'Exercise note']];
    for (const l of lifts) for (const e of l.ex || []) {
      const info = exInfo(e.n); let k = 0;
      for (const s of e.sets || []) rows.push([l.date, l.title || 'Workout', e.n, info.muscle, info.equip, isWork(s) ? ++k : 'W', SET_TYPE[s.t] || 'Normal', n1(s.w), s.w ? n1(s.w * LB) : '', n0(s.r), s.p || '', n0(s.sec), n0(s.dist), s.rpe || '', s.w > 0 && s.r > 0 && s.t !== 'l' ? n1(e1rm(s.w, s.r)) : '', e.note || '']);
    }
    sheets.push({ name: 'Sets', rows });
  }
  const routines = list('routines');
  if (routines.length) sheets.push({ name: 'Routines', rows: [['Routine', 'Order', 'Exercise', 'Sets', 'Rep range', 'Rest (s)'], ...routines.flatMap(r => (r.ex || []).map((e, i) => [r.name, i + 1, e.n, e.sets, e.lo ? `${e.lo}–${e.hi}` : '', e.rest || '']))] });
  const cex = list('exercises');
  if (cex.length) sheets.push({ name: 'Custom exercises', rows: [['Name', 'Muscle', 'Equipment', 'Tracks'], ...cex.map(e => [e.name, e.muscle, e.equip, { wr: 'Weight & reps', bw: 'Bodyweight reps', dur: 'Duration', car: 'Distance & time' }[e.type] || e.type])] });

  // ---- cardio, HIIT and VO2 max ----
  if (cardio.length) sheets.push({ name: 'Cardio & HIIT', rows: [['Date', 'Session', 'Kind', 'Activity', 'Minutes', 'Distance', 'Avg HR', 'Max HR', 'RPE', 'Calories', 'Zone 1 min', 'Zone 2 min', 'Zone 3 min', 'Zone 4 min', 'Zone 5 min', 'Notes'],
    ...cardio.map(c => [c.date, c.name, c.kind === 'hiit' ? 'HIIT' : 'Cardio', c.modality || '', n0(c.minutes), n1(c.distance), n0(c.avgHr), n0(c.maxHr), c.rpe || '', n0(c.kcal), ...[0, 1, 2, 3, 4].map(i => n1(c.zoneMin?.[i])), c.notes || ''])] });
  const vo2 = byDate(list('vo2tests'));
  if (vo2.length) sheets.push({ name: 'VO2 max', rows: [['Date', 'Method', 'VO2 max (ml/kg/min)'], ...vo2.map(v => [v.date, v.method, n1(v.vo2)])] });

  // ---- coaching ----
  const ck = byDate(list('checkins'));
  if (ck.length) sheets.push({ name: 'Check-ins', rows: [['Date', 'Expenditure (kcal)', 'Trend weight (kg)', 'Target kcal', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Type'], ...ck.map(c => [c.date, n0(c.tdee), n1(c.trendKg), n0(c.targets?.cal), n0(c.targets?.p), n0(c.targets?.c), n0(c.targets?.f), c.initial ? 'Start' : 'Weekly'])] });
  const fasts = list('fasts').sort((a, b) => a.start - b.start);
  if (fasts.length) sheets.push({ name: 'Fasts', rows: [['Started', 'Ended', 'Goal (h)', 'Actual (h)'], ...fasts.map(f => [stamp(f.start), stamp(f.end), n0(f.hours), n1((f.end - f.start) / 36e5)])] });
  const nl = byDate(list('notes'));
  if (nl.length) sheets.push({ name: 'Notes', rows: [['Date', 'Note'], ...nl.map(x => [x.date, x.text])] });

  // ---- foods, recipes, saved meals ----
  const foods = list('foods');
  if (foods.length) sheets.push({ name: 'My foods', rows: [['Name', 'Brand', 'Barcode', 'kcal / 100 g', 'Protein / 100 g', 'Carbs / 100 g', 'Fat / 100 g', 'Servings'],
    ...foods.map(f => [f.name, f.brand || '', f.barcode || '', n0(f.per100?.cal), n1(f.per100?.p), n1(f.per100?.c), n1(f.per100?.f), (f.servings || []).map(s => `${s.label} = ${n0(s.g)} g`).join('; ')])] });
  const recs = list('recipes');
  if (recs.length) {
    sheets.push({ name: 'Recipes', rows: [['Recipe', 'Servings', 'Ingredients', 'kcal / serving', 'Protein / serving', 'Carbs / serving', 'Fat / serving'], ...recs.map(r => {
      const f = recipeFood(r), g = f?.servings?.[0]?.g || 0, k = v => n1((f?.per100?.[v] || 0) * g / 100);
      return [r.name, r.servings, (r.items || []).length, k('cal'), k('p'), k('c'), k('f')];
    })] });
    sheets.push({ name: 'Recipe ingredients', rows: [['Recipe', 'Ingredient', 'Grams', 'Calories'], ...recs.flatMap(r => (r.items || []).map(it => [r.name, it.food?.name || '', n0(it.grams), n0((it.food?.per100?.cal || 0) * (it.grams || 0) / 100)]))] });
  }
  const sm = list('savedMeals');
  if (sm.length) sheets.push({ name: 'Saved meals', rows: [['Meal', 'Food', 'Amount', 'Unit', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)'], ...sm.flatMap(m => (m.items || []).map(it => [m.name, it.name, n1(it.qty), it.unit, n0(it.n?.cal), n1(it.n?.p), n1(it.n?.c), n1(it.n?.f)]))] });

  // ---- profile, plan and settings ----
  const kv = [['Section', 'Setting', 'Value']];
  const add = (sec, obj) => { for (const [k, v] of Object.entries(obj || {})) if (k !== 'u' && v != null && typeof v !== 'object') kv.push([sec, k, v]); };
  add('Profile', st.profile); add('Plan', st.plan); add('Settings', st.settings);
  if (st.program) add('Cardio program', st.program);
  kv.push(['Export', 'Exported at', stamp(Date.now())]);
  sheets.push({ name: 'Profile & plan', rows: kv });
  return { blob: makeXlsx(sheets), sheets: sheets.filter(s => s.rows.length > 1).map(s => s.name) };
}
