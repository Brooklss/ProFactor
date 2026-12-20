// VO2 max science: workout library, multi-week programs, fitness tests, norms, HR zones.
import { S, list } from './store.js';
import { ageOf } from './calc.js';
import { today, addDays, dayDiff, r0, r1, sum, parseD } from './util.js';

export const ZONES = [
  { z: 1, name: 'Recovery', lo: 0.50, hi: 0.60, color: '#7d8597', met: 3.5 },
  { z: 2, name: 'Endurance', lo: 0.60, hi: 0.70, color: '#36c98e', met: 6.5 },
  { z: 3, name: 'Tempo', lo: 0.70, hi: 0.80, color: '#ffc145', met: 8.5 },
  { z: 4, name: 'Threshold', lo: 0.80, hi: 0.90, color: '#ff8a3d', met: 10.5 },
  { z: 5, name: 'VO2 max', lo: 0.90, hi: 1.00, color: '#ff3b30', met: 12.5 },
];

// ---- workout builders ----
const P = (label, sec, zone, kind = 'work', cue = '') => ({ label, sec, zone, kind, cue });
const warm = (min = 10) => P('Warm-up', min * 60, 2, 'warm', 'Easy pace, build gradually. Add 2–3 short pickups at the end.');
const cool = (min = 5) => P('Cool-down', min * 60, 1, 'cool', 'Easy, let your heart rate come down.');
function reps(n, work, rec, { wz = 5, rz = 1, wl = 'Hard', rl = 'Recover', wc = '', rc = '' } = {}) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push(P(`${wl} ${i}/${n}`, work, wz, 'work', wc));
    if (i < n && rec) out.push(P(rl, rec, rz, 'rec', rc));
  }
  return out;
}
const rest = (sec, label = 'Set break') => P(label, sec, 1, 'rest', 'Walk or spin easy.');

