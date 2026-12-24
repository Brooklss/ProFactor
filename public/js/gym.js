// Gym math and programs: plate loading, warm-ups, 1RM / RPE tables, strength scores and multi-week programs.
import { S } from './store.js';
import { KG_PER_LB } from './util.js';
import { history, exInfo, roundLoad, suggest, targetsFor, e1rm } from './lift.js';

const U = () => S().profile?.units || 'imperial';
const toDisp = (kg, u = U()) => u === 'metric' ? kg : kg / KG_PER_LB;
const toKg = (v, u = U()) => u === 'metric' ? v : v * KG_PER_LB;

// ---------- bar & plates ----------
export const PLATE_SETS = { metric: [25, 20, 15, 10, 5, 2.5, 1.25], imperial: [45, 35, 25, 10, 5, 2.5] };
export const PLATE_COLORS = { 25: '#e5484d', 20: '#3e63dd', 15: '#f5d90a', 10: '#30a46c', 5: '#f0f0f0', 2.5: '#8e8e93', 1.25: '#c4c4c4', 45: '#3e63dd', 35: '#f5d90a', 0.5: '#bbb' };
/** Bar weight and available plates, in the user's display unit. */
export function gymSettings(u = U()) {
  const g = S().settings?.gym || {};
  const own = g[u] || {};
  return { bar: own.bar ?? (u === 'metric' ? 20 : 45), plates: own.plates?.length ? own.plates : PLATE_SETS[u], pairs: own.pairs || {}, rpe: !!g.rpe, push: g.push !== false };
}
/** Plates per side for a total (display units). Greedy works for standard plate sets. */
export function platesFor(total, gs = gymSettings()) {
  let side = (total - gs.bar) / 2;
  if (!(side > 0)) return { side: [], loaded: gs.bar, exact: Math.abs(total - gs.bar) < 0.01, under: total < gs.bar };
  const out = [];
  for (const p of [...gs.plates].sort((a, b) => b - a)) {
    let max = gs.pairs[p] ?? 99;
    while (side >= p - 1e-6 && max-- > 0) { out.push(p); side -= p; }
  }
  const loaded = gs.bar + 2 * out.reduce((a, b) => a + b, 0);
  return { side: out, loaded: Math.round(loaded * 100) / 100, exact: Math.abs(loaded - total) < 0.01 };
}
/** Closest weight you can actually load (display units). */
export function loadable(total, gs = gymSettings()) {
  const a = platesFor(total, gs).loaded;
  const smallest = Math.min(...gs.plates) * 2;
  const b = platesFor(a + smallest, gs).loaded;
  return Math.abs(b - total) < Math.abs(a - total) ? b : a;
}

// ---------- warm-ups ----------
/** Warm-up ramp for a working weight (kg). Barbell lifts start with the empty bar. */
export function warmups(workKg, name) {
  const u = U(), info = exInfo(name), gs = gymSettings(u);
  const barbell = info.equip === 'Barbell' || info.equip === 'Smith';
  const work = toDisp(workKg, u);
  if (!(work > 0)) return [];
  const steps = work > (barbell ? gs.bar * 2.2 : 0) ? [[0, 10], [0.4, 5], [0.6, 3], [0.8, 2]] : [[0, 10], [0.5, 5], [0.75, 3]];
  const out = [];
  for (const [pct, r] of steps) {
    let w = pct === 0 ? (barbell ? gs.bar : work * 0.3) : work * pct;
    w = barbell ? loadable(w, gs) : roundLoad(toKg(w, u), u) / (u === 'metric' ? 1 : KG_PER_LB);
    if (pct > 0 && barbell && w <= gs.bar) continue;
    if (w >= work * 0.95) continue;
    if (out.length && Math.abs(out[out.length - 1].d - w) < 0.01) continue;
    out.push({ d: w, w: toKg(w, u), r, t: 'w' });
  }
  return out.map(({ d, ...s }) => s);
}

