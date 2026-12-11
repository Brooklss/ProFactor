// Strength training model: exercise library, history index, personal records,
// estimated 1RM and progressive-overload suggestions. Weights are stored in kg.
import { S, list, ver } from './store.js';
import { today, addDays, dstr, parseD, kgTo, r1 } from './util.js';

// name|muscle|equipment|type   type: wr = weight×reps, bw = bodyweight reps (+ optional load), dur = seconds, car = distance/time
const LIB = `
Bench Press (Barbell)|Chest|Barbell|wr
Incline Bench Press (Barbell)|Chest|Barbell|wr
Decline Bench Press (Barbell)|Chest|Barbell|wr
Bench Press (Dumbbell)|Chest|Dumbbell|wr
Incline Bench Press (Dumbbell)|Chest|Dumbbell|wr
Bench Press (Smith Machine)|Chest|Smith|wr
Chest Press (Machine)|Chest|Machine|wr
Chest Fly (Dumbbell)|Chest|Dumbbell|wr
Cable Fly|Chest|Cable|wr
Pec Deck (Machine)|Chest|Machine|wr
Push Up|Chest|Bodyweight|bw
Chest Dip|Chest|Bodyweight|bw
Deadlift (Barbell)|Back|Barbell|wr
Romanian Deadlift (Barbell)|Hamstrings|Barbell|wr
Romanian Deadlift (Dumbbell)|Hamstrings|Dumbbell|wr
Bent Over Row (Barbell)|Back|Barbell|wr
Pendlay Row (Barbell)|Back|Barbell|wr
Dumbbell Row|Back|Dumbbell|wr
Seated Cable Row|Back|Cable|wr
T-Bar Row|Back|Machine|wr
Chest Supported Row (Machine)|Back|Machine|wr
Lat Pulldown (Cable)|Back|Cable|wr
Close Grip Lat Pulldown|Back|Cable|wr
Pull Up|Back|Bodyweight|bw
Chin Up|Back|Bodyweight|bw
Assisted Pull Up (Machine)|Back|Machine|wr
Straight Arm Pulldown|Back|Cable|wr
Back Extension|Back|Bodyweight|bw
Shrug (Barbell)|Traps|Barbell|wr
Shrug (Dumbbell)|Traps|Dumbbell|wr
Overhead Press (Barbell)|Shoulders|Barbell|wr
Seated Shoulder Press (Dumbbell)|Shoulders|Dumbbell|wr
Shoulder Press (Machine)|Shoulders|Machine|wr
Arnold Press (Dumbbell)|Shoulders|Dumbbell|wr
Lateral Raise (Dumbbell)|Shoulders|Dumbbell|wr
Lateral Raise (Cable)|Shoulders|Cable|wr
Lateral Raise (Machine)|Shoulders|Machine|wr
Front Raise (Dumbbell)|Shoulders|Dumbbell|wr
Rear Delt Fly (Dumbbell)|Shoulders|Dumbbell|wr
Reverse Fly (Machine)|Shoulders|Machine|wr
Face Pull (Cable)|Shoulders|Cable|wr
Upright Row (Barbell)|Shoulders|Barbell|wr
Bicep Curl (Barbell)|Biceps|Barbell|wr
Bicep Curl (Dumbbell)|Biceps|Dumbbell|wr
EZ Bar Curl|Biceps|Barbell|wr
Hammer Curl (Dumbbell)|Biceps|Dumbbell|wr
Preacher Curl (Machine)|Biceps|Machine|wr
Preacher Curl (EZ Bar)|Biceps|Barbell|wr
Incline Curl (Dumbbell)|Biceps|Dumbbell|wr
Bicep Curl (Cable)|Biceps|Cable|wr
Concentration Curl|Biceps|Dumbbell|wr
Triceps Pushdown (Cable)|Triceps|Cable|wr
Triceps Rope Pushdown|Triceps|Cable|wr
Overhead Triceps Extension (Cable)|Triceps|Cable|wr
Overhead Triceps Extension (Dumbbell)|Triceps|Dumbbell|wr
Skullcrusher (EZ Bar)|Triceps|Barbell|wr
Close Grip Bench Press|Triceps|Barbell|wr
Triceps Dip|Triceps|Bodyweight|bw
Triceps Kickback (Dumbbell)|Triceps|Dumbbell|wr
Squat (Barbell)|Quads|Barbell|wr
Front Squat (Barbell)|Quads|Barbell|wr
Goblet Squat|Quads|Dumbbell|wr
Hack Squat (Machine)|Quads|Machine|wr
Leg Press (Machine)|Quads|Machine|wr
Bulgarian Split Squat|Quads|Dumbbell|wr
Lunge (Dumbbell)|Quads|Dumbbell|wr
Walking Lunge|Quads|Dumbbell|wr
Leg Extension (Machine)|Quads|Machine|wr
Smith Machine Squat|Quads|Smith|wr
Lying Leg Curl (Machine)|Hamstrings|Machine|wr
Seated Leg Curl (Machine)|Hamstrings|Machine|wr
Good Morning (Barbell)|Hamstrings|Barbell|wr
Hip Thrust (Barbell)|Glutes|Barbell|wr
Hip Thrust (Machine)|Glutes|Machine|wr
Glute Bridge|Glutes|Bodyweight|bw
Cable Kickback|Glutes|Cable|wr
Hip Abduction (Machine)|Glutes|Machine|wr
Hip Adduction (Machine)|Quads|Machine|wr
Sumo Deadlift (Barbell)|Glutes|Barbell|wr
Standing Calf Raise (Machine)|Calves|Machine|wr
Seated Calf Raise (Machine)|Calves|Machine|wr
Calf Press (Leg Press)|Calves|Machine|wr
Crunch|Abs|Bodyweight|bw
Cable Crunch|Abs|Cable|wr
Hanging Leg Raise|Abs|Bodyweight|bw
Ab Wheel Rollout|Abs|Bodyweight|bw
Russian Twist|Abs|Bodyweight|bw
Plank|Abs|Bodyweight|dur
Side Plank|Abs|Bodyweight|dur
Farmers Walk|Forearms|Dumbbell|wr
Wrist Curl (Dumbbell)|Forearms|Dumbbell|wr
Kettlebell Swing|Glutes|Kettlebell|wr
Clean and Press|Full body|Barbell|wr
Power Clean|Full body|Barbell|wr
Thruster (Barbell)|Full body|Barbell|wr
Burpee|Full body|Bodyweight|bw
Treadmill Run|Cardio|Machine|car
Rowing Machine|Cardio|Machine|car
Stationary Bike|Cardio|Machine|car
Stair Climber|Cardio|Machine|car
Jump Rope|Cardio|Other|dur
`;
export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Traps', 'Forearms', 'Full body', 'Cardio'];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Smith', 'Band', 'Other'];
export const LIBRARY = LIB.trim().split('\n').map(l => { const [name, muscle, equip, type] = l.split('|'); return { name, muscle, equip, type }; });