export const WORKOUTS = {
  n4x4: {
    name: 'Norwegian 4×4', level: 'Intermediate', tag: 'VO2 max',
    desc: '4 × 4 min at 90–95% max HR with 3 min active recovery.',
    why: 'The best-studied VO2 max session. Each 4-minute rep spends 2–3 minutes near VO2 max, the main signal for a bigger, stronger heart.',
    phases: [warm(10), ...reps(4, 240, 180, { wz: 5, rz: 2, wc: 'Hard but steady: 90–95% max HR. You can say a few words, not sentences.', rc: 'Keep moving at ~70% max HR.' }), cool()],
  },
  n3x4: {
    name: '3×4 Intro Intervals', level: 'Beginner', tag: 'VO2 max',
    desc: '3 × 4 min hard with 3 min easy. A gentler start to 4×4 training.',
    why: 'Builds tolerance for long VO2 intervals before progressing to 4 or 5 reps.',
    phases: [warm(10), ...reps(3, 240, 180, { wz: 5, rz: 2, wc: 'Aim for 88–93% max HR.', rc: 'Easy jog/spin.' }), cool()],
  },
  n5x4: {
    name: '5×4 Advanced', level: 'Advanced', tag: 'VO2 max',
    desc: '5 × 4 min at 90–95% max HR, 3 min recovery.',
    why: 'More total time at VO2 max for trained athletes who have plateaued on 4×4.',
    phases: [warm(12), ...reps(5, 240, 180, { wz: 5, rz: 2, wc: '90–95% max HR.', rc: 'Active recovery.' }), cool()],
  },
  s3030: {
    name: '30/30 Repeats', level: 'Intermediate', tag: 'VO2 max',
    desc: '2 sets of 10 × 30 s hard / 30 s easy, 3 min between sets.',
    why: 'Short reps let you accumulate lots of time near VO2 max with less fatigue. Heart rate stays high through the easy 30s.',
    phases: [warm(8), ...reps(10, 30, 30, { wz: 5, rz: 2, wl: 'Fast', rl: 'Easy', wc: 'Fast, about 3 km race effort.', rc: 'Easy, keep moving.' }), rest(180), ...reps(10, 30, 30, { wz: 5, rz: 2, wl: 'Fast', rl: 'Easy', wc: 'Fast, controlled.', rc: 'Easy.' }), cool()],
  },
  micro: {
    name: '10 × 1 min', level: 'Beginner', tag: 'VO2 max',
    desc: '10 × 1 min hard with 1 min easy.',
    why: 'Classic time-efficient HIIT that improves VO2 max in untrained and recreational athletes.',
    phases: [warm(8), ...reps(10, 60, 60, { wz: 5, rz: 1, wc: 'Hard: ~90% effort.', rc: 'Easy.' }), cool()],
  },
  tabata: {
    name: 'Tabata ×2', level: 'Advanced', tag: 'Anaerobic',
    desc: '2 rounds of 8 × 20 s all-out / 10 s rest.',
    why: 'Very short and brutal. Trains both aerobic and anaerobic capacity in minimal time.',
    phases: [warm(8), ...reps(8, 20, 10, { wz: 5, rz: 1, wl: 'All-out', rl: 'Rest', wc: 'Maximum effort.', rc: 'Breathe.' }), rest(120), ...reps(8, 20, 10, { wz: 5, rz: 1, wl: 'All-out', rl: 'Rest', wc: 'Maximum effort.', rc: 'Breathe.' }), cool()],
  },
  t102030: {
    name: '10-20-30', level: 'Beginner', tag: 'VO2 max',
    desc: '3 blocks of 5 × (30 s easy, 20 s moderate, 10 s sprint), 2 min between blocks.',
    why: 'Fun, game-like structure shown to improve VO2 max and 5K time with less total training volume.',
    phases: [warm(10), ...[1, 2, 3].flatMap(b => [
      ...Array.from({ length: 5 }, (_, i) => [P(`Easy ${i + 1}/5`, 30, 2, 'rec'), P('Moderate', 20, 3, 'work'), P('Sprint!', 10, 5, 'work', 'Near max speed.')]).flat(),
      ...(b < 3 ? [rest(120, `Block ${b} done`)] : [])]), cool()],
  },
  pyramid: {
    name: 'Pyramid 1-2-3-4-3-2-1', level: 'Intermediate', tag: 'VO2 max',
    desc: 'Hard minutes up and back down the ladder, equal-time easy recovery.',
    why: 'Mixes short and long reps to keep the session engaging while accumulating ~16 min of hard work.',
    phases: [warm(10), ...[1, 2, 3, 4, 3, 2, 1].flatMap((m, i, a) => [P(`${m} min hard`, m * 60, m >= 3 ? 4 : 5, 'work', m >= 3 ? 'Strong, ~88–92% max HR.' : 'Faster, ~92–95% max HR.'), ...(i < a.length - 1 ? [P('Easy', m * 60, 1, 'rec')] : [])]), cool()],
  },
  long5x5: {
    name: '5 × 5 min', level: 'Advanced', tag: 'VO2 max',
    desc: '5 × 5 min at 88–92% max HR with 2.5 min recovery.',
    why: 'Long VO2 intervals with short rest. Big aerobic stimulus for experienced athletes.',
    phases: [warm(12), ...reps(5, 300, 150, { wz: 4, rz: 2, wc: 'Strong and steady, 88–92% max HR.', rc: 'Easy.' }), cool()],
  },
  sit: {
    name: 'Sprint Intervals 6×30s', level: 'Intermediate', tag: 'Sprint',
    desc: '6 × 30 s all-out with 4 min easy recovery.',
    why: 'Sprint interval training improves VO2 max and mitochondrial capacity with just 3 minutes of hard work.',
    phases: [warm(10), ...reps(6, 30, 240, { wz: 5, rz: 1, wl: 'Sprint', wc: 'All-out!', rc: 'Very easy, full recovery.' }), cool()],
  },
  threshold: {
    name: 'Threshold 3×10', level: 'Intermediate', tag: 'Threshold',
    desc: '3 × 10 min at 85–88% max HR with 3 min easy.',
    why: 'Raises lactate threshold so you can hold a higher fraction of your VO2 max for longer.',
    phases: [warm(10), ...reps(3, 600, 180, { wz: 4, rz: 2, wc: 'Comfortably hard. Could speak short phrases.', rc: 'Easy.' }), cool()],
  },
  hills: {
    name: 'Hill Repeats 8×60s', level: 'Intermediate', tag: 'VO2 max',
    desc: '8 × 60 s hard uphill, walk/jog back down.',
    why: 'Hills push heart rate high with lower impact and build leg power.',
    phases: [warm(10), ...reps(8, 60, 90, { wz: 5, rz: 1, wl: 'Uphill', rl: 'Down easy', wc: 'Drive arms, strong effort.', rc: 'Walk or jog down.' }), cool()],
  },
  bw_hiit: {
    name: 'Bodyweight HIIT Circuit', level: 'Beginner', tag: 'No equipment',
    desc: '4 rounds of 5 moves, 40 s on / 20 s off. No equipment.',
    why: 'Gets heart rate into zones 4–5 anywhere: hotel room, living room, park.',
    phases: [P('Warm-up: jumping jacks', 120, 2, 'warm'), P('Warm-up: lunges + arm circles', 120, 2, 'warm'),
      ...[1, 2, 3, 4].flatMap(r => [...['Burpees', 'Jump squats', 'Mountain climbers', 'High knees', 'Skater hops'].flatMap((ex, i) => [P(`${ex} (R${r})`, 40, 5, 'work', 'Max reps with good form.'), ...(i < 4 ? [P('Rest', 20, 2, 'rec')] : [])]), ...(r < 4 ? [rest(60, `Round ${r} done`)] : [])]),
      P('Cool-down: walk + stretch', 180, 1, 'cool')],
  },
  z2_30: { name: 'Zone 2 · 30 min', level: 'All', tag: 'Base', desc: '30 min steady at 60–70% max HR.', why: 'Easy aerobic volume builds mitochondria and capillaries, the foundation that lets hard sessions pay off.', phases: [P('Zone 2 steady', 1800, 2, 'steady', 'Conversational pace. Nose-breathing is a good check.')] },
  z2_45: { name: 'Zone 2 · 45 min', level: 'All', tag: 'Base', desc: '45 min steady at 60–70% max HR.', why: 'Easy aerobic volume. Most of your weekly training time should look like this.', phases: [P('Zone 2 steady', 2700, 2, 'steady', 'Conversational pace.')] },
  z2_60: { name: 'Zone 2 · 60 min', level: 'All', tag: 'Base', desc: '60 min steady at 60–70% max HR.', why: 'Long easy sessions extend aerobic endurance.', phases: [P('Zone 2 steady', 3600, 2, 'steady', 'Conversational pace.')] },
  cooper: {
    name: 'Cooper 12-min Test', level: 'Test', tag: 'Test',
    desc: 'Cover as much distance as you can in 12 minutes (track or flat route).',
    why: 'Distance covered in 12 minutes predicts VO2 max. Retest every 4–8 weeks to track progress.',
    test: 'cooper',
    phases: [warm(10), P('TEST: max distance', 720, 5, 'work', 'Even pacing! Note your distance at the end.'), cool(5)],
  },
};

