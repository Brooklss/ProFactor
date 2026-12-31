// Nutrition engine: trend weight, adaptive expenditure, coached targets, nutrient goals,
// daily summaries. Memoized on the store version.
import { S, list, ver } from './store.js';
import { PHASES, phaseOf } from './goals.js';
import { today, addDays, dayDiff, dateRange, weekday, avg, sum, clamp, r0, parseD } from './util.js';

export const KCAL_PER_KG = 7700;

const memo = new Map();
function cached(key, fn) {
  const v = ver();
  const hit = memo.get(key);
  if (hit && hit.v === v) return hit.val;
  const val = fn();
  memo.set(key, { v, val });
  return val;
}

// ---------- profile basics ----------
export function ageOf(p, onDate = today()) {
  if (!p?.birthDate) return p?.age || 30;
  const b = parseD(p.birthDate), d = parseD(onDate);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
}
export const ACTIVITY = {
  sedentary: { label: 'Sedentary', desc: 'Desk job, little exercise', mult: 1.2 },
  light: { label: 'Lightly active', desc: 'Exercise 1-3 days/week', mult: 1.375 },
  moderate: { label: 'Moderately active', desc: 'Exercise 3-5 days/week', mult: 1.55 },
  very: { label: 'Very active', desc: 'Hard exercise 6-7 days/week', mult: 1.725 },
  extra: { label: 'Athlete', desc: 'Physical job + hard training', mult: 1.9 },
};
export function bmr(p, kg, bodyFatPct) {
  if (bodyFatPct > 3 && bodyFatPct < 60) return 370 + 21.6 * kg * (1 - bodyFatPct / 100); // Katch-McArdle
  const base = 10 * kg + 6.25 * (p.heightCm || 170) - 5 * ageOf(p);
  return p.sex === 'female' ? base - 161 : base + 5;
}
export function initialTdee(p, kg) {
  const bf = latestBodyFat();
  return r0(bmr(p, kg, bf) * (ACTIVITY[p.activity]?.mult || 1.4));
}
function latestBodyFat() {
  const l = list('bodyfat').sort((a, b) => (a.date < b.date ? 1 : -1));
  return l[0]?.pct;
}