const KEYWORDS = [
  [/calf/i, 'Calves'], [/shrug/i, 'Traps'], [/curl/i, 'Biceps'], [/leg curl|hamstring|rdl|romanian|stiff/i, 'Hamstrings'],
  [/tricep|pushdown|skull|kickback.*tricep|dip/i, 'Triceps'], [/lateral|shoulder|overhead press|military|arnold|delt|face pull|upright/i, 'Shoulders'],
  [/bench|chest|fly|pec|push ?up/i, 'Chest'], [/row|pulldown|pull ?up|chin|lat |deadlift|back ext/i, 'Back'],
  [/squat|leg press|lunge|extension|split/i, 'Quads'], [/hip thrust|glute|abduct|bridge/i, 'Glutes'],
  [/crunch|plank|ab |abs|sit ?up|leg raise|twist|rollout|core/i, 'Abs'], [/wrist|farmer|grip/i, 'Forearms'],
  [/run|row(ing)? machine|bike|cycl|elliptic|stair|walk|swim|rope/i, 'Cardio'],
];
const norm = s => String(s || '').trim().toLowerCase();

/** All known exercises (library + custom), by lowercase name. */
export function exerciseMap() {
  const m = new Map();
  for (const e of LIBRARY) m.set(norm(e.name), { ...e, builtin: true });
  for (const e of list('exercises')) m.set(norm(e.name), { name: e.name, muscle: e.muscle || guessMuscle(e.name), equip: e.equip || 'Other', type: e.type || 'wr', custom: true, id: e.id });
  return m;
}
export function guessMuscle(name) {
  for (const [re, m] of KEYWORDS) if (re.test(name)) {
    if (m === 'Biceps' && /leg curl/i.test(name)) return 'Hamstrings';
    return m;
  }
  return 'Other';
}
export function exInfo(name) {
  return exerciseMap().get(norm(name)) || { name, muscle: guessMuscle(name), equip: /dumbbell/i.test(name) ? 'Dumbbell' : /barbell/i.test(name) ? 'Barbell' : /machine/i.test(name) ? 'Machine' : /cable/i.test(name) ? 'Cable' : 'Other', type: /plank|hold/i.test(name) ? 'dur' : 'wr' };
}
export const initials = name => String(name).replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('');