// ---- programs ----
const wk = (...ws) => ws.map(w => ({ w }));
export const PROGRAMS = {
  vo2builder: {
    name: 'VO2 Max Builder', weeks: 8, perWeek: 3, level: 'Intermediate',
    desc: 'Progressive 8-week plan: one long-interval day, one easy Zone 2 day, one short-interval day each week, ending with a retest.',
    days: [0, 2, 5],
    plan: [wk('n3x4', 'z2_30', 'micro'), wk('n3x4', 'z2_45', 's3030'), wk('n4x4', 'z2_45', 's3030'), wk('n4x4', 'z2_45', 'pyramid'),
      wk('n4x4', 'z2_60', 's3030'), wk('n5x4', 'z2_45', 'long5x5'), wk('n5x4', 'z2_60', 's3030'), wk('z2_30', 'n3x4', 'cooper')],
  },
  norwegian: {
    name: 'Norwegian 4×4 Classic', weeks: 6, perWeek: 3, level: 'Intermediate',
    desc: 'Two 4×4 sessions plus one easy aerobic session per week, the format used in the landmark heart-health trials.',
    days: [0, 3, 5],
    plan: [wk('n3x4', 'z2_30', 'n3x4'), wk('n4x4', 'z2_30', 'n3x4'), wk('n4x4', 'z2_45', 'n4x4'), wk('n4x4', 'z2_45', 'n4x4'), wk('n5x4', 'z2_45', 'n4x4'), wk('n4x4', 'z2_30', 'cooper')],
  },
  norwegian2: {
    name: '4×4 Twice a Week', weeks: 8, perWeek: 2, level: 'All levels',
    desc: 'Just two Norwegian 4×4 sessions a week, no easy days. For when you lift most days and don’t have energy for more cardio.',
    days: [0, 3],
    plan: [wk('n3x4', 'n3x4'), wk('n3x4', 'n4x4'), wk('n4x4', 'n4x4'), wk('n4x4', 'n4x4'), wk('n4x4', 'n4x4'), wk('n4x4', 'n4x4'), wk('n4x4', 'n4x4'), wk('n4x4', 'cooper')],
  },
  beginner: {
    name: 'HIIT Starter', weeks: 4, perWeek: 3, level: 'Beginner',
    desc: 'Ease into interval training with fun formats and a no-equipment circuit.',
    days: [0, 2, 4],
    plan: [wk('t102030', 'z2_30', 'bw_hiit'), wk('t102030', 'z2_30', 'micro'), wk('micro', 'z2_45', 'bw_hiit'), wk('t102030', 'z2_30', 'cooper')],
  },
  crunch: {
    name: 'Time-Crunched', weeks: 4, perWeek: 3, level: 'Advanced',
    desc: 'Maximum fitness in about 25 minutes per session using short, very hard efforts.',
    days: [0, 2, 4],
    plan: [wk('sit', 's3030', 'tabata'), wk('sit', 'micro', 'tabata'), wk('s3030', 'sit', 'tabata'), wk('sit', 's3030', 'cooper')],
  },
  polarized: {
    name: 'Polarized Base', weeks: 6, perWeek: 4, level: 'All levels',
    desc: '80/20 training: three easy Zone 2 sessions and one hard interval day each week.',
    days: [0, 2, 4, 6],
    plan: [wk('z2_45', 'n3x4', 'z2_30', 'z2_60'), wk('z2_45', 'hills', 'z2_30', 'z2_60'), wk('z2_45', 'n4x4', 'z2_45', 'z2_60'), wk('z2_45', 'threshold', 'z2_45', 'z2_60'), wk('z2_45', 'n4x4', 'z2_45', 'z2_60'), wk('z2_30', 'pyramid', 'z2_30', 'cooper')],
  },
};

