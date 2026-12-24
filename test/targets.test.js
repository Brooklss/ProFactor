// Every set gets its own target, going by that same set last time.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {};
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, hidden: false, querySelector: () => null };
const store = await import('../public/js/store.js');
const { suggest, targetsFor, fmtLoad } = await import('../public/js/lift.js');
const { targetText } = await import('../public/js/intensity.js');
const { programWorkout, PROGRAMS } = await import('../public/js/gym.js');
const { today, addDays } = await import('../public/js/util.js');

const LB = 0.45359237, BENCH = 'Bench Press (Barbell)', INCLINE = 'Incline Bench Press (Barbell)', ROW = 'Lat Pulldown (Cable)';
/** sessions: [daysAgo, exercise, [[weight, reps, { t, p, rpe }], ...], { pain }] */
function setup(sessions, { units = 'metric', injuries = [] } = {}) {
  const S = store.S(), f = units === 'metric' ? 1 : LB;
  for (const k of ['lifts', 'routines', 'weights', 'exercises', 'injuries', 'blocks']) S[k] = {};
  S.profile = { units, weightKg: 80 }; S.liftProgram = null; S.plan = null;
  sessions.forEach(([ago, n, sets, more], i) => { S.lifts['l' + i] = { id: 'l' + i, date: addDays(today(), -ago), start: Date.now() - ago * 864e5 + i, title: 'x', ex: [{ n, ...more, sets: sets.map(([w, r, x]) => ({ w: w ? w * f : null, r, t: 'n', ...x })) }], u: 1 }; });
  injuries.forEach((x, i) => { S.injuries['i' + i] = { side: 'right', sev: 'moderate', u: 1, ...x }; });
  store.put('weights', today(), { date: today(), kg: 80 });
}
const blank = (n, t = 'n') => Array.from({ length: n }, () => ({ w: null, r: null, t }));
const range = (lo, hi) => ({ lo, hi });
/** Targets as [weight, reps] for a number of plain sets, or for a given list of them. */
const aim = (n, target, sets = 3) => { const s = suggest(n, target); return targetsFor(n, s, typeof sets === 'number' ? blank(sets) : sets).map(t => t && [t.w, t.r]); };