// ---------- math ----------
/** Estimated one-rep max (Epley; exact for singles). */
export function e1rm(w, r) {
  if (!(w > 0) || !(r > 0)) return 0;
  if (r === 1) return w;
  return w * (1 + Math.min(r, 20) / 30);
}
export const isWork = s => s.t !== 'w';
export const setVol = s => (s.w > 0 && s.r > 0 ? s.w * s.r : 0);
export function exVolume(ex) { return ex.sets.filter(isWork).reduce((a, s) => a + setVol(s), 0); }
export function liftVolume(l) { return (l.ex || []).reduce((a, e) => a + exVolume(e), 0); }
export function liftSets(l) { return (l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).length, 0); }
export function liftReps(l) { return (l.ex || []).reduce((a, e) => a + e.sets.filter(isWork).reduce((b, s) => b + (s.r || 0), 0), 0); }
export const liftMinutes = l => l.end && l.start && l.end - l.start >= 60000 ? Math.round((l.end - l.start) / 60000) : (l.min || 0);

// ---------- history index (memoized per state version) ----------
let idx = null, idxVer = -1;
export function index() {
  if (idx && idxVer === ver()) return idx;
  const lifts = list('lifts').sort((a, b) => (a.start || 0) - (b.start || 0) || (a.date < b.date ? -1 : 1));
  const byEx = new Map();
  const prs = new Map(); // liftId -> [{ex, kind, value}]
  for (const l of lifts) {
    const found = [];
    for (const e of l.ex || []) {
      const key = norm(e.n);
      const work = e.sets.filter(s => isWork(s) && (s.w > 0 || s.r > 0 || s.sec > 0));
      if (!work.length) continue;
      let best = 0, top = 0, bestSet = null, maxReps = 0, bestSetVol = 0, maxSec = 0;
      for (const s of work) {
        const v = e1rm(s.w, s.r);
        if (v > best) { best = v; bestSet = s; }
        if ((s.w || 0) > top) top = s.w;
        if ((s.r || 0) > maxReps) maxReps = s.r;
        if (setVol(s) > bestSetVol) bestSetVol = setVol(s);
        if ((s.sec || 0) > maxSec) maxSec = s.sec;
      }
      const h = { liftId: l.id, date: l.date, start: l.start || 0, title: l.title, sets: e.sets, work, best, top, bestSet, maxReps, bestSetVol, maxSec, vol: exVolume(e), reps: work.reduce((a, s) => a + (s.r || 0), 0) };
      const prev = byEx.get(key);
      if (prev?.length) {
        const rec = prev.rec;
        if (best > rec.best + 0.01) found.push({ ex: e.n, kind: 'Est. 1RM', v: best });
        if (top > rec.top + 0.01) found.push({ ex: e.n, kind: 'Heaviest weight', v: top });
        if (bestSetVol > rec.bestSetVol + 0.01) found.push({ ex: e.n, kind: 'Best set volume', v: bestSetVol });
        if (!top && maxReps > rec.maxReps) found.push({ ex: e.n, kind: 'Most reps', v: maxReps });
      }
      const arr = prev || Object.assign([], { rec: { best: 0, top: 0, bestSetVol: 0, maxReps: 0, maxSec: 0 }, name: e.n });
      arr.push(h);
      arr.rec = { best: Math.max(arr.rec.best, best), top: Math.max(arr.rec.top, top), bestSetVol: Math.max(arr.rec.bestSetVol, bestSetVol), maxReps: Math.max(arr.rec.maxReps, maxReps), maxSec: Math.max(arr.rec.maxSec, maxSec) };
      arr.name = e.n;
      byEx.set(key, arr);
    }
    prs.set(l.id, found);
  }
  idx = { lifts, byEx, prs };
  idxVer = ver();
  return idx;
}
export const history = name => index().byEx.get(norm(name)) || [];
export const prsFor = liftId => index().prs.get(liftId) || [];
export const lastSession = (name, beforeStart = Infinity) => { const h = history(name).filter(x => x.start < beforeStart); return h[h.length - 1] || null; };