// ---------- 1RM & RPE ----------
export function oneRMs(w, r) {
  if (!(w > 0 && r > 0)) return null;
  if (r === 1) return { epley: w, brzycki: w, lombardi: w, avg: w };
  const epley = w * (1 + r / 30), brzycki = r < 37 ? w * 36 / (37 - r) : epley, lombardi = w * Math.pow(r, 0.1);
  return { epley, brzycki, lombardi, avg: (epley + brzycki + lombardi) / 3 };
}
/** Percent of 1RM for "reps at RPE" (RTS-style table, half-rep steps from 1 @10). */
const RPE_SEQ = [100, 97.8, 95.5, 93.9, 92.2, 90.7, 89.2, 87.8, 86.3, 85.0, 83.7, 82.4, 81.1, 79.9, 78.6, 77.4, 76.2, 75.1, 73.9, 72.3, 70.7, 69.4, 68.0, 66.7, 65.3, 64.0, 62.6, 61.3, 59.9];
export function pctAt(reps, rpe) {
  const eff = reps + (10 - rpe); // reps you could have done
  const i = Math.round((eff - 1) * 2);
  if (i <= 0) return 100;
  if (i < RPE_SEQ.length) return RPE_SEQ[i];
  return 100 / (1 + eff / 30);
}
export const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
export const rirOf = rpe => 10 - rpe;
/** Rough reps you could do at a % of 1RM. */
export const repsAtPct = pct => pct >= 100 ? 1 : Math.max(1, Math.round(30 * (100 / pct - 1)));

// ---------- strength scores ----------
const DOTS_C = { male: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093], female: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706] };
export function dots(totalKg, bwKg, sex = 'male') {
  const c = DOTS_C[sex === 'female' ? 'female' : 'male'];
  const bw = Math.min(Math.max(bwKg, 40), sex === 'female' ? 150 : 210);
  const den = c[0] + c[1] * bw + c[2] * bw ** 2 + c[3] * bw ** 3 + c[4] * bw ** 4;
  return totalKg > 0 ? totalKg * 500 / den : 0;
}
export const LEVELS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
export const dotsLevel = d => d >= 500 ? 4 : d >= 400 ? 3 : d >= 300 ? 2 : d >= 200 ? 1 : 0;
// body-weight multiples for each level (a rough guide based on common strength standards)
const STD = {
  male: { squat: [0.75, 1.25, 1.5, 2.25, 2.75], bench: [0.5, 0.75, 1.25, 1.75, 2], deadlift: [1, 1.5, 2, 2.5, 3], ohp: [0.35, 0.55, 0.8, 1.1, 1.4], row: [0.5, 0.75, 1, 1.5, 1.75] },
  female: { squat: [0.5, 0.75, 1.25, 1.75, 2.25], bench: [0.25, 0.5, 0.75, 1, 1.5], deadlift: [0.5, 1, 1.25, 1.75, 2.5], ohp: [0.2, 0.35, 0.5, 0.75, 1], row: [0.25, 0.4, 0.65, 0.9, 1.2] },
};
export const BIG_LIFTS = [
  { key: 'squat', label: 'Squat', names: ['Squat (Barbell)', 'Front Squat (Barbell)'] },
  { key: 'bench', label: 'Bench press', names: ['Bench Press (Barbell)'] },
  { key: 'deadlift', label: 'Deadlift', names: ['Deadlift (Barbell)', 'Sumo Deadlift (Barbell)', 'Trap Bar Deadlift'] },
  { key: 'ohp', label: 'Overhead press', names: ['Overhead Press (Barbell)'] },
  { key: 'row', label: 'Barbell row', names: ['Bent Over Row (Barbell)', 'Pendlay Row (Barbell)'] },
];
/** Best estimated 1RM (kg) from logged history for any of the names. */
export function bestE1RM(names) {
  let best = 0, from = null;
  for (const n of names) for (const h of history(n)) if (h.best > best) { best = h.best; from = { n, date: h.date }; }
  return { kg: best, from };
}
export function levelFor(key, e1, bw, sex = 'male') {
  const t = STD[sex === 'female' ? 'female' : 'male'][key];
  if (!t || !(e1 > 0) || !(bw > 0)) return null;
  const ratio = e1 / bw;
  let lvl = -1;
  t.forEach((m, i) => { if (ratio >= m) lvl = i; });
  const next = t[lvl + 1];
  const prev = lvl >= 0 ? t[lvl] : 0;
  return { ratio, level: Math.max(0, lvl), below: lvl < 0, next: next ? next * bw : null, progress: next ? Math.min(1, Math.max(0, (ratio - prev) / (next - prev))) : 1 };
}