// ---------- daily intake ----------
const NKEYS = ['cal', 'p', 'c', 'f', 'fiber', 'sugar', 'addsugar', 'satfat', 'transfat', 'mono', 'poly', 'chol', 'sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'zinc', 'vita', 'vitc', 'vitd', 'vite', 'vitk', 'b6', 'b12', 'folate', 'thiamin', 'riboflavin', 'niacin', 'phosphorus', 'selenium', 'alcohol', 'caffeine'];
export { NKEYS };

export function entriesByDate() {
  return cached('ebd', () => {
    const m = {};
    for (const e of list('entries')) (m[e.date] ||= []).push(e);
    for (const k in m) m[k].sort((a, b) => (a.order ?? a.t ?? 0) - (b.order ?? b.t ?? 0));
    return m;
  });
}
export function dayEntries(date) { return entriesByDate()[date] || []; }
export function totals(entries) {
  const t = {};
  for (const k of NKEYS) t[k] = 0;
  for (const e of entries) for (const k of NKEYS) if (e.n?.[k] != null) t[k] += e.n[k];
  return t;
}
export function dayTotals(date) { return cached('dt:' + date, () => totals(dayEntries(date))); }

// A day counts for the algorithm when it has food logged (or was marked complete),
// and wasn't marked incomplete.
export function dayStatus(date) {
  const flag = S().dayflags[date];
  const f = flag && !flag.del ? flag.status : null;
  if (f === 'incomplete') return 'incomplete';
  if (f === 'complete') return 'complete';
  return dayEntries(date).length ? 'logged' : 'empty';
}
export const isLogged = date => { const s = dayStatus(date); return s === 'logged' || s === 'complete'; };

// ---------- weight trend ----------
export function weightMap() {
  return cached('wm', () => {
    const m = {};
    for (const w of list('weights')) if (w.kg > 0) m[w.date] = w.kg;
    return m;
  });
}
export function firstDataDate() {
  return cached('fdd', () => {
    const ds = [...Object.keys(weightMap()), ...Object.keys(entriesByDate())].sort();
    const ps = S().plan?.startDate;
    const cands = [ds[0], ps].filter(Boolean).sort();
    return cands[0] || today();
  });
}
// Exponentially smoothed trend weight, with linear interpolation across missed weigh-ins.
export function trendSeries() {
  return cached('trend', () => smooth(weightMap()));
}
function smooth(wm) {
  {
    const dates = Object.keys(wm).sort();
    const out = {};
    if (!dates.length) return out;
    const end = today() > dates[dates.length - 1] ? today() : dates[dates.length - 1];
    let trend = wm[dates[0]];
    let idx = 0;
    for (const d of dateRange(dates[0], end)) {
      while (idx < dates.length - 1 && dates[idx + 1] <= d) idx++;
      let x;
      if (wm[d] != null) x = wm[d];
      else if (idx < dates.length - 1) {
        const a = dates[idx], b = dates[idx + 1];
        x = wm[a] + (wm[b] - wm[a]) * dayDiff(a, d) / dayDiff(a, b);
      } else x = null; // after last weigh-in: hold
      if (x != null) trend = trend + 0.1 * (x - trend);
      out[d] = trend;
    }
    return out;
  }
}
export function trendOn(date) {
  const t = trendSeries();
  if (t[date] != null) return t[date];
  const ds = Object.keys(t).sort();
  if (!ds.length) return S().plan?.startWeightKg || S().profile?.weightKg || null;
  if (date < ds[0]) return t[ds[0]];
  return t[ds[ds.length - 1]];
}
export const currentWeight = () => trendOn(today());

// ---------- water-weight events ----------
// Creatine, going low-carb, illness etc. move the scale without any change in fat or muscle. Each event either
// 'shift's weight for as long as it lasts (creatine adds water to muscle, low-carb drains glycogen water), which we
// measure and subtract, or 'pause's: weigh-ins in that window are ignored. Either way the expenditure estimate is
// held while the scale is settling, so check-ins don't mistake water for eating more or less than you burn.
export const WATER_EVENTS = {
  creatine: { label: 'Started creatine', short: 'Creatine', mode: 'shift', dir: 1, kg: 1, days: 28, desc: '3–5 g a day. Muscles soak up water over about 4 weeks, usually 0.5–2 kg.' },
  creatineLoad: { label: 'Creatine loading', short: 'Creatine', mode: 'shift', dir: 1, kg: 1.3, days: 7, desc: '~20 g a day for a week. The water comes on fast, often 1–2 kg.' },
  creatineStop: { label: 'Stopped creatine', short: 'Creatine stopped', mode: 'shift', dir: -1, kg: 1, days: 28, desc: 'The extra water leaves over about a month.' },
  lowcarb: { label: 'Started low-carb or keto', short: 'Low-carb', mode: 'shift', dir: -1, kg: 1.5, days: 5, desc: 'Less stored carbohydrate means less water, often 1–2 kg in the first days.' },
  carbs: { label: 'Back to normal carbs', short: 'Carbs back', mode: 'shift', dir: 1, kg: 1.5, days: 5, desc: 'Glycogen and its water come back after low-carb or a long diet.' },
  training: { label: 'New or much harder training', short: 'New training', mode: 'pause', days: 10, desc: 'Sore muscles hold water for a week or two.' },
  meds: { label: 'New medication or supplement', short: 'New medication', mode: 'pause', days: 14, desc: 'Some (steroids, some blood-pressure or hormonal drugs) change water balance.' },
  sick: { label: 'Illness', short: 'Illness', mode: 'pause', days: null, desc: 'Fever, stomach bugs and eating little swing water weight.' },
  travel: { label: 'Travel or holiday', short: 'Travel', mode: 'pause', days: null, desc: 'Different food, salt, flights and scales.' },
  salty: { label: 'Big salty or carb-heavy meal', short: 'Salty meal', mode: 'pause', days: 3, desc: 'Water spikes for a couple of days, then drops back.' },
  other: { label: 'Something else', short: 'Other', mode: 'pause', days: null, desc: 'Ignore weigh-ins for a while.' },
};
export const waterEvents = () => cached('wev', () => list('waterEvents').filter(e => WATER_EVENTS[e.kind] && e.date).sort((a, b) => (a.date < b.date ? -1 : 1)));
const evType = e => WATER_EVENTS[e.kind];
const rampDays = e => Math.max(1, e.days || evType(e).days || 7);
const rampEnd = e => addDays(e.date, rampDays(e) - 1);
/** Last day of a pause event: its end date, its preset length, or still going (today). */
export const pauseEnd = e => e.end || (evType(e).days ? addDays(e.date, evType(e).days - 1) : today());

/** Size of a shift event in kg (signed): the user's number, else measured from the scale, else the typical size. */
export function waterShiftKg(e) {
  return cached('wsk:' + e.id, () => {
    const T = evType(e);
    if (e.kg != null && isFinite(e.kg)) return { kg: e.kg, how: 'manual' };
    const m = measureShift(e);
    return m ? { kg: m.kg, how: 'measured', ...m } : { kg: T.dir * T.kg, how: 'typical' };
  });
}
// Compare the scale 10 days before with 10 days after the ramp, minus the fat/muscle change the calories explain.
function measureShift(e) {
  const T = evType(e), wm = weightMap();
  const pre = dateRange(addDays(e.date, -10), addDays(e.date, -1)).filter(d => wm[d] != null);
  const post = dateRange(addDays(rampEnd(e), 1), addDays(rampEnd(e), 10)).filter(d => wm[d] != null);
  if (pre.length < 3 || post.length < 3) return null;
  const mid = ds => addDays(ds[0], Math.round(dayDiff(ds[0], ds[ds.length - 1]) / 2));
  const a = mid(pre), b = mid(post);
  const span = dateRange(a, addDays(b, -1));
  const logged = span.filter(isLogged);
  if (logged.length < span.length * 0.5) return null;
  const meanIn = avg(logged.map(d => dayTotals(d).cal));
  const tdee0 = baseExpenditure()[addDays(e.date, -1)] ?? tdeeOn(addDays(e.date, -1));
  const expected = span.reduce((s, d) => s + ((isLogged(d) ? dayTotals(d).cal : meanIn) - tdee0), 0) / KCAL_PER_KG;
  const observed = avg(post.map(d => wm[d])) - avg(pre.map(d => wm[d]));
  const kg = T.dir > 0 ? clamp(observed - expected, 0, 3) : clamp(observed - expected, -3, 0);
  return { kg: Math.round(kg * 10) / 10, observed, expected };
}
// expenditure without any water adjustments, but held during events: the 'before' value for measuring a shift
function baseExpenditure() { return cached('tdee0', () => expenditureCore(weightMap(), trendSeries(), frozenDays()).est); }

/** kg of water on the scale on a date from all shift events (positive = scale reads heavy). */
export function waterOffsetOn(date) {
  let off = 0;
  for (const e of waterEvents()) {
    if (evType(e).mode !== 'shift' || date < e.date) continue;
    const { kg } = waterShiftKg(e);
    off += kg * Math.min(1, (dayDiff(e.date, date) + 1) / rampDays(e));
  }
  return off;
}
function frozenDays() {
  return cached('frz', () => {
    const f = new Set();
    for (const e of waterEvents()) {
      // shift: hold while it ramps, plus a week for the trend line to settle; pause: the whole window
      const last = evType(e).mode === 'shift' ? addDays(rampEnd(e), 7) : pauseEnd(e);
      for (const d of dateRange(e.date, last < today() ? last : today())) f.add(d);
    }
    return f;
  });
}
/** Weigh-ins as the algorithm sees them: water shifts taken out, weigh-ins inside pause windows dropped. */
export function algoWeightMap() {
  return cached('awm', () => {
    const ev = waterEvents();
    if (!ev.length) return weightMap();
    const pauses = ev.filter(e => evType(e).mode === 'pause');
    const m = {};
    for (const [d, kg] of Object.entries(weightMap())) {
      if (pauses.some(e => d >= e.date && d <= pauseEnd(e))) continue;
      m[d] = kg - waterOffsetOn(d);
    }
    return m;
  });
}
export function algoTrendSeries() { return cached('atrend', () => (waterEvents().length ? smooth(algoWeightMap()) : trendSeries())); }
/** Trend weight without water from creatine etc. Used for targets, check-ins and goal dates. */
export function algoTrendOn(date) {
  const t = algoTrendSeries();
  if (t[date] != null) return t[date];
  const ds = Object.keys(t).sort();
  if (!ds.length) return trendOn(date);
  return date < ds[0] ? t[ds[0]] : t[ds[ds.length - 1]];
}
/** What's being adjusted today, for notes in the UI. */
export function waterNote(date = today()) {
  const off = waterOffsetOn(date);
  const active = waterEvents().filter(e => e.date <= date && (evType(e).mode === 'shift' || pauseEnd(e) >= date));
  const holding = frozenDays().has(date);
  if (Math.abs(off) < 0.05 && !holding) return null;
  return { kg: off, holding, events: active, labels: [...new Set(active.map(e => evType(e).short))] };
}

// ---------- adaptive expenditure ----------
// Each day: back out energy expenditure from average intake and the trend-weight slope over a
// 14-day window; blend gently into the running estimate, scaled by how much data the window has.
const estimates = () => cached('tdee', () => expenditureCore(algoWeightMap(), algoTrendSeries(), frozenDays()));
export const expenditureSeries = () => estimates().est;
// wm/trend: the weights to read the slope from; frozen: days where the estimate is held (water shifts, illness...)
// Returns est (kcal by day) and learn (how far the estimate moved toward that day's reading, 0–0.1).
function expenditureCore(wm, trend, frozen) {
  {
    const st = S();
    if (!st.profile) return { est: {}, learn: {} };
    const start = firstDataDate();
    const end = today();
    const t0 = trend[start] ?? Object.values(trend)[0];
    let est = st.plan?.initialTdee || initialTdee(st.profile, t0 || st.profile.weightKg || 75);
    const out = {}, learn = {};
    const W = 14;
    for (const d of dateRange(start, end)) {
      if (frozen.has(d)) { out[d] = est; continue; }
      const from = addDays(d, -(W - 1));
      const days = dateRange(from, d);
      // today is still in progress, so it never counts toward intake
      const intakes = days.filter(x => x < end && isLogged(x)).map(x => dayTotals(x).cal);
      const weighIns = days.filter(x => wm[x] != null).length;
      if (intakes.length >= 5 && weighIns >= 3 && trend[from] != null && trend[d] != null) {
        const slope = (trend[d] - trend[from]) / (W - 1);
        const raw = avg(intakes) - slope * KCAL_PER_KG;
        const conf = (intakes.length / W) * Math.min(1, weighIns / 7);
        learn[d] = 0.1 * conf;
        est += learn[d] * (clamp(raw, 900, 7000) - est);
      }
      out[d] = est;
    }
    return { est: out, learn };
  }
}
export function tdeeOn(date = today()) {
  const s = expenditureSeries();
  if (s[date] != null) return r0(s[date]);
  const ds = Object.keys(s).sort();
  if (ds.length) return r0(s[ds[ds.length - 1]]);
  const st = S();
  return st.profile ? initialTdee(st.profile, st.profile.weightKg || 75) : 2200;
}
export function dataQuality(date = today()) {
  const days = dateRange(addDays(date, -13), date);
  const logged = days.filter(isLogged).length;
  const weighed = days.filter(d => weightMap()[d] != null).length;
  return { logged, weighed, score: Math.round(100 * (Math.min(1, logged / 12) * 0.6 + Math.min(1, weighed / 10) * 0.4)) };
}

// ---------- goal + targets ----------
export const DIETS = {
  balanced: { label: 'Balanced', desc: '~30% fat, carbs fill the rest' },
  lowfat: { label: 'Low fat', desc: '~20% fat, higher carbs' },
  lowcarb: { label: 'Low carb', desc: '~15% carbs, higher fat' },
  keto: { label: 'Keto', desc: '≤25 g carbs' },
  plant: { label: 'Plant-based', desc: '~25% fat, fiber-forward' },
};
export const PROTEIN_LEVELS = {
  low: { label: 'Low', gPerLb: 0.6 },
  moderate: { label: 'Moderate', gPerLb: 0.8 },
  high: { label: 'High', gPerLb: 1.0 },
  extra: { label: 'Extra high', gPerLb: 1.15 },
};
/** Calories a day above (or below) what you burn for a plan. A cut that should keep muscle never goes past its cap. */
export function goalDelta(plan, kg) {
  if (!plan || plan.goal === 'maintain') return 0;
  const rate = (plan.ratePct ?? 0.5) / 100; // % body weight per week
  const perDay = rate * kg * KCAL_PER_KG / 7;
  return plan.goal === 'lose' ? -Math.min(perDay, PHASES[phaseOf(plan)]?.cap || Infinity) : perDay;
}
export function macrosFor(cal, kg, plan, profile) {
  const heightM = (profile?.heightCm || 170) / 100;
  const refKg = Math.min(kg, 27 * heightM * heightM); // cap protein reference at BMI 27
  const lvl = PROTEIN_LEVELS[plan?.protein || 'moderate'] || PROTEIN_LEVELS.moderate;
  let p = lvl.gPerLb * refKg / 0.45359237;
  p = Math.min(p, cal * 0.4 / 4);
  const rest = cal - p * 4;
  let f, c;
  switch (plan?.diet) {
    case 'lowfat': f = cal * 0.2 / 9; break;
    case 'lowcarb': c = Math.max(50, cal * 0.15 / 4); break;
    case 'keto': c = 25; break;
    case 'plant': f = cal * 0.25 / 9; break;
    default: f = cal * 0.3 / 9;
  }
  if (c == null) { f = Math.max(f, 0.5 * refKg); c = Math.max(0, (rest - f * 9) / 4); }
  else f = Math.max(0, (rest - c * 4) / 9);
  return { cal: r0(cal), p: r0(p), c: r0(c), f: r0(f) };
}
export function calorieFloor(profile) { return profile?.sex === 'female' ? 1200 : 1500; }
/** The weekly weight change a plan aims for (kg), after its calorie cap. */
export const goalPerWeek = (plan, kg) => goalDelta(plan, kg) * 7 / KCAL_PER_KG;
export function recommendTargets(date = today(), plan = S().plan) {
  const st = S();
  const kg = algoTrendOn(date) || st.profile.weightKg;
  const tdee = tdeeOn(date);
  const cal = Math.max(calorieFloor(st.profile), tdee + goalDelta(plan, kg));
  return { tdee, kg, ...macrosFor(cal, kg, plan, st.profile) };
}
// Add (or take away) calories from a day's targets: carbs move, or fat on low-carb diets. Protein stays.
function addKcal(base, extra, plan) {
  const out = { ...base, cal: r0(base.cal + extra) };
  if (plan?.diet === 'keto' || plan?.diet === 'lowcarb') out.f = r0(Math.max(0, base.f + extra / 9));
  else out.c = r0(Math.max(0, base.c + extra / 4));
  return out;
}
// Spread a weekly calorie budget unevenly (e.g. more on weekends) while keeping the weekly average.
function shiftFor(base, plan, wd) {
  const sh = plan?.shift;
  if (!sh?.days?.length || !sh.kcal) return base;
  const high = sh.days.length;
  if (high >= 7) return base;
  return addKcal(base, sh.days.includes(wd) ? sh.kcal : -sh.kcal * high / (7 - high), plan);
}
export function latestCheckin(date = today()) {
  return list('checkins').filter(c => c.date <= date).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.u || 0) - (a.u || 0)))[0] || null;
}
/** The day's targets: the plan's, plus or minus calories for steps and cardio. */
export function targetsOn(date = today()) {
  return cached('tg:' + date, () => { const base = baseTargetsOn(date), k = activityCals(date).kcal; return k ? addKcal(base, k, S().plan) : base; });
}
/** Targets from the plan alone (burn, goal and calorie shifting), before any steps or cardio. */
export function baseTargetsOn(date = today()) {
  return cached('btg:' + date, () => {
    const st = S();
    if (!st.plan || !st.profile) return { cal: 2000, p: 150, c: 200, f: 67 };
    const wd = weekday(date);
    if (st.plan.program === 'manual') {
      const m = st.plan.manual || {};
      const t = m.perDay ? (m.days?.[wd] || m.all) : m.all;
      if (t?.cal) return { cal: r0(t.cal), p: r0(t.p), c: r0(t.c), f: r0(t.f) };
    }
    const ck = latestCheckin(date);
    const base = ck?.targets || recommendTargets(date);
    return shiftFor({ cal: base.cal, p: base.p, c: base.c, f: base.f }, st.plan, wd);
  });
}