export const workoutMinutes = w => r0(sum(w.phases.map(p => p.sec)) / 60);
export const hardMinutes = w => r1(sum(w.phases.filter(p => p.zone >= 4 && (p.kind === 'work' || p.kind === 'steady')).map(p => p.sec)) / 60);

// Program schedule: dates for each session given a start date.
export function programSchedule(prog = S().program) {
  if (!prog) return [];
  const def = PROGRAMS[prog.id];
  if (!def) return [];
  const out = [];
  // with your own weekdays, sessions fill those days in order from the start date; otherwise the plan's default spacing
  let dates = null, k = 0;
  if (prog.days?.length) {
    const total = def.plan.reduce((a, w) => a + w.length, 0);
    dates = [];
    for (let d = prog.start; dates.length < total; d = addDays(d, 1)) if (prog.days.includes(parseD(d).getDay())) dates.push(d);
  }
  def.plan.forEach((week, wi) => week.forEach((sess, si) => {
    const date = dates ? dates[k++] : addDays(prog.start, wi * 7 + (def.days[si] ?? si * 2));
    const done = list('workouts').find(w => w.programKey === `${prog.id}:${prog.start}:${wi}:${si}`);
    out.push({ week: wi + 1, idx: si, date, workoutId: sess.w, key: `${prog.id}:${prog.start}:${wi}:${si}`, done: !!done });
  }));
  return out;
}
export function nextSession() {
  const sch = programSchedule();
  return sch.find(s => !s.done && s.date >= addDays(today(), -2)) || null;
}

// ---- heart rate ----
export function hrMax() {
  const p = S().profile;
  if (p?.hrMax) return p.hrMax;
  return r0(208 - 0.7 * ageOf(p || {}));
}
export function zoneRange(z) {
  const max = hrMax(), rest = S().profile?.hrRest;
  const Z = ZONES[z - 1];
  if (rest) return [r0(rest + Z.lo * (max - rest)), r0(rest + Z.hi * (max - rest))];
  return [r0(max * Z.lo), r0(max * Z.hi)];
}