// ---------- multi-week programs ----------
const X = (n, sets, lo, hi, rest = 120, extra = {}) => ({ n, sets, lo, hi, rest, ...extra });
const MAIN = 180;
export const PROGRAMS = {
  ppl: {
    name: 'Push / Pull / Legs', short: 'PPL', kind: 'dp', perWeek: [3, 6], deload: 6, weeks: 12,
    desc: 'Classic split. Run it 3 days (one rotation) or 6 days a week (twice). Double progression on every lift: hit the top of the rep range on all sets, then the weight goes up.',
    days: [
      { name: 'Push', ex: [X('Bench Press (Barbell)', 4, 6, 10, MAIN), X('Overhead Press (Barbell)', 3, 6, 10), X('Incline Bench Press (Dumbbell)', 3, 8, 12), X('Lateral Raise (Dumbbell)', 4, 12, 15, 60), X('Triceps Rope Pushdown', 3, 10, 12, 60)] },
      { name: 'Pull', ex: [X('Deadlift (Barbell)', 3, 5, 8, MAIN), X('Pull Up', 3, 6, 10), X('Seated Cable Row', 3, 8, 12), X('Face Pull (Cable)', 3, 12, 15, 60), X('Hammer Curl (Dumbbell)', 3, 10, 12, 60)] },
      { name: 'Legs', ex: [X('Squat (Barbell)', 4, 6, 10, MAIN), X('Romanian Deadlift (Barbell)', 3, 8, 10), X('Leg Press (Machine)', 3, 10, 12), X('Lying Leg Curl (Machine)', 3, 10, 12, 75), X('Standing Calf Raise (Machine)', 4, 10, 15, 60)] },
    ],
  },
  ul: {
    name: 'Upper / Lower', short: 'U/L', kind: 'dp', perWeek: [4], deload: 6, weeks: 12,
    desc: 'Four days a week: two upper, two lower. A heavy and a volume version of each, with double progression.',
    days: [
      { name: 'Upper A (heavy)', ex: [X('Bench Press (Barbell)', 4, 5, 8, MAIN), X('Bent Over Row (Barbell)', 4, 5, 8, 150), X('Overhead Press (Barbell)', 3, 6, 8), X('Pull Up', 3, 6, 10), X('Bicep Curl (Barbell)', 2, 8, 12, 60)] },
      { name: 'Lower A (heavy)', ex: [X('Squat (Barbell)', 4, 5, 8, MAIN), X('Romanian Deadlift (Barbell)', 3, 6, 8, 150), X('Leg Press (Machine)', 3, 8, 12), X('Standing Calf Raise (Machine)', 4, 8, 12, 60), X('Hanging Leg Raise', 3, 10, 15, 60)] },
      { name: 'Upper B (volume)', ex: [X('Incline Bench Press (Dumbbell)', 4, 8, 12), X('Lat Pulldown (Cable)', 4, 8, 12), X('Seated Shoulder Press (Dumbbell)', 3, 8, 12), X('Seated Cable Row', 3, 10, 12), X('Lateral Raise (Dumbbell)', 3, 12, 15, 60), X('Triceps Pushdown (Cable)', 3, 10, 15, 60)] },
      { name: 'Lower B (volume)', ex: [X('Deadlift (Barbell)', 3, 5, 8, MAIN), X('Bulgarian Split Squat', 3, 8, 12), X('Lying Leg Curl (Machine)', 3, 10, 12, 75), X('Leg Extension (Machine)', 3, 12, 15, 75), X('Seated Calf Raise (Machine)', 3, 12, 15, 60)] },
    ],
  },
  fb: {
    name: 'Full body 3×', short: 'FB', kind: 'dp', perWeek: [3], deload: 6, weeks: 12,
    desc: 'Three full-body sessions a week (A/B/C). Great when you can only train 3 days.',
    days: [
      { name: 'Full body A', ex: [X('Squat (Barbell)', 3, 6, 10, MAIN), X('Bench Press (Barbell)', 3, 6, 10, MAIN), X('Bent Over Row (Barbell)', 3, 8, 10), X('Lateral Raise (Dumbbell)', 2, 12, 15, 60), X('Plank', 3, 30, 60, 60)] },
      { name: 'Full body B', ex: [X('Deadlift (Barbell)', 3, 5, 8, MAIN), X('Overhead Press (Barbell)', 3, 6, 8), X('Lat Pulldown (Cable)', 3, 8, 12), X('Bulgarian Split Squat', 2, 8, 12), X('Bicep Curl (Dumbbell)', 2, 10, 12, 60)] },
      { name: 'Full body C', ex: [X('Front Squat (Barbell)', 3, 6, 8, MAIN), X('Incline Bench Press (Dumbbell)', 3, 8, 12), X('Seated Cable Row', 3, 8, 12), X('Hip Thrust (Barbell)', 3, 8, 12), X('Triceps Rope Pushdown', 2, 10, 12, 60)] },
    ],
  },
  lin5: {
    name: 'Linear 5×5 (beginner)', short: '5×5', kind: 'lin', perWeek: [3], deload: 0, weeks: 12,
    desc: 'Alternate A and B, three days a week. Add weight every session you get all 5×5. Miss three times at the same weight and it drops 10%.',
    days: [
      { name: 'Workout A', ex: [X('Squat (Barbell)', 5, 5, 5, MAIN), X('Bench Press (Barbell)', 5, 5, 5, MAIN), X('Bent Over Row (Barbell)', 5, 5, 5, 150)] },
      { name: 'Workout B', ex: [X('Squat (Barbell)', 5, 5, 5, MAIN), X('Overhead Press (Barbell)', 5, 5, 5, MAIN), X('Deadlift (Barbell)', 1, 5, 5, MAIN)] },
    ],
  },
  w531: {
    name: '5/3/1 Boring But Big', short: '5/3/1', kind: '531', perWeek: [4, 3], deload: 4, weeks: 16,
    desc: 'Four-week waves on a training max (90% of your 1RM): 5s, 3s, 5/3/1, then a deload. Last main set is as many reps as possible. Then 5×10 at 50%. Training max goes up every wave.',
    days: [
      { name: 'Press day', main: 'Overhead Press (Barbell)', ex: [X('Lat Pulldown (Cable)', 5, 10, 12, 75)] },
      { name: 'Deadlift day', main: 'Deadlift (Barbell)', ex: [X('Hanging Leg Raise', 5, 10, 15, 60)] },
      { name: 'Bench day', main: 'Bench Press (Barbell)', ex: [X('Bent Over Row (Barbell)', 5, 10, 12, 75)] },
      { name: 'Squat day', main: 'Squat (Barbell)', ex: [X('Lying Leg Curl (Machine)', 5, 10, 12, 60)] },
    ],
  },
};
const W531 = [
  [[0.65, 5], [0.75, 5], [0.85, 5, true]],
  [[0.70, 3], [0.80, 3], [0.90, 3, true]],
  [[0.75, 5], [0.85, 3], [0.95, 1, true]],
  [[0.40, 5], [0.50, 5], [0.60, 5]],
];
const UPPER = /press|bench|row|curl|pull/i;
/** Where a program is: week number, which day comes next, deload or not. */
export function programPos(p) {
  const def = PROGRAMS[p.key];
  const done = p.done || 0, nDays = def.days.length;
  const perWeek = p.perWeek || def.perWeek[0];
  const dayIdx = done % nDays;
  if (def.kind === '531') {
    const rot = Math.floor(done / nDays); // each rotation through the 4 days = one wave week
    const wk = rot % 4, cycle = Math.floor(rot / 4);
    return { def, dayIdx, week: rot + 1, waveWeek: wk + 1, cycle, deload: wk === 3, total: def.weeks, finished: rot >= (p.weeks || def.weeks) };
  }
  const week = Math.floor(done / perWeek) + 1;
  const deloadEvery = p.deload ?? def.deload;
  return { def, dayIdx, week, deload: !!deloadEvery && week % deloadEvery === 0, total: p.weeks || def.weeks, finished: week > (p.weeks || def.weeks) };
}
/** Next weight on a linear program: +step after a clean session, -10% after 3 misses at the same weight. */
function linearNext(name, reps, u) {
  const hist = history(name).filter(h => h.work.length);
  const last = hist[hist.length - 1];
  if (!last) return null;
  const work = last.work.filter(s => s.w > 0);
  if (!work.length) return null;
  const top = Math.max(...work.map(s => s.w));
  const topSets = work.filter(s => s.w === top);
  const step = toKg(u === 'metric' ? (/deadlift/i.test(name) ? 5 : 2.5) : (/deadlift|squat/i.test(name) ? 10 : 5), u);
  if (topSets.every(s => s.r >= reps)) return { w: roundLoad(top + step, u), why: 'up' };
  let misses = 0;
  for (let i = hist.length - 1; i >= 0 && misses < 3; i--) {
    const ws = hist[i].work.filter(s => Math.abs((s.w || 0) - top) < 0.01);
    if (!ws.length || ws.every(s => s.r >= reps)) break;
    misses++;
  }
  return misses >= 3 ? { w: roundLoad(top * 0.9, u), why: 'reset' } : { w: top, why: 'repeat' };
}
/** Round a target (kg) to something you can actually load: plate jumps for barbells, the usual step otherwise. */
function rx(kg, name, u) {
  if (!(kg > 0)) return null;
  const eq = exInfo(name).equip;
  if (eq === 'Barbell' || eq === 'Smith') return toKg(loadable(toDisp(kg, u)), u);
  return roundLoad(kg, u);
}
/** Build the next workout of a program, with target weights (kg) and reps for every set. */
export function programWorkout(p) {
  const u = U();
  const pos = programPos(p), def = pos.def, day = def.days[pos.dayIdx];
  const ex = [];
  const blank = (sets, w, r, extra = {}) => Array.from({ length: sets }, () => ({ tw: w || null, tr: r, ...extra }));
  if (def.kind === '531') {
    const tm0 = p.tm?.[day.main] || 0;
    const inc = toKg(u === 'metric' ? (UPPER.test(day.main) ? 2.5 : 5) : (UPPER.test(day.main) ? 5 : 10), u);
    const tm = tm0 + pos.cycle * inc;
    const sets = W531[pos.waveWeek - 1].map(([pct, r, amrap]) => ({ tw: rx(tm * pct, day.main, u), tr: r, amrap: !!amrap }));
    ex.push({ n: day.main, rest: MAIN, lo: null, hi: null, fixed: true, note: `Training max ${tm ? Math.round(toDisp(tm, u)) + (u === 'metric' ? ' kg' : ' lb') : 'not set'}${pos.deload ? ' · deload week' : ' · last set: as many reps as you can'}`, sets });
    if (!pos.deload) ex.push({ n: day.main, rest: 90, lo: 10, hi: 10, fixed: true, note: 'Boring But Big: 5×10 at 50% of training max', sets: blank(5, rx(tm * 0.5, day.main, u), 10) });
  }
  for (const e of day.ex) {
    let sets = e.sets, w = null, r = e.hi, each = null;
    if (def.kind === 'lin') {
      const nx = linearNext(e.n, e.lo, u);
      w = nx?.w ?? suggest(e.n, { lo: e.lo, hi: e.hi })?.w ?? null; r = e.lo;
    } else {
      const sg = suggest(e.n, { lo: e.lo, hi: e.hi });
      w = sg?.w ?? null; r = sg?.r || e.hi;
      each = sg && targetsFor(e.n, sg, blank(sets)); // every set beats its own last time
    }
    if (pos.deload) { sets = Math.max(1, Math.ceil(sets / 2)); if (w) w = rx(w * 0.85, e.n, u); r = e.lo; each = null; }
    ex.push({ n: e.n, rest: e.rest, lo: e.lo, hi: e.hi, fixed: def.kind === 'lin' || undefined, sets: each ? each.map(t => ({ tw: t.w || null, tr: t.r || e.hi })) : blank(sets, w, r) });
  }
  const title = `${day.name} · W${pos.week}${pos.deload ? ' deload' : ''}`;
  return { title, pos, day, ex };
}
/** Default training maxes for 5/3/1: 90% of best estimated 1RM from history. */
export function suggestTMs() {
  const out = {};
  for (const d of PROGRAMS.w531.days) { const b = bestE1RM([d.main]).kg; if (b) out[d.main] = roundLoad(b * 0.9, U()); }
  return out;
}
export { e1rm };