// ---------- calories from cardio ----------
// Your usual cardio is already in the learned burn, spread over every day. So that average is taken out, and each session's
// full calories go onto the day you do it: the week adds up the same, but the food lands where the work is.
const spanOf = w => { const t = w.gps || w.machine || w.health; return t && t.start && t.end ? [t.start, t.end] : null; };
const sportOf = w => ['run|jog|walk|hik|treadmill|incline', 'bik|cycl|spin', 'row', 'swim', 'ellip|arc', 'stair|climb|ladder', 'ski'].findIndex(re => new RegExp(re, 'i').test(w.modality || ''));
// the same workout recorded twice, e.g. a run in ProFactor and on the watch
function sameSession(a, b) {
  const x = spanOf(a), y = spanOf(b);
  if (x && y) return Math.min(x[1], y[1]) - Math.max(x[0], y[0]) > 0.5 * Math.min(x[1] - x[0], y[1] - y[0]);
  if ((a.src === 'health') === (b.src === 'health')) return false;
  const s = sportOf(a), t = sportOf(b), m = a.minutes || 0, n = b.minutes || 0;
  return (s === t || s < 0 || t < 0) && Math.abs(m - n) <= Math.max(5, 0.3 * Math.max(m, n));
}
/** kcal of a session on top of resting. Apple Health's active energy already leaves resting out; ProFactor's estimates include it. */
function netKcal(w, kg) {
  const met = 0.0175 * kg * (w.minutes || 0); // one MET, what you'd burn sitting still
  const k = w.kcal ? w.kcal - (w.src === 'health' ? 0 : met) : met * (/walk|hik|yoga|pilates|danc/i.test(w.modality || '') ? 2.5 : 5);
  return clamp(k, 0, 0.3 * kg * (w.minutes || 0));
}
// Every cardio session once: { all: [{ w, net }], twice: ids left out, net: kcal by date, from: first day this counts }
function cardioLog() {
  return cached('cardio', () => {
    const p = S().profile, by = {}, all = [], twice = new Set(), net = {}; let from = null;
    for (const w of list('workouts')) if (w.kind !== 'strength' && w.date) (by[w.date] || (by[w.date] = [])).push(w);
    for (const date in by) {
      const kg = trendOn(date) || p?.weightKg || 75, kept = [];
      for (const w of by[date].sort((a, b) => (a.src === 'health') - (b.src === 'health'))) {
        const k = kept.find(x => sameSession(x.w, w));
        if (!k) { kept.push({ w, net: netKcal(w, kg), day: w.kday }); continue; }
        twice.add(w.id); k.watch = k.watch || w.src === 'health'; k.w = { ...k.w, distanceKm: k.w.distanceKm || w.distanceKm };
        if (w.src === 'health' && k.w.src !== 'health' && w.kcal) k.net = netKcal(w, kg); // measured with heart rate
      }
      for (const k of kept) { all.push(k); net[date] = (net[date] || 0) + k.net; if (k.day && (!from || k.day < from)) from = k.day; }
    }
    return { all, twice, net, from };
  });
}
// The cardio inside the burn estimate, kcal a day: starts at the first two weeks (none if you said you don't exercise),
// then moves exactly as fast as the estimate learns.
function usualCardio() {
  return cached('ucardio', () => {
    const { net } = cardioLog(), { learn } = estimates(), first = firstDataDate(), by = {};
    const mean = (a, b) => sum(dateRange(a, b).map(d => net[d] || 0)) / 14;
    const start = S().profile?.activity === 'sedentary' ? 0 : mean(first, addDays(first, 13));
    let v = start;
    for (const d of dateRange(first, today())) { if (learn[d]) v += learn[d] * (mean(addDays(d, -14), addDays(d, -1)) - v); by[d] = v; }
    return { start, by };
  });
}
/** The day a new session's calories count: its own day, or today when you only log yesterday's now. Older ones don't change targets. */
export const kcalDay = date => (date >= today() ? date : date === addDays(today(), -1) ? today() : undefined);
/** Calories a day gets for cardio: { kcal, added, usual, sessions }, or null when it doesn't apply (yet). */
export function cardioCals(date = today()) {
  return cached('cc:' + date, () => {
    const st = S(), { all, from } = cardioLog();
    if (!st.plan || !st.profile || st.plan.program === 'manual' || st.settings.cardioCals === false || !from || date < from || date > today()) return null;
    const c = latestCheckin(date)?.date || date, u = usualCardio(), usual = ten(u.by[c] ?? u.start);
    const sessions = all.filter(x => x.day === date), added = ten(Math.min(2000, sum(sessions.map(x => x.net))));
    return { kcal: added - usual, added, usual, sessions };
  });
}
/** Steps and cardio together, never taking a day under the calorie minimum. */
export function activityCals(date = today()) {
  return cached('ac:' + date, () => {
    const steps = stepCals(date), cardio = cardioCals(date), want = (steps?.kcal || 0) + (cardio?.kcal || 0);
    const room = want < 0 ? Math.min(0, calorieFloor(S().profile) - baseTargetsOn(date).cal) : 0;
    return { kcal: want < 0 ? Math.max(room, want) : want, held: want < room, steps, cardio };
  });
}

