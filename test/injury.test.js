import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {};
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, hidden: false, querySelector: () => null };
const store = await import('../public/js/store.js');
const { suggest, LIBRARY, exInfo, streakWeeks, easeFor, easingLifts, weekStart } = await import('../public/js/lift.js');
const { AREAS, MOVES, movesOf, riskOf, swapsFor, lightLoad, easeStage, painAdvice } = await import('../public/js/injury.js');
const { today, addDays } = await import('../public/js/util.js');

const DAY = 864e5, ago = n => addDays(today(), -n);
/** sessions: [daysAgo, exercise, [[kg, reps], ...], { pain, light }] */
function setup(sessions, injuries = []) {
  const S = store.S();
  for (const k of ['lifts', 'routines', 'weights', 'exercises', 'injuries']) S[k] = {};
  S.profile = { units: 'metric', weightKg: 80 }; S.liftProgram = null;
  sessions.forEach(([d, n, sets, extra], i) => { S.lifts['l' + i] = { id: 'l' + i, date: ago(d), start: Date.now() - d * DAY + i, title: 'x', ex: [{ n, sets: sets.map(([w, r]) => ({ w, r })), ...extra }], u: 1 }; });
  injuries.forEach((x, i) => { S.injuries['i' + i] = { side: 'right', sev: 'moderate', moves: [], u: 1, ...x }; });
  store.put('weights', today(), { date: today(), kg: 80 });
}
const three = (w, r) => [[w, r], [w, r], [w, r]];
const OHP = 'Overhead Press (Barbell)', BENCH = 'Bench Press (Barbell)', SQUAT = 'Squat (Barbell)';
const shoulder = (start, more = {}) => ({ area: 'shoulder', moves: ['overhead'], start: ago(start), ...more });

test('every strength exercise is mapped to movements, and areas only use known movements', () => {
  const none = LIBRARY.filter(e => !movesOf(e).size).map(e => e.name).sort();
  assert.deepEqual(none, ['Assault Bike', 'Elliptical', 'Stationary Bike']);
  for (const a of Object.values(AREAS)) for (const m of a.moves) assert.ok(MOVES[m], m);
  assert.deepEqual([...movesOf(exInfo('Crunch'))], ['core']); // not "run"
});

test('lifts that hurt are flagged, nearby ones are watched, the rest are left alone', () => {
  const inj = [{ area: 'shoulder', moves: ['overhead'], sev: 'moderate' }];
  assert.equal(riskOf(exInfo(OHP), inj).level, 'avoid');
  assert.equal(riskOf(exInfo(BENCH), inj).level, 'watch');
  assert.equal(riskOf(exInfo(SQUAT), inj), null);
  assert.equal(riskOf(exInfo(BENCH), [{ ...inj[0], sev: 'severe' }]).level, 'avoid'); // severe: everything that loads it
});

test('a swap never uses a movement that hurts, for every lift, area and movement', () => {
  for (const [area, a] of Object.entries(AREAS)) for (const m of a.moves) {
    const inj = [{ area, moves: [m], sev: 'moderate' }];
    for (const e of LIBRARY) if (riskOf(e, inj)?.level === 'avoid') for (const s of swapsFor(e, inj, LIBRARY)) {
      assert.ok(!movesOf(exInfo(s.name)).has(m), `${area}/${m}: ${e.name} -> ${s.name}`); assert.notEqual(s.name, e.name);
    }
  }
  const back = [{ area: 'lowback', moves: ['hinge', 'spine'], sev: 'moderate' }];
  assert.equal(swapsFor(exInfo('Bent Over Row (Barbell)'), back, LIBRARY)[0].name, 'Seated Cable Row');
});

test('a lift that hurts starts light, then follows the pain', () => {
  const hist = [[10, OHP, three(60, 8)]];
  setup(hist, [shoulder(5)]);
  let s = suggest(OHP, null);
  assert.equal(s.kind, 'light'); assert.equal(s.w, 30); assert.equal(s.r, 12);
  setup([...hist, [2, OHP, three(30, 12), { pain: 1, light: true }]], [shoulder(5)]);
  s = suggest(OHP, null); assert.ok(s.w > 30 && s.w <= 32.5, `small step up ${s.w}`);
  setup([...hist, [2, OHP, three(30, 12), { pain: 5, light: true }]], [shoulder(5)]);
  s = suggest(OHP, null); assert.ok(s.w < 30, `pain means less ${s.w}`);
  setup([...hist, [2, OHP, three(30, 12), { pain: 3, light: true }]], [shoulder(5)]);
  assert.equal(suggest(OHP, null).w, 30);
  assert.ok(suggest(OHP, null, Infinity, null, { asIs: true }).w >= 30);
  assert.equal(lightLoad({ base: 60, last: { w: 60, pain: 0, full: true }, sev: 'mild', step: 2.5 }), 60); // never above the old weight
});