/** Best weight lifted for each rep count 1–12 (rep-max table). */
export function repMaxes(name) {
  const out = {};
  for (const h of history(name)) for (const s of h.work) {
    if (s.r >= 1 && s.r <= 15 && s.w > 0 && (!out[s.r] || s.w > out[s.r].w)) out[s.r] = { w: s.w, date: h.date };
  }
  // a heavier weight for more reps also beats fewer reps
  for (let r = 14; r >= 1; r--) if (out[r + 1] && (!out[r] || out[r + 1].w > out[r].w)) out[r] = { ...out[r + 1], implied: true };
  return out;
}

// ---------- progressive overload ----------
/** Plate step in kg for the user's units and the exercise's equipment. */
export function stepKg(equip, units) {
  if (units === 'metric') return equip === 'Dumbbell' ? 2 : 2.5;
  return (equip === 'Dumbbell' ? 5 : 5) * 0.45359237;
}
/** Round kg to the nearest loadable step in the user's display unit. */
export function roundLoad(kg, units) {
  if (units === 'metric') return Math.round(kg / 0.5) * 0.5;
  const lb = kg / 0.45359237;
  return Math.round(lb / 2.5) * 2.5 * 0.45359237;
}

/**
 * Double progression: work inside a rep range; once every working set reaches the top,
 * add the smallest load step and drop back to the bottom of the range.
 * target: { lo, hi } rep range (from the routine) or null to infer from history.
 * Returns { kind: 'add'|'reps'|'hold'|'new'|'deload', w, r, msg } with w in kg.
 */