// ---------- calories from steps ----------
// What you burn is learned from your food and weight, so your usual walking is already in it. Only steps above or below
// that usual change a day's calories. Extra steps add calories the same day, as they arrive from the phone; what's only
// known once the day is over (a slow day, or steps that arrived the next morning) goes onto the next day.
const STEP_MIN = 500; // fewer than this and the phone was probably left at home
const STEP_DAYS = 5, STEP_WARM = 14;
const healthSteps = d => { const w = S().steps[d]; return w && !w.del && w.src === 'health' ? w : null; };
const ten = x => Math.round(x / 10) * 10;
// Steps taken inside cardio sessions, which count as cardio instead: { sure, maybe }. A watch or a GPS run surely counted
// them; the phone may have been put down for anything else, like a treadmill. `until`: only sessions over by then.
function footSteps(date, until = Infinity) {
  const by = cached('foot', () => {
    const p = S().profile, m = {};
    for (const { w, watch } of cardioLog().all) {
      if (sportOf(w)) continue; // 0 is on foot
      const run = !/walk|hik|incline/i.test(w.modality), km = w.distanceKm || (w.distance || 0) * (p?.units === 'metric' ? 1 : 1.609344);
      const n = km ? km / stepKm(p) / (run ? 1.5 : 1) : (w.minutes || 0) * (run ? 160 : 110);
      (m[w.date] || (m[w.date] = [])).push({ n, sure: !!(w.gps || watch || w.src === 'health'), end: spanOf(w)?.[1] || w.u || 0 });
    }
    return m;
  });
  const l = (by[date] || []).filter(x => x.end <= until), of = s => sum(l.filter(x => x.sure === s).map(x => x.n));
  return { sure: of(true), maybe: of(false) };
}
const stepsOnly = () => S().settings.cardioCals === false; // cardio switched off: a run's steps count like any others
const NO_FOOT = { sure: 0, maybe: 0 };
/** Steps on a finished day (`every`: with those from cardio sessions), or null if unknown. */
const fullDay = (d, every = stepsOnly()) => { const w = d < today() ? healthSteps(d) : null; if (!w || w.n < STEP_MIN) return null; const f = every ? NO_FOOT : footSteps(d); return Math.max(0, w.n - f.sure - f.maybe); };
// days where it's unclear whether the phone came along are skipped, as long as enough others remain
const clearDays = (ds, every = stepsOnly()) => { const known = ds.filter(d => fullDay(d) != null), clear = every ? known : known.filter(d => !footSteps(d).maybe); return clear.length >= STEP_DAYS ? clear : known; };
/** Walking distance of one step in km: stride is about 41.4% of height. */
const stepKm = p => 0.414 * (p?.heightCm || 170) / 1e5;
/** kcal per step on top of resting: 0.5 kcal per kg per km, from the ACSM walking equation (0.1 ml O2 per kg per metre). */
export const kcalPerStep = (p, kg) => 0.5 * kg * stepKm(p);
// The step level inside the burn estimate, by day. It starts at the first two weeks of steps, then follows newer ones
// exactly as fast as the estimate itself learns, so walking more for good is never counted twice, and never lost either.
function usualSteps() {
  return cached('usteps', () => {
    const known = clearDays(Object.keys(S().steps)).sort();
    if (known.length < STEP_DAYS) return { have: known.length };
    const first = known.slice(0, STEP_WARM), start = avg(first.map(d => fullDay(d))), from = first[first.length - 1];
    const { learn } = estimates(), by = {};
    let v = start;
    for (const d of dateRange(from, today())) {
      const l = learn[d] ? clearDays(dateRange(addDays(d, -13), d)).map(x => fullDay(x)) : [];
      if (l.length >= STEP_DAYS) v += learn[d] * (avg(l) - v);
      by[d] = v;
    }
    return { have: known.length, start, from, by };
  });
}
/** Calories a day gets for steps: { kcal, today, carry, usual, ... }, { learning } in the first days, or null when it doesn't apply. */
export function stepCals(date = today()) {
  return cached('sc:' + date, () => {
    const st = S(), p = st.profile;
    if (!st.plan || !p || st.plan.program === 'manual' || st.settings.stepCals === false) return null;
    const u = usualSteps(), y = addDays(date, -1), w = healthSteps(date), wy = healthSteps(y);
    if (!u.by) return u.have || w ? { learning: true, have: u.have, need: STEP_DAYS, kcal: 0 } : null;
    const per = kcalPerStep(p, trendOn(date) || p.weightKg || 75);
    // the targets were set at the last check-in, so compare with the steps that were usual then
    const usualOn = d => { const c = latestCheckin(d)?.date || d; return u.by[c] ?? (c < u.from ? u.start : u.by[today()]); };
    const inCardio = (d, until) => (stepsOnly() ? NO_FOOT : footSteps(d, until)), foot = (d, until) => { const f = inCardio(d, until); return f.sure + f.maybe; };
    const sameDay = d => { const r = healthSteps(d); return r?.live >= STEP_MIN ? ten(clamp(per * (r.live - foot(d, r.at) - usualOn(d)), 0, 700)) : 0; };
    // a finished day: a treadmill session without the phone never makes it look like a slow one
    const walked = (d, n) => { const f = inCardio(d), e = n - f.sure; return e > usualOn(d) ? Math.max(usualOn(d), e - f.maybe) : Math.max(0, e); };
    const now = sameDay(date), carry = wy?.done && wy.n >= STEP_MIN ? ten(clamp(per * (walked(y, wy.n) - usualOn(y)), -500, 700)) - sameDay(y) : 0;
    return { kcal: now + carry, today: now, carry, usual: Math.round(usualOn(date) / 100) * 100, steps: w ? w.n : null, before: carry && wy ? wy.n : null, foot: w ? Math.min(w.n, foot(date, w.at)) : 0, beforeFoot: carry && wy ? Math.min(wy.n, foot(y)) : 0, per1000: per * 1000 };
  });
}
/** Newest day with steps from the phone (Apple Health, Health Connect), or null. */
export const lastHealthSteps = () => Object.keys(S().steps).filter(d => healthSteps(d)).sort().pop() || null;