test('nearby lifts hold steady instead of going up or being called stuck', () => {
  setup([[3, BENCH, three(80, 12)]]);
  assert.equal(suggest(BENCH, { lo: 8, hi: 12 }).kind, 'add');
  setup([[3, BENCH, three(80, 12)]], [shoulder(5)]);
  let s = suggest(BENCH, { lo: 8, hi: 12 }); assert.equal(s.kind, 'near'); assert.equal(s.w, 80); assert.equal(s.r, 12);
  setup([20, 15, 10, 5].map(d => [d, BENCH, three(80, 8)]), [shoulder(12)]);
  s = suggest(BENCH, { lo: 8, hi: 12 }); assert.equal(s.kind, 'near'); assert.doesNotMatch(s.msg, /No progress/);
  assert.equal(suggest(SQUAT, null).kind, 'new'); // untouched by the shoulder
});

test('after healing, weights climb back over a few weeks and pain slows it down', () => {
  const hist = [[50, OHP, three(60, 8)]], healed = shoulder(45, { end: ago(20) }); // 25 days off: 60, 75, 90%
  setup(hist, [healed]);
  let s = suggest(OHP, null); assert.equal(s.kind, 'ease'); assert.ok(Math.abs(s.w - 36) <= 1.5, `${s.w}`);
  assert.equal(easingLifts().length, 1);
  setup([...hist, [18, OHP, three(36, 10), { pain: 1 }]], [healed]);
  s = suggest(OHP, null); assert.ok(Math.abs(s.w - 45) <= 1.5, `second step ${s.w}`);
  setup([...hist, [18, OHP, three(36, 10), { pain: 1 }], [10, OHP, three(45, 10), { pain: 5 }]], [healed]);
  s = suggest(OHP, null); assert.ok(s.w < 45, `pain goes back a step ${s.w}`);
  setup([...hist, [18, OHP, three(36, 10)], [11, OHP, three(45, 10)], [3, OHP, three(54, 8)]], [healed]);
  assert.equal(easeFor(OHP).stage, 2);
  setup([...hist, [19, OHP, three(36, 10)], [12, OHP, three(45, 10)], [4, OHP, three(57.5, 8)]], [healed]);
  assert.equal(easeFor(OHP), null); s = suggest(OHP, { lo: 6, hi: 10 }); assert.equal(s.kind, 'reps'); // back to normal advice, not "stuck"
  setup(hist, [healed, { ...shoulder(1), sev: 'mild' }]); s = suggest(OHP, null);
  assert.equal(s.kind, 'light'); assert.ok(s.w <= 37.5, `hurt again ${s.w}`); assert.equal(easingLifts().length, 0);
  setup(hist, [{ ...healed, noEase: true }]); assert.notEqual(suggest(OHP, null).kind, 'ease');
});

test('steps go up at most once a week', () => {
  assert.equal(easeStage([], 30), 0);
  assert.equal(easeStage([{ day: 0 }, { day: 2 }, { day: 4 }], 5), 0);
  assert.equal(easeStage([{ day: 0 }, { day: 2 }, { day: 7 }], 8), 1);
  assert.equal(easeStage([{ day: 0 }, { day: 7 }, { day: 14, pain: 6 }], 15), 1);
});

test('pain advice: low carries on, rising or medium eases, high stops', () => {
  assert.equal(painAdvice(2).tone, 'ok'); assert.equal(painAdvice(4).tone, 'ease'); assert.equal(painAdvice(7).tone, 'stop');
  assert.equal(painAdvice(3, 1).tone, 'ease'); assert.equal(painAdvice(2, 0).tone, 'ok');
});

test('the gym streak pauses while injured and keeps its count', () => {
  const mon = weekStart(today()), inWeek = k => Math.round((Date.parse(today()) - Date.parse(addDays(mon, -7 * k))) / DAY); // days ago of the Monday k weeks back
  const weeks = ks => ks.map(k => [inWeek(k), SQUAT, three(100, 8)]);
  setup(weeks([6, 5, 4, 1])); assert.equal(streakWeeks(), 1);
  const off = { area: 'knee', moves: ['squat'], start: addDays(mon, -7 * 3), end: addDays(mon, -7 * 2 + 2) };
  setup(weeks([6, 5, 4, 1]), [off]); assert.equal(streakWeeks(), 4); // the two weeks off are skipped, not counted
  setup(weeks([6, 5, 4]), [{ area: 'knee', moves: ['squat'], start: addDays(mon, -7 * 3) }]); assert.equal(streakWeeks(), 3); // still injured
  setup(weeks([6, 5, 4]), [off]); assert.equal(streakWeeks(), 0); // healed two weeks ago and never came back
});
