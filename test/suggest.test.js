import { test } from 'node:test';
import assert from 'node:assert/strict';

// a tiny browser stand-in so the app's own modules run here
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {};
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, hidden: false, querySelector: () => null };
const store = await import('../public/js/store.js');
const { suggest, LIBRARY, exInfo } = await import('../public/js/lift.js');
const { estimateMax, profileOf } = await import('../public/js/estimate.js');
const { today, addDays } = await import('../public/js/util.js');

const LB = 0.45359237, lb = kg => Math.round(kg / LB * 10) / 10;
const DAY = 864e5;
/** sessions: [daysAgo, exercise, [[weight, reps, rpe?], ...]] with weights in the chosen units */
function setup(sessions, { units = 'metric', routines = [], weight = 80 } = {}) {
  const S = store.S(), f = units === 'metric' ? 1 : LB;
  for (const k of ['lifts', 'routines', 'weights', 'exercises']) S[k] = {};
  S.profile = { units, weightKg: weight }; S.liftProgram = null;
  sessions.forEach(([ago, n, sets], i) => { S.lifts['l' + i] = { id: 'l' + i, date: addDays(today(), -ago), start: Date.now() - ago * DAY + i, title: 'x', ex: [{ n, sets: sets.map(([w, r, rpe]) => ({ w: w ? w * f : null, r, rpe })) }], u: 1 }; });
  routines.forEach((r, i) => { S.routines['r' + i] = { id: 'r' + i, name: 'R', ex: [r], u: 1 }; });
  store.put('weights', today(), { date: today(), kg: weight }); // also bumps the version so nothing stale is reused
}
const three = (w, r, rpe) => [[w, r, rpe], [w, r, rpe], [w, r, rpe]];

test('every weighted exercise in the library has an estimate or is left out on purpose', () => {
  const without = LIBRARY.filter(e => e.type === 'wr' && !profileOf(e)).map(e => e.name).sort();
  assert.deepEqual(without, ['Assisted Pull Up (Machine)', 'Atlas Stone', 'Cable Crunch', 'Cable Woodchop', 'External Rotation (Cable)', 'Farmers Walk', 'Jefferson Curl', 'Kettlebell Swing',
    'Medicine Ball Slam', 'Neck Curl (Plate)', 'Overhead Squat', 'Pallof Press', 'Sandbag Carry', 'Sled Push', 'Svend Press', 'Turkish Get Up', 'Wrist Roller', 'Yoke Walk'].sort());
});

test('a new exercise gets a starting weight from the closest lifts', () => {
  setup([[3, 'Bench Press (Barbell)', three(80, 8)], [4, 'Squat (Barbell)', three(100, 8)]]); // bench max about 101 kg
  const s = suggest('Bench Press (Dumbbell)', { lo: 8, hi: 12 });
  assert.equal(s.kind, 'new'); assert.equal(s.r, 10);
  assert.ok(s.w >= 24 && s.w <= 30, `each dumbbell ${s.w}`);
  assert.match(s.msg, /Bench Press/); assert.doesNotMatch(s.msg, /Squat/); assert.match(s.msg, /each hand/);
  const leg = suggest('Leg Extension (Machine)', { lo: 10, hi: 15 });
  assert.match(leg.msg, /Squat/); assert.ok(leg.w > 30 && leg.w < 60, `leg extension ${leg.w}`);
});

test('a small lift does not drag down a big one', () => {
  setup([[3, 'Bench Press (Barbell)', three(80, 8)]]);
  const alone = suggest('Overhead Press (Barbell)', null).w;
  setup([[3, 'Bench Press (Barbell)', three(80, 8)], [3, 'Lateral Raise (Dumbbell)', three(5, 12)]]);
  assert.equal(suggest('Overhead Press (Barbell)', null).w, alone);
});

test('estimates are sensible for the starter routines of a light and a strong lifter', () => {
  for (const [bench, squat] of [[25, 35], [60, 80], [120, 170]]) { // working weights for 8 reps
    setup([[2, 'Bench Press (Barbell)', three(bench, 8)], [2, 'Squat (Barbell)', three(squat, 8)]]);
    const w = (n, lo = 8, hi = 12) => suggest(n, { lo, hi }).w;
    assert.ok(w('Incline Bench Press (Barbell)') < bench); assert.ok(w('Overhead Press (Barbell)') < w('Incline Bench Press (Barbell)'));
    assert.ok(w('Lateral Raise (Dumbbell)', 12, 15) <= Math.max(2, bench * 0.14)); assert.ok(w('Leg Press (Machine)') > squat);
    assert.ok(w('Bicep Curl (Dumbbell)') < w('Bicep Curl (Barbell)')); assert.ok(w('Romanian Deadlift (Barbell)') < squat);
    for (const e of LIBRARY) { const s = e.type === 'wr' && suggest(e.name, null); if (s?.kind === 'new' && s.w != null) assert.ok(s.w > 0 && Number.isFinite(s.w), e.name); }
  }
});

test('estimates match loadable steps in pounds', () => {
  setup([[3, 'Bench Press (Barbell)', three(185, 8)]], { units: 'imperial' });
  for (const n of ['Bench Press (Dumbbell)', 'Overhead Press (Barbell)', 'Triceps Pushdown (Cable)']) assert.equal(lb(suggest(n, null).w) % 5, 0, n);
});

test('higher rep targets mean less weight; old lifts count for less', () => {
  setup([[3, 'Bench Press (Barbell)', three(100, 8)]]);
  const n = 'Incline Bench Press (Barbell)';
  assert.ok(suggest(n, { lo: 12, hi: 15 }).w < suggest(n, { lo: 6, hi: 8 }).w);
  const fresh = suggest(n, { lo: 8, hi: 12 }).w;
  setup([[300, 'Bench Press (Barbell)', three(100, 8)]]);
  assert.ok(suggest(n, { lo: 8, hi: 12 }).w < fresh);
});