export function checkinDue() {
  const st = S();
  if (!st.plan || st.plan.program === 'manual') return false;
  const ck = latestCheckin();
  if (!ck) return true;
  const since = dayDiff(ck.date, today());
  if (since >= 7 && weekday(today()) === (st.plan.checkinDay ?? 1)) return true;
  return since >= 9;
}
export function buildCheckin() {
  const st = S();
  const d = today();
  const prev = latestCheckin(d);
  const rec = recommendTargets(d);
  const week = dateRange(addDays(d, -7), addDays(d, -1));
  const loggedDays = week.filter(isLogged);
  const avgIntake = loggedDays.length ? avg(loggedDays.map(x => dayTotals(x).cal)) : null;
  const trendNow = algoTrendOn(d), trendWeekAgo = algoTrendOn(addDays(d, -7));
  const water = waterNote(d);
  return {
    date: d, tdee: rec.tdee, trendKg: trendNow, weekChangeKg: trendNow != null && trendWeekAgo != null ? trendNow - trendWeekAgo : null,
    avgIntake, loggedDays: loggedDays.length, prevTargets: prev?.targets || null, prevTdee: prev?.tdee || null,
    targets: { cal: rec.cal, p: rec.p, c: rec.c, f: rec.f }, quality: dataQuality(d).score,
    ...(water ? { water: { kg: Math.round(water.kg * 10) / 10, holding: water.holding, labels: water.labels } } : {}),
  };
}
/** Calories in vs out from what you actually log, so it moves as you eat, lift and do cardio.
 *  Everyday burn = your expenditure estimate minus your usual exercise (the 4 weeks before the last 2);
 *  burn now = everyday burn + exercise from the last 2 weeks; eating = average of your logged days. */