test('each set beats its own last time, not the weakest one', () => {
  setup([[3, INCLINE, [[35, 6], [35, 5], [35, 4]]]]);
  assert.deepEqual(aim(INCLINE, null), [[35, 7], [35, 6], [35, 5]]);
  setup([[3, INCLINE, [[35, 9, { rpe: 6 }], [35, 9, { rpe: 7 }], [35, 8, { rpe: 7 }]]]]);
  assert.deepEqual(aim(INCLINE, range(8, 12)), [[35, 11], [35, 11], [35, 10]], 'easy last time: two more');
});
test('a set at the top of the range waits there until the others catch up, then all get more weight', () => {
  setup([[3, BENCH, [[80, 12], [80, 10], [80, 9]]]]); assert.deepEqual(aim(BENCH, range(8, 12)), [[80, 12], [80, 11], [80, 10]]);
  setup([[3, BENCH, [[80, 14], [80, 11], [80, 9]]]]); assert.deepEqual(aim(BENCH, range(8, 12)), [[80, 14], [80, 12], [80, 10]], 'never fewer than last time');
  setup([[3, BENCH, [[80, 13], [80, 12], [80, 12]]]]); assert.deepEqual(aim(BENCH, range(8, 12)), [[82.5, 8], [82.5, 8], [82.5, 8]]);
});
test('back-off sets and lighter sets on the way up keep their own weight', () => {
  setup([[3, ROW, [[102.5, 10, { p: 4 }], [102.5, 9], [100, 8, { p: 12 }]]]]);
  assert.deepEqual(aim(ROW, range(8, 12)), [[102.5, 11], [102.5, 10], [100, 9]]);
  setup([[3, BENCH, [[60, 12], [70, 10], [80, 8]]]]);
  assert.deepEqual(aim(BENCH, range(8, 12)), [[62.5, 11], [70, 11], [80, 9]], '62.5 × 11 is a little better than 60 × 12');
  setup([[3, BENCH, [[80, 12], [80, 12], [70, 10]]]]);
  assert.deepEqual(aim(BENCH, range(8, 12)), [[82.5, 8], [82.5, 8], [70, 11]], 'more weight on the heavy sets only');
  setup([24, 22, 20, 17, 15, 13, 10, 8, 6, 5, 4, 3, 2, 1].map(a => [a, BENCH, [[80, 9], [80, 9], [60, 11]]]));
  const easy = aim(BENCH, range(8, 12)); assert.equal(suggest(BENCH, range(8, 12)).kind, 'deload'); assert.deepEqual(easy.map(x => x[0]), [72, 72, 60], 'an easy week is not heavier on any set');
});
test('extra sets, warm-ups, drops and sets of only partials', () => {
  setup([[3, BENCH, [[40, 10, { t: 'w' }], [80, 10], [80, 8], [64, 6, { t: 'd' }]]]]);
  const sets = [...blank(1, 'w'), ...blank(2), ...blank(1, 'd'), ...blank(1)];
  assert.deepEqual(aim(BENCH, range(8, 12), sets), [null, [80, 11], [80, 9], null, [80, 8]], 'a set you did not have last time: the same as the last one');
  setup([[3, ROW, [[60, 10], [60, 0, { p: 12 }]]]]);
  assert.deepEqual(aim(ROW, range(8, 12), 2), [[60, 11], [60, 10]]);
  setup([[3, ROW, [[60, 0, { p: 12 }]]]]); assert.deepEqual(aim(ROW, range(8, 12), 2), [[60, 8], [60, 8]]);
  assert.deepEqual(targetsFor(BENCH, null, blank(2)), [null, null]);
});
test('bodyweight and assisted exercises', () => {
  setup([[3, 'Pull Up', [[0, 10], [0, 8], [0, 6]]]]); assert.deepEqual(aim('Pull Up', range(6, 12)), [[null, 11], [null, 9], [null, 7]]);
  const n = 'Assisted Pull Up (Machine)';
  setup([[3, n, [[30, 9], [30, 8], [35, 10]]]]); assert.deepEqual(aim(n, range(8, 12)), [[30, 10], [30, 9], [35, 11]]);
  setup([[3, n, [[30, 9], [30, 8], [35, 12]]]]); assert.deepEqual(aim(n, range(8, 12)), [[30, 10], [30, 9], [32.5, 8]], 'less help is the step up');
});
test('near an injury: match each set, and go lighter if it hurt', () => {
  const inj = { injuries: [{ area: 'shoulder', moves: ['overhead'], start: addDays(today(), -6) }] };
  setup([[3, BENCH, [[80, 10], [80, 9], [70, 9]]]], inj);
  assert.equal(suggest(BENCH, range(8, 12)).kind, 'near'); assert.deepEqual(aim(BENCH, range(8, 12)), [[80, 10], [80, 9], [70, 9]]);
  setup([[3, BENCH, [[80, 10], [80, 9], [60, 9]], { pain: 5 }]], inj);
  const t = aim(BENCH, range(8, 12)); assert.ok(t[0][0] < 80); assert.deepEqual(t.map(x => x[1]), [10, 9, 9]); assert.equal(t[2][0], 60);
});
test('any workout: no set is asked for less than last time, or for more weight than the advice', () => {
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n, max = (w, r) => w * (1 + r / 30), seen = new Set();
  for (let i = 0; i < 3000; i++) {
    const units = i % 2 ? 'metric' : 'imperial', step = units === 'metric' ? 2.5 : 5, f = units === 'metric' ? 1 : LB, base = 20 + rnd(30);
    const sets = Array.from({ length: 1 + rnd(5) }, () => [(base + rnd(4)) * step, 5 + rnd(14)]);
    setup([[3, BENCH, sets]], { units });
    const r = [range(6, 10), range(8, 12), range(10, 15), null][rnd(4)], s = suggest(BENCH, r), t = targetsFor(BENCH, s, blank(sets.length + 1)); seen.add(s.kind);
    t.forEach((x, k) => {
      const why = `${units} ${JSON.stringify(sets)} ${JSON.stringify(r)} set ${k + 1}: ${JSON.stringify(x)} ${s.kind}`;
      assert.ok(x.w > 0 && x.r > 0 && Number.isInteger(x.r) && x.w <= s.w + 0.001, why);
      assert.ok(Math.abs(x.w / f / step - Math.round(x.w / f / step)) < 0.01, 'loadable: ' + why);
      const p = sets[k]; if (!p || s.kind === 'hold') return;
      assert.ok(x.w > p[0] * f + 0.001 || x.r >= p[1], why); // the same weight for fewer reps never happens
      if (Math.abs(x.w - p[0] * f) < 0.001) assert.ok(x.r - p[1] <= 1, why); else if (x.w < s.w - 0.001) assert.ok(max(x.w, x.r) > max(p[0] * f, p[1]) || x.r === s.goal, why);
    });
  }
  assert.ok(seen.has('add') && seen.has('reps'));
});
test('written short', () => {
  const t = l => l.map(([w, r]) => ({ w, r }));
  assert.equal(targetText(t([[35, 7], [35, 6], [35, 5]]), 'kg'), '35 kg × 7, 6, 5');
  assert.equal(targetText(t([[80, 8], [80, 8]]), 'kg'), '80 kg × 8');
  assert.equal(targetText([null, ...t([[102.5, 11], [102.5, 10], [100, 9]]), null], 'kg', fmtLoad), '102.5 × 11, 10 · 100 kg × 9');
  assert.equal(targetText(t([[null, 11], [null, 9]]), 'kg'), '11, 9 reps'); assert.equal(targetText([null], 'kg'), '');
});
test('programs plan every set the same way, and keep their easy weeks', () => {
  const key = Object.keys(PROGRAMS).find(k => !['lin', '531'].includes(PROGRAMS[k].kind)), p = { key, done: 0 }, e = programWorkout(p).ex[0];
  const top = e.hi - 1, last = Array.from({ length: e.sets.length }, (_, i) => [50, Math.max(1, top - i)]);
  setup([[3, e.n, last]]);
  const now = programWorkout(p).ex[0];
  assert.deepEqual(now.sets.map(s => [s.tw, s.tr]), last.map(([w, r]) => [w, r + 1]), key);
  const every = PROGRAMS[key].deload, easy = every && programWorkout({ key, done: (every - 1) * PROGRAMS[key].perWeek[0] });
  if (easy) { assert.ok(easy.pos.deload); for (const x of easy.ex) assert.equal(new Set(x.sets.map(s => `${s.tw}|${s.tr}`)).size, 1, x.n); }
});