export function suggest(name, target, beforeStart = Infinity) {
  const u = S().profile?.units || 'imperial';
  const hist = history(name).filter(x => x.start < beforeStart);
  const last = hist[hist.length - 1];
  if (!last) return { kind: 'new', msg: 'First time: pick a weight you could lift for 2–3 more reps.' };
  const info = exInfo(name);
  const work = last.work.filter(s => s.r > 0);
  if (!work.length) return null;
  if (info.type === 'bw' && !work.some(s => s.w > 0)) {
    const best = Math.max(...work.map(s => s.r));
    return { kind: 'reps', r: best + 1, msg: `Beat last time: aim for ${best + 1}+ reps on your top set.` };
  }
  const topW = Math.max(...work.map(s => s.w || 0));
  const topSets = work.filter(s => (s.w || 0) === topW);
  const lastReps = topSets.map(s => s.r);
  const range = target?.lo ? target : inferRange(lastReps);
  const allTop = lastReps.every(r => r >= range.hi);
  // plateau check: no e1RM progress in the last 4 sessions
  const recent = hist.slice(-4);
  const stalled = recent.length >= 4 && Math.max(...recent.slice(1).map(h => h.best)) <= recent[0].best * 1.005;
  if (allTop) {
    const w = roundLoad(topW + stepKg(info.equip, u), u);
    return { kind: 'add', w, r: range.lo, range, msg: `You hit ${range.hi}+ reps on every set. Add weight and aim for ${range.lo}–${range.hi} reps.` };
  }
  if (stalled) {
    return { kind: 'deload', w: roundLoad(topW * 0.9, u), r: range.hi, range, msg: 'No progress in 4 sessions. Try 10% less weight for higher reps this week, then build back up.' };
  }
  const minR = Math.min(...lastReps);
  return { kind: 'reps', w: topW, r: Math.min(range.hi, minR + 1), range, msg: `Same weight. Add a rep to your weakest set (aim for ${range.hi} reps on every set before adding weight).` };
}
function inferRange(reps) {
  const r = Math.max(...reps);
  if (r <= 5) return { lo: 3, hi: 5 };
  if (r <= 8) return { lo: 6, hi: 8 };
  if (r <= 12) return { lo: 8, hi: 12 };
  return { lo: 12, hi: 15 };
}

// ---------- aggregates ----------
export function weekStart(d) { const x = parseD(d); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return dstr(x); }
export function weekly(weeks = 12) {
  const end = weekStart(today());
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ x: addDays(end, -7 * i), vol: 0, sets: 0, n: 0, min: 0 });
  const m = new Map(out.map(o => [o.x, o]));
  for (const l of index().lifts) {
    const w = m.get(weekStart(l.date));
    if (!w) continue;
    w.vol += liftVolume(l); w.sets += liftSets(l); w.n++; w.min += liftMinutes(l);
  }
  return out;
}
/** Working sets per muscle group since a date. */
export function setsByMuscle(since) {
  const out = {};
  for (const l of index().lifts) {
    if (l.date < since) continue;
    for (const e of l.ex || []) {
      const m = exInfo(e.n).muscle;
      out[m] = (out[m] || 0) + e.sets.filter(isWork).length;
    }
  }
  return out;
}
export function liftDays(since) {
  const out = {};
  for (const l of index().lifts) if (!since || l.date >= since) out[l.date] = (out[l.date] || 0) + liftSets(l);
  return out;
}
export function streakWeeks() {
  const have = new Set(index().lifts.map(l => weekStart(l.date)));
  let w = weekStart(today()), n = 0;
  if (!have.has(w)) w = addDays(w, -7);
  while (have.has(w)) { n++; w = addDays(w, -7); }
  return n;
}

// ---------- display helpers ----------
export const U = () => S().profile?.units || 'imperial';
export function fmtLoad(kg, units = U()) {
  if (kg == null || !(kg > 0)) return '';
  const v = kgTo(kg, units);
  return String(Math.round(v * 10) / 10);
}
export function fmtVol(kg, units = U()) {
  const v = kgTo(kg, units);
  return v >= 100000 ? `${Math.round(v / 1000)}k` : v >= 10000 ? `${r1(v / 1000)}k` : Math.round(v).toLocaleString();
}
export function setText(s, type = 'wr', units = U()) {
  const wu = units === 'metric' ? 'kg' : 'lb';
  if (type === 'dur') return `${s.w > 0 ? fmtLoad(s.w, units) + ' ' + wu + ' · ' : ''}${s.sec || 0}s`;
  if (type === 'car') return `${s.dist ? (units === 'metric' ? r1(s.dist / 1000) + ' km' : r1(s.dist / 1609.34) + ' mi') : ''}${s.sec ? ' · ' + Math.round(s.sec / 60) + ' min' : ''}`;
  if (s.w > 0) return `${fmtLoad(s.w, units)} ${wu} × ${s.r || 0}`;
  return `${s.r || 0} reps`;
}