export function energyBalance(days = 14) {
  const st = S(), p = st.profile;
  if (!p) return null;
  const d = today(), kg = currentWeight() || p.weightKg || 75;
  const { twice } = cardioLog();
  // average daily exercise kcal for days in (d - from, d - to]
  const exercise = (from, to = 0) => {
    const since = addDays(d, -from), until = addDays(d, -to), n = from - to;
    const lifts = list('lifts').filter(l => l.date > since && l.date <= until);
    const liftMin = lifts.reduce((a, l) => a + (l.end && l.start && l.end - l.start >= 6e4 ? Math.min(180, (l.end - l.start) / 6e4) : l.min || 45), 0);
    // a strength workout from Apple Health on a day with a ProFactor lift is the same session: count it once
    const liftDays = new Set(lifts.map(l => l.date));
    const cardio = list('workouts').filter(w => w.date > since && w.date <= until && !twice.has(w.id) && !(w.src === 'health' && w.kind === 'strength' && liftDays.has(w.date))).reduce((a, w) => a + (w.kcal || (w.minutes || 0) * 0.1 * kg), 0);
    return { lift: liftMin * 0.08 * kg / n, cardio: cardio / n };
  };
  // the expenditure estimate mostly reflects the weeks before the recent window, so that's the 'usual' to take out
  const usual = exercise(days + 28, days), recent = exercise(days);
  const base = Math.max(bmr(p, kg) * 1.1, tdeeOn(d) - usual.lift - usual.cardio);
  // walking more or less than in those earlier weeks; steps from logged runs and walks are left out, they're in cardio already
  const walked = (from, to = 0) => { const l = clearDays(dateRange(addDays(d, -from), addDays(d, -to - 1)), false); return l.length >= STEP_DAYS ? avg(l.map(x => fullDay(x, false))) : null; };
  const w1 = walked(days), w0 = walked(days + 28, days);
  const steps = st.settings.stepCals !== false && w1 != null && w0 != null ? kcalPerStep(p, kg) * (w1 - w0) : 0;
  const burn = base + recent.lift + recent.cardio + steps;
  const logged = dateRange(addDays(d, -days), addDays(d, -1)).filter(isLogged);
  const intakeLogged = logged.length >= 3 ? avg(logged.map(x => dayTotals(x).cal)) : null;
  const intake = intakeLogged ?? baseTargetsOn(d).cal;
  return { intake: r0(intake), burn: r0(burn), base: r0(base), lift: r0(recent.lift), cardio: r0(recent.cardio), steps: r0(steps), loggedDays: logged.length, fromLogs: intakeLogged != null, perWeek: (intake - burn) * 7 / KCAL_PER_KG, days };
}
/** When you'd reach your goal weight at your current eating and exercise. */
export function goalProjection() {
  const st = S();
  const plan = st.plan;
  const kg = algoTrendOn(today());
  if (!plan || !kg || plan.goal === 'maintain' || !plan.targetWeightKg) return null;
  const remaining = plan.targetWeightKg - kg;
  if ((plan.goal === 'lose' && remaining >= 0) || (plan.goal === 'gain' && remaining <= 0)) return { reached: true, remaining: 0 };
  const eb = energyBalance();
  const perWeek = eb ? eb.perWeek : Math.abs(goalPerWeek(plan, kg)) * Math.sign(remaining);
  const basis = eb?.fromLogs ? 'logs' : 'plan';
  if (Math.sign(perWeek) !== Math.sign(remaining) || Math.abs(perWeek) < 0.03) return { remaining, stalled: true, perWeek, basis, eb };
  const weeks = Math.abs(remaining / perWeek);
  if (weeks > 260) return { remaining, stalled: true, perWeek, basis, eb };
  return { remaining, weeks, perWeek, basis, eb, date: addDays(today(), Math.ceil(weeks * 7)) };
}
// Actual rate of change in trend weight over the last N days (kg/week).
export function trendRate(days = 21) {
  const a = algoTrendOn(addDays(today(), -days)), b = algoTrendOn(today());
  if (a == null || b == null) return null;
  return (b - a) / days * 7;
}