// ---- VO2 estimates ----
export const TESTS = {
  cooper: { name: 'Cooper 12-min run', fields: [{ k: 'dist', label: 'Distance covered', unit: 'dist' }], calc: (v) => (v.distM - 504.9) / 44.73 },
  mile15: { name: '1.5-mile run', fields: [{ k: 'time', label: 'Time (mm:ss)', unit: 'time' }], calc: v => 3.5 + 483 / (v.timeSec / 60) },
  rockport: { name: 'Rockport 1-mile walk', fields: [{ k: 'time', label: 'Walk time (mm:ss)', unit: 'time' }, { k: 'hr', label: 'Heart rate at finish (bpm)' }], calc: (v, p, kg, age) => 132.853 - 0.0769 * (kg / 0.45359237) - 0.3877 * age + 6.315 * (p.sex === 'female' ? 0 : 1) - 3.2649 * (v.timeSec / 60) - 0.1565 * v.hr },
  race: { name: 'Race result (any distance)', fields: [{ k: 'raceKm', label: 'Distance (km)' }, { k: 'time', label: 'Finish time (h:mm:ss)', unit: 'time' }], calc: v => vdot(v.raceKm * 1000, v.timeSec / 60) },
  resting: { name: 'Resting heart rate (Uth)', fields: [{ k: 'hrRest', label: 'Resting HR (bpm)' }, { k: 'hrMax', label: 'Max HR (blank = estimate)' }], calc: (v) => 15.3 * (v.hrMax || hrMax()) / v.hrRest },
  watch: { name: 'Watch / lab value', fields: [{ k: 'vo2', label: 'VO2 max (ml/kg/min)' }], calc: v => v.vo2 },
};
// Jack Daniels' VDOT from race performance.
export function vdot(meters, minutes) {
  const v = meters / minutes;
  const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const pct = 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
  return vo2 / pct;
}
export function parseTime(s) {
  const parts = String(s).trim().split(':').map(Number);
  if (parts.some(isNaN)) return NaN;
  return parts.reduce((a, b) => a * 60 + b, 0);
}

// Cooper-Institute-style category thresholds (very poor | poor | fair | good | excellent | superior).
const NORMS = {
  male: { ages: [20, 30, 40, 50, 60, 70], cuts: [[33, 37, 42, 46, 52], [31, 35, 39, 44, 49], [30, 33, 37, 41, 46], [26, 31, 35, 38, 43], [22, 26, 30, 34, 39], [20, 23, 27, 31, 36]], median: [44, 41, 38, 35, 31, 28] },
  female: { ages: [20, 30, 40, 50, 60, 70], cuts: [[28, 32, 37, 41, 47], [27, 31, 35, 39, 44], [25, 29, 33, 36, 41], [22, 26, 30, 33, 37], [20, 23, 27, 30, 34], [18, 21, 24, 27, 31]], median: [38, 35, 32, 29, 26, 24] },
};
export const CATS = ['Very poor', 'Poor', 'Fair', 'Good', 'Excellent', 'Superior'];
export const CAT_COLORS = ['#ff3b30', '#ff8a3d', '#ffc145', '#9ad94f', '#36c98e', '#4a9dff'];
export function vo2Category(vo2, p = S().profile) {
  const n = NORMS[p?.sex === 'female' ? 'female' : 'male'];
  const age = ageOf(p || {});
  const i = Math.max(0, Math.min(5, Math.floor((Math.max(20, age) - 20) / 10)));
  const cuts = n.cuts[i];
  let c = cuts.findIndex(x => vo2 < x);
  if (c === -1) c = 5;
  return { idx: c, label: CATS[c], color: CAT_COLORS[c], cuts };
}
export function fitnessAge(vo2, p = S().profile) {
  const n = NORMS[p?.sex === 'female' ? 'female' : 'male'];
  const { ages, median } = n;
  if (vo2 >= median[0]) return Math.max(18, r0(20 - (vo2 - median[0]) / ((median[0] - median[1]) / 10)));
  for (let i = 0; i < ages.length - 1; i++) {
    if (vo2 <= median[i] && vo2 >= median[i + 1]) return r0(ages[i] + (median[i] - vo2) / (median[i] - median[i + 1]) * 10);
  }
  return Math.min(95, r0(70 + (median[5] - vo2) / ((median[4] - median[5]) / 10)));
}

// ---- energy for a session ----
export function sessionCalories({ minutes, avgHr, phases }, p = S().profile, kg = 75) {
  const age = ageOf(p || {});
  if (avgHr > 60) {
    const perMin = p?.sex === 'female'
      ? (-20.4022 + 0.4472 * avgHr - 0.1263 * kg + 0.074 * age) / 4.184
      : (-55.0969 + 0.6309 * avgHr + 0.1988 * kg + 0.2017 * age) / 4.184;
    return r0(Math.max(0, perMin * minutes));
  }
  if (phases?.length) return r0(sum(phases.map(ph => ZONES[(ph.zone || 2) - 1].met * 3.5 * kg / 200 * ph.sec / 60)));
  return r0(7 * 3.5 * kg / 200 * minutes);
}