test('the first set corrects the estimate', () => {
  setup([[3, 'Bench Press (Barbell)', three(80, 8)]]);
  const go = (w, r) => suggest('Bench Press (Dumbbell)', { lo: 8, hi: 12 }, Infinity, [{ w, r, done: true, t: 'n' }, { w: null, r: null, t: 'n' }]);
  assert.ok(go(24, 18).w > 24); assert.ok(go(24, 5).w < 24); assert.equal(go(24, 10).w, 24);
  assert.ok(go(20, 30).w <= 26);
  assert.ok(go(2, 3).w > 0);
});

test('body-weight lifts work both ways', () => {
  setup([[3, 'Pull Up', [[0, 10], [0, 8]]]]);
  const s = suggest('Lat Pulldown (Cable)', { lo: 8, hi: 12 });
  assert.ok(s.w >= 50 && s.w <= 72.5, `pulldown ${s.w}`);
  setup([[3, 'Lat Pulldown (Cable)', three(75, 10)]]);
  assert.ok(suggest('Pull Up', { lo: 6, hi: 10 }).r >= 1);
  setup([[3, 'Lat Pulldown (Cable)', three(30, 10)]]);
  assert.match(suggest('Pull Up', { lo: 6, hi: 10 }).msg, /assisted/);
});

test('nothing related: says so instead of guessing', () => {
  setup([[3, 'Squat (Barbell)', three(100, 8)]]);
  const s = suggest('Lateral Raise (Dumbbell)', null);
  assert.equal(s.w, undefined); assert.match(s.msg, /no related lifts/);
  assert.equal(estimateMax({ name: 'Bench Press (Barbell)', equip: 'Barbell' }, []), null);
  assert.match(suggest('Plank', null).msg, /seconds/);
});

test('custom exercises are placed by their name', () => {
  setup([[3, 'Seated Cable Row', three(70, 10)]]);
  store.put('exercises', 'c1', { id: 'c1', name: 'Chest Supported Incline Row', muscle: 'Back', equip: 'Dumbbell', type: 'wr', mChecked: 1 });
  assert.equal(exInfo('Chest Supported Incline Row').equip, 'Dumbbell');
  const s = suggest('Chest Supported Incline Row', null);
  assert.ok(s.w >= 20 && s.w <= 36, `row ${s.w}`);
});

test('growth range: reps first, then weight', () => {
  setup([[3, 'Bench Press (Barbell)', three(80, 8)]]);
  let s = suggest('Bench Press (Barbell)', null);
  assert.deepEqual([s.kind, s.w, s.r, s.range.lo, s.range.hi], ['reps', 80, 9, 8, 12]);
  setup([[3, 'Bench Press (Barbell)', three(80, 12)]]);
  s = suggest('Bench Press (Barbell)', null);
  assert.deepEqual([s.kind, s.w, s.r], ['add', 82.5, 8]);
});

test('heavy triples with no range set: lighter, longer sets; a routine range is respected', () => {
  setup([[3, 'Squat (Barbell)', three(140, 3)]]);
  const s = suggest('Squat (Barbell)', null);
  assert.equal(s.kind, 'hold'); assert.ok(s.w < 140 && s.r === 8); assert.match(s.msg, /muscle growth/);
  setup([[3, 'Squat (Barbell)', three(140, 3)]], { routines: [{ n: 'Squat (Barbell)', sets: 3, lo: 3, hi: 5 }] });
  const r = suggest('Squat (Barbell)', null);
  assert.deepEqual([r.kind, r.w, r.r], ['reps', 140, 4]); assert.match(r.msg, /6–10/);
  store.S().routines = {}; store.S().liftProgram = { key: 'w531' };
  assert.notEqual(suggest('Squat (Barbell)', null).kind, 'hold');
});

test('small dumbbells: extra reps before a big jump', () => {
  setup([[3, 'Lateral Raise (Dumbbell)', three(15, 15)]], { units: 'imperial' });
  const s = suggest('Lateral Raise (Dumbbell)', { lo: 12, hi: 15 });
  assert.equal(s.kind, 'reps'); assert.equal(s.r, 16); assert.match(s.msg, /big jump \(\+33%\)/);
  setup([[3, 'Lateral Raise (Dumbbell)', three(15, 20)]], { units: 'imperial' });
  assert.equal(suggest('Lateral Raise (Dumbbell)', { lo: 12, hi: 15 }).kind, 'add');
});

test('stuck: more sets when weekly sets are low, lighter week when they are not', () => {
  const stuck = ago => [ago, 'Bench Press (Barbell)', three(80, 9)];
  setup([24, 17, 10, 3].map(stuck));
  assert.equal(suggest('Bench Press (Barbell)', { lo: 8, hi: 12 }).kind, 'sets');
  setup([24, 22, 20, 17, 15, 13, 10, 8, 6, 5, 4, 3, 2, 1].map(stuck));
  assert.equal(suggest('Bench Press (Barbell)', { lo: 8, hi: 12 }).kind, 'deload');
  setup([24, 17, 10, 3].map(a => [a, 'Bench Press (Barbell)', three(80, 9, 6)]));
  assert.match(suggest('Bench Press (Barbell)', { lo: 8, hi: 12 }).msg, /closer to failure/);
});

test('assisted machine: progress means less help', () => {
  setup([[3, 'Assisted Pull Up (Machine)', three(30, 12)]]);
  const s = suggest('Assisted Pull Up (Machine)', { lo: 8, hi: 12 });
  assert.equal(s.kind, 'add'); assert.ok(s.w < 30);
});