// ---------- nutrient goals (adult reference values) ----------
export const NUTRIENTS = {
  fiber: { label: 'Fiber', unit: 'g', goal: p => p.sex === 'female' ? 25 : 38, kind: 'min' },
  sugar: { label: 'Sugars', unit: 'g' },
  addsugar: { label: 'Added sugar', unit: 'g', goal: () => 50, kind: 'max' },
  satfat: { label: 'Saturated fat', unit: 'g', goal: (p, t) => r0(t.cal * 0.1 / 9), kind: 'max' },
  transfat: { label: 'Trans fat', unit: 'g', goal: () => 2, kind: 'max' },
  mono: { label: 'Monounsat. fat', unit: 'g' },
  poly: { label: 'Polyunsat. fat', unit: 'g' },
  chol: { label: 'Cholesterol', unit: 'mg', goal: () => 300, kind: 'max' },
  sodium: { label: 'Sodium', unit: 'mg', goal: () => 2300, kind: 'max' },
  potassium: { label: 'Potassium', unit: 'mg', goal: p => p.sex === 'female' ? 2600 : 3400, kind: 'min' },
  calcium: { label: 'Calcium', unit: 'mg', goal: () => 1000, kind: 'min' },
  iron: { label: 'Iron', unit: 'mg', goal: p => p.sex === 'female' ? 18 : 8, kind: 'min' },
  magnesium: { label: 'Magnesium', unit: 'mg', goal: p => p.sex === 'female' ? 320 : 420, kind: 'min' },
  zinc: { label: 'Zinc', unit: 'mg', goal: p => p.sex === 'female' ? 8 : 11, kind: 'min' },
  phosphorus: { label: 'Phosphorus', unit: 'mg', goal: () => 700, kind: 'min' },
  selenium: { label: 'Selenium', unit: 'µg', goal: () => 55, kind: 'min' },
  vita: { label: 'Vitamin A', unit: 'µg', goal: p => p.sex === 'female' ? 700 : 900, kind: 'min' },
  vitc: { label: 'Vitamin C', unit: 'mg', goal: p => p.sex === 'female' ? 75 : 90, kind: 'min' },
  vitd: { label: 'Vitamin D', unit: 'µg', goal: () => 15, kind: 'min' },
  vite: { label: 'Vitamin E', unit: 'mg', goal: () => 15, kind: 'min' },
  vitk: { label: 'Vitamin K', unit: 'µg', goal: p => p.sex === 'female' ? 90 : 120, kind: 'min' },
  thiamin: { label: 'Thiamin (B1)', unit: 'mg', goal: p => p.sex === 'female' ? 1.1 : 1.2, kind: 'min' },
  riboflavin: { label: 'Riboflavin (B2)', unit: 'mg', goal: p => p.sex === 'female' ? 1.1 : 1.3, kind: 'min' },
  niacin: { label: 'Niacin (B3)', unit: 'mg', goal: p => p.sex === 'female' ? 14 : 16, kind: 'min' },
  b6: { label: 'Vitamin B6', unit: 'mg', goal: () => 1.3, kind: 'min' },
  folate: { label: 'Folate', unit: 'µg', goal: () => 400, kind: 'min' },
  b12: { label: 'Vitamin B12', unit: 'µg', goal: () => 2.4, kind: 'min' },
  alcohol: { label: 'Alcohol', unit: 'g' },
  caffeine: { label: 'Caffeine', unit: 'mg', goal: () => 400, kind: 'max' },
};
export function nutrientGoal(key, date = today()) {
  const n = NUTRIENTS[key];
  if (!n?.goal) return null;
  return n.goal(S().profile || {}, targetsOn(date));
}