// ---------- starter routines ----------
const T = (n, sets, lo, hi, rest = 120) => ({ n, sets, lo, hi, rest });
export const TEMPLATES = [
  { name: 'Push', ex: [T('Bench Press (Barbell)', 3, 5, 8, 180), T('Seated Shoulder Press (Dumbbell)', 3, 8, 10), T('Incline Bench Press (Dumbbell)', 3, 8, 12), T('Lateral Raise (Dumbbell)', 3, 12, 15, 75), T('Triceps Rope Pushdown', 3, 10, 12, 75)] },
  { name: 'Pull', ex: [T('Deadlift (Barbell)', 3, 3, 5, 180), T('Pull Up', 3, 6, 10), T('Seated Cable Row', 3, 8, 12), T('Face Pull (Cable)', 3, 12, 15, 75), T('Hammer Curl (Dumbbell)', 3, 10, 12, 75)] },
  { name: 'Legs', ex: [T('Squat (Barbell)', 3, 5, 8, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Leg Press (Machine)', 3, 10, 12), T('Lying Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 4, 10, 15, 60)] },
  { name: 'Upper', ex: [T('Bench Press (Barbell)', 4, 5, 8, 180), T('Bent Over Row (Barbell)', 4, 6, 10), T('Overhead Press (Barbell)', 3, 6, 10), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60), T('Triceps Pushdown (Cable)', 2, 10, 12, 60)] },
  { name: 'Lower', ex: [T('Squat (Barbell)', 4, 5, 8, 180), T('Romanian Deadlift (Barbell)', 3, 8, 10), T('Bulgarian Split Squat', 3, 8, 12), T('Seated Leg Curl (Machine)', 3, 10, 12, 75), T('Standing Calf Raise (Machine)', 3, 10, 15, 60), T('Hanging Leg Raise', 3, 10, 15, 60)] },
  { name: 'Full Body A', ex: [T('Squat (Barbell)', 3, 5, 8, 180), T('Bench Press (Barbell)', 3, 5, 8, 180), T('Bent Over Row (Barbell)', 3, 8, 10), T('Lateral Raise (Dumbbell)', 2, 12, 15, 60), T('Plank', 3, 30, 60, 60)] },
  { name: 'Full Body B', ex: [T('Deadlift (Barbell)', 3, 3, 5, 180), T('Overhead Press (Barbell)', 3, 6, 8), T('Lat Pulldown (Cable)', 3, 8, 12), T('Bulgarian Split Squat', 2, 8, 12), T('Bicep Curl (Dumbbell)', 2, 10, 12, 60)] },
  { name: 'Strength 5×5', ex: [T('Squat (Barbell)', 5, 5, 5, 180), T('Bench Press (Barbell)', 5, 5, 5, 180), T('Bent Over Row (Barbell)', 5, 5, 5, 150)] },
];

export const MUSCLE_COLORS = {
  Chest: 'var(--p)', Back: 'var(--blue)', Shoulders: 'var(--c)', Biceps: 'var(--purple)', Triceps: 'var(--indigo)', Quads: 'var(--ok)',
  Hamstrings: 'var(--teal)', Glutes: 'var(--warn)', Calves: '#a2845e', Abs: 'var(--gold)', Traps: 'var(--water)', Forearms: '#8e8e93',
  'Full body': 'var(--danger)', Cardio: '#ff3b30', Other: 'var(--faint)',
};
export const muscleColor = m => MUSCLE_COLORS[m] || 'var(--faint)';