// ---------- streaks + summaries ----------
export function loggingStreak() {
  let d = today(), n = 0;
  if (!isLogged(d)) d = addDays(d, -1);
  while (isLogged(d)) { n++; d = addDays(d, -1); }
  return n;
}
export function waterOn(date) { const w = S().water[date]; return w && !w.del ? w.ml || 0 : 0; }
export function stepsOn(date) { const w = S().steps[date]; return w && !w.del ? w.n || 0 : 0; }
export function workoutsOn(date) { return list('workouts').filter(w => w.date === date); }

export function latestVo2(date = today()) {
  const l = list('vo2tests').filter(t => t.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1));
  return l[0]?.vo2 || null;
}

// Compact per-day summaries shared with friends for challenge leaderboards.
export function dailySummaries(days = 120) {
  const st = S();
  const out = {};
  const wm = weightMap();
  const start = addDays(today(), -(days - 1));
  const lifts = list('lifts').filter(l => l.date >= start);
  for (const d of dateRange(start, today())) {
    const t = dayTotals(d), tg = targetsOn(d);
    const wo = workoutsOn(d);
    const s = {
      logged: isLogged(d), cal: r0(t.cal), p: r0(t.p), tCal: tg.cal, tP: tg.p,
      water: r0(waterOn(d)), waterGoal: st.settings.waterGoalMl || 0, steps: stepsOn(d), stepGoal: st.settings.stepGoal || 10000,
      sessions: wo.filter(w => w.kind === 'hiit' || w.kind === 'cardio').length, cardioMin: r0(sum(wo.map(w => w.minutes || 0))),
      lifts: lifts.filter(l => l.date === d).length,
      lt: lifts.filter(l => l.date === d).map(l => String(l.title || 'Workout').slice(0, 40)).slice(0, 3),
      ct: wo.filter(w => w.kind === 'hiit' || w.kind === 'cardio').map(w => String(w.name || 'Cardio').slice(0, 40)).slice(0, 3),
      liftVol: r0(sum(lifts.filter(l => l.date === d).map(l => sum((l.ex || []).map(e => sum(e.sets.filter(x => x.t !== 'w').map(x => (x.w > 0 && x.r > 0 ? x.w * x.r : 0)))))))),
    };
    if (Object.keys(wm).length) s.trend = Math.round((trendOn(d) || 0) * 100) / 100;
    const v = latestVo2(d); if (v) s.vo2 = v;
    if (s.logged || s.water || s.steps || s.sessions || s.lifts || wm[d] != null) out[d] = s;
  }
  return out;
}
