import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {}; globalThis.Event ??= class {};
const store = await import('../public/js/store.js');
const { targetsOn, baseTargetsOn, stepCals, cardioCals, activityCals, kcalDay, kcalPerStep, energyBalance, calorieFloor, expenditureSeries } = await import('../public/js/calc.js');
const { today, addDays } = await import('../public/js/util.js');
const { applyHealth } = await import('../lib/health.js');

const D = n => addDays(today(), -n); // n days ago
const h = (n, extra = {}) => ({ n, src: 'health', done: true, ...extra });
/** steps: { daysAgo: record }. Someone of 80 kg and 180 cm whose burn is 2,800 and target 2,400. */
function setup(steps, { plan = {}, settings = {}, target = 2400 } = {}) {
  const S = store.S();
  for (const k of ['steps', 'entries', 'weights', 'checkins', 'lifts', 'workouts', 'waterEvents', 'dayflags']) S[k] = {};
  S.profile = { units: 'metric', weightKg: 80, heightCm: 180, sex: 'male', birthDate: '1998-01-01' };
  S.plan = { goal: 'lose', ratePct: 0.5, program: 'coached', diet: 'balanced', startDate: D(60), initialTdee: 2800, ...plan };
  S.settings = { ...S.settings, stepCals: undefined, cardioCals: undefined, ...settings };
  for (const [n, r] of Object.entries(steps)) S.steps[D(+n)] = { date: D(+n), u: 1, ...r };
  store.put('checkins', 'c', { id: 'c', date: D(3), tdee: 2800, targets: { cal: target, p: 160, c: 250, f: 80 } });
}
const usual = (n = 8000, from = 2, to = 20) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, h(n)]));
const per = kcalPerStep({ heightCm: 180 }, 80);

test('1,000 steps are about 30 kcal for 80 kg and 180 cm, and scale with size', () => {
  assert.ok(Math.abs(per * 1000 - 29.8) < 0.1);
  assert.ok(kcalPerStep({ heightCm: 160 }, 55) < per);
});
test('no Apple Health, switched off, or manual targets: nothing changes', () => {
  setup({}); assert.equal(stepCals(), null); assert.equal(targetsOn().cal, 2400);
  setup({ ...usual(), 0: { n: 15000 } }); assert.equal(targetsOn().cal, 2400, 'steps typed in by hand do not count');
  setup({ ...usual(), 0: { n: 15000, live: 15000, src: 'health' } }, { settings: { stepCals: false } }); assert.equal(targetsOn().cal, 2400);
  setup({ ...usual(), 0: { n: 15000, live: 15000, src: 'health' } }, { plan: { program: 'manual', manual: { all: { cal: 2000, p: 150, c: 200, f: 60 } } } }); assert.equal(targetsOn().cal, 2000);
});
test('the first days only learn what is usual', () => {
  setup({ 1: h(12000), 2: h(4000), 3: h(9000), 0: { n: 20000, live: 20000, src: 'health' } });
  assert.deepEqual([stepCals().learning, stepCals().have, stepCals().need, stepCals().kcal], [true, 3, 5, 0]);
  assert.equal(targetsOn().cal, 2400);
});
test('extra steps raise the same day; carbs move, protein and the goal stay', () => {
  setup({ ...usual(), 1: h(8000, { live: 8000 }), 0: { n: 14000, live: 14000, src: 'health' } });
  const t = targetsOn(), b = baseTargetsOn();
  assert.equal(stepCals().today, 180); assert.equal(t.cal, 2580); assert.equal(b.cal, 2400);
  assert.equal(t.p, 160); assert.equal(t.f, 80); assert.equal(t.c, 295);
});
test('a day that has only just started never lowers calories', () => {
  setup({ ...usual(), 1: h(8000), 0: { n: 600, live: 600, src: 'health' } });
  assert.equal(targetsOn().cal, 2400); assert.equal(stepCals().kcal, 0);
});
test('a slow day comes off the next day, and only once it is over', () => {
  setup({ ...usual(), 1: h(3000, { live: 2500 }) });
  assert.equal(stepCals().carry, -150); assert.equal(targetsOn().cal, 2250); assert.equal(targetsOn(D(1)).cal, 2400);
  setup({ ...usual(), 1: { n: 700, live: 700, src: 'health' } }); // yesterday 8 AM's count; this morning's run hasn't happened
  assert.equal(targetsOn().cal, 2400);
  setup({ ...usual(), 1: h(120) }); // phone left at home
  assert.equal(targetsOn().cal, 2400);
});
test('steps that arrive after the day count the next day, never twice', () => {
  setup({ ...usual(), 1: h(14000, { live: 700 }) }); // one morning run a day
  assert.equal(targetsOn(D(1)).cal, 2400); assert.equal(targetsOn().cal, 2580);
  setup({ ...usual(), 1: h(14000, { live: 12000 }) }); // an evening run had most of them
  assert.equal(targetsOn(D(1)).cal, 2520); assert.equal(targetsOn().cal, 2460);
  setup({ ...usual(), 1: h(14000, { live: 14000 }) });
  assert.equal(targetsOn(D(1)).cal, 2580); assert.equal(targetsOn().cal, 2400);
});
test('never under the calorie minimum, and wild counts are capped', () => {
  setup({ ...usual(20000), 1: h(1000) }, { target: 1600 });
  assert.equal(targetsOn().cal, calorieFloor({ sex: 'male' })); assert.equal(activityCals().held, true);
  setup({ ...usual(), 0: { n: 140000, live: 140000, src: 'health' } });
  assert.equal(stepCals().kcal, 700);
});
test('low-carb plans move fat instead of carbs', () => {
  setup({ ...usual(), 0: { n: 14000, live: 14000, src: 'health' } }, { plan: { diet: 'keto' } });
  assert.equal(targetsOn().c, 250); assert.equal(targetsOn().f, 100);
});
test('over weeks the ups and downs cancel out, whatever the sync schedule', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const kind of ['morning', 'often', 'mixed']) {
    const steps = {}; let sum = 0;
    for (let i = 40; i >= 1; i--) {
      const n = Math.round(3000 + rnd() * 11000);
      steps[i] = h(n, { live: kind === 'morning' || (kind === 'mixed' && i % 2) ? 600 : n - 200 });
      if (i <= 25) sum += per * (n - 0);
    }
    setup(steps);
    let got = 0; for (let i = 24; i >= 0; i--) got += targetsOn(D(i)).cal - baseTargetsOn(D(i)).cal;
    const first = stepCals().usual; // rounded, so allow for it
    const want = sum - per * first * 25;
    assert.ok(Math.abs(got - want) / 25 < 15, `${kind}: ${Math.round(got / 25)} a day, expected ${Math.round(want / 25)}`);
  }
});
test('walking more for good: the bonus fades exactly as the learned burn takes it over', () => {
  // 8,000 steps for a month, then 14,000 for a month; food and weight show the true burn (weight steady)
  const steps = {}; for (let i = 60; i >= 1; i--) steps[i] = h(i > 30 ? 8000 : 14000);
  setup(steps);
  const S = store.S(); S.checkins = {};
  const extra = per * 6000;
  for (let i = 60; i >= 0; i--) {
    S.weights[D(i)] = { id: 'w' + i, date: D(i), kg: 80, u: 1 };
    if (i) S.entries['e' + i] = { id: 'e' + i, date: D(i), n: { cal: i > 30 ? 2800 : 2800 + extra }, u: 1 };
  }
  store.put('checkins', 'c', { id: 'c', date: today(), tdee: 1, targets: { cal: 2400, p: 160, c: 250, f: 80 } });
  const ex = expenditureSeries()[today()], k = stepCals();
  const bonus = k.per1000 * (14000 - k.usual) / 1000;
  assert.ok(k.usual > 12500 && k.usual < 14000, `usual ${k.usual}`);
  assert.ok(Math.abs(ex + bonus - (2800 + extra)) < 15, `burn ${ex} + ${bonus} should be ${2800 + extra}`);
});
test('without food or weight logs the higher steps keep counting', () => {
  const steps = {}; for (let i = 60; i >= 1; i--) steps[i] = h(i > 30 ? 8000 : 14000);
  setup(steps);
  assert.equal(stepCals().usual, 8000); assert.equal(stepCals().carry, 180);
});
test('goal pace: more walking raises the burn, but logged walks are not counted twice', () => {
  const steps = {}; for (let i = 42; i >= 1; i--) steps[i] = h(i > 14 ? 8000 : 12000);
  setup(steps); assert.equal(energyBalance().steps, Math.round(per * 4000));
  const S = store.S(), km = 4000 * 0.414 * 180 / 1e5;
  for (let i = 14; i >= 1; i--) S.workouts['w' + i] = { id: 'w' + i, date: D(i), kind: 'cardio', modality: 'Walk', minutes: 35, distanceKm: km, kcal: 150, u: 1 };
  store.put('workouts', 'w1', S.workouts.w1);
  assert.equal(energyBalance().steps, 0);
});

// ---------- cardio ----------
/** Add sessions: [daysAgo, extra]. 80 kg burns 1.4 kcal a minute resting, so 30 min and 342 kcal is 300 net. */
function cardio(...list) {
  const S = store.S(); let i = 0;
  for (const [n, x] of list) { const id = 'c' + i++; S.workouts[id] = { id, date: D(n), kday: kcalDay(D(n)), kind: 'cardio', modality: 'Bike', name: 'Ride', minutes: 30, kcal: 342, u: 1, ...x }; }
  store.put('workouts', 'zz', { del: true, u: 1 });
}
const weekly = (from, to, x) => Array.from({ length: from - to + 1 }, (_, i) => [from - i, x]).filter(([n]) => n % 7 === 1 || n % 7 === 4);

test('a cardio session raises that day by what it burned above resting; carbs move', () => {
  setup({}); cardio([0]);
  assert.equal(cardioCals().added, 300); assert.equal(cardioCals().usual, 0);
  const t = targetsOn(); assert.equal(t.cal, 2700); assert.equal(t.p, 160); assert.equal(t.f, 80); assert.equal(t.c, 325);
  assert.equal(targetsOn(D(1)).cal, 2400); // the day before is untouched
});
test('Apple Health calories already leave resting out', () => {
  setup({}); cardio([0, { src: 'health', kcal: 300 }]); assert.equal(targetsOn().cal, 2700);
});
test('cardio off, manual targets, lifting, and sessions from before this existed change nothing', () => {
  setup({}, { settings: { cardioCals: false } }); cardio([0]); assert.equal(targetsOn().cal, 2400);
  setup({}, { plan: { program: 'manual', manual: { all: { cal: 2000, p: 150, c: 200, f: 60 } } } }); cardio([0]); assert.equal(targetsOn().cal, 2000);
  setup({}); cardio([0, { kind: 'strength', src: 'health' }]); assert.equal(targetsOn().cal, 2400);
  setup({}); cardio(...weekly(60, 1, { kday: undefined })); assert.equal(cardioCals(), null); assert.equal(targetsOn().cal, 2400);
});
test("yesterday's session logged today counts today; older ones don't change today", () => {
  assert.equal(kcalDay(today()), today()); assert.equal(kcalDay(D(1)), today()); assert.equal(kcalDay(D(2)), undefined);
  setup({}); cardio([1]); assert.equal(targetsOn().cal, 2700); assert.equal(targetsOn(D(1)).cal, 2400);
});
test('usual cardio is taken out of every day and given back in full on training days', () => {
  setup({}); cardio(...weekly(60, 2), [0]);
  // twice a week, 300 each: 86 a day is already in the burn
  assert.equal(cardioCals().usual, 90); assert.equal(targetsOn().cal, 2400 - 90 + 300);
  setup({}); cardio(...weekly(60, 1, { kday: D(1) })); assert.equal(targetsOn().cal, 2310);
  setup({}); store.S().profile.activity = 'sedentary'; cardio(...weekly(60, 2), [0]); // said they don't train: the starting burn has none in it
  assert.equal(targetsOn().cal, 2700);
});
test('over weeks usual cardio neither adds nor removes calories', () => {
  setup({}); const l = weekly(60, 0).map(([n]) => [n, { kday: D(n) }]); cardio(...l);
  let diff = 0; for (let n = 41; n >= 0; n--) diff += targetsOn(D(n)).cal - baseTargetsOn(D(n)).cal;
  assert.ok(Math.abs(diff / 42) < 6, `${diff / 42} a day`);
});
test('starting cardio for good: the bonus fades exactly as the learned burn takes it over', () => {
  setup({}); const S = store.S(); S.checkins = {};
  cardio(...Array.from({ length: 30 }, (_, i) => [i + 1, { kday: D(i + 1) }]));
  for (let i = 60; i >= 0; i--) { S.weights[D(i)] = { id: 'w' + i, date: D(i), kg: 80, u: 1 }; if (i) S.entries['e' + i] = { id: 'e' + i, date: D(i), n: { cal: i > 30 ? 2800 : 3100 }, u: 1 }; }
  store.put('checkins', 'c', { id: 'c', date: today(), tdee: 1, targets: { cal: 2400, p: 160, c: 250, f: 80 } });
  const ex = expenditureSeries()[today()], u = cardioCals().usual;
  assert.ok(u > 200 && u < 300, `usual ${u}`); assert.ok(Math.abs(ex + 300 - u - 3100) < 15, `burn ${ex}, usual ${u}`);
});
test("a run's steps count as cardio, not as steps too", () => {
  const km = 5, steps = km / (0.414 * 180 / 1e5) / 1.5; // about 4,500
  const run = { modality: 'Run', distanceKm: km, minutes: 30, kcal: 442, gps: { start: 1e12, end: 1e12 + 18e5 } };
  setup({ ...usual(), 0: { n: 8000 + Math.round(steps), live: 8000 + Math.round(steps), at: 2e12, src: 'health' } }); cardio([0, run]);
  assert.equal(stepCals().today, 0); assert.ok(Math.abs(stepCals().foot - steps) < 1); assert.equal(targetsOn().cal, 2800);
  // the same with cardio switched off: the steps carry it
  setup({ ...usual(), 0: { n: 12500, live: 12500, at: 2e12, src: 'health' } }, { settings: { cardioCals: false } }); cardio([0, run]);
  assert.equal(targetsOn().cal, 2530);
  // steps that arrived before the run started have none of it in them
  setup({ ...usual(), 0: { n: 12000, live: 12000, at: 9e11, src: 'health' } }); cardio([0, run]);
  assert.equal(stepCals().today, 120);
});
test('usual steps leave runs out, and regular runs are not taken out twice', () => {
  const st = {}; for (let n = 60; n >= 1; n--) st[n] = h(n % 7 === 1 || n % 7 === 4 ? 12500 : 8000);
  const run = n => ({ modality: 'Run', distanceKm: 5.03, minutes: 30, kcal: 342, kday: D(n), src: 'health', health: { start: 1, end: 2 } });
  setup(st); cardio(...weekly(60, 1).map(([n]) => [n, { ...run(n), kcal: 300 }]));
  assert.ok(Math.abs(stepCals().usual - 8000) <= 100); assert.equal(stepCals().kcal, 0); assert.equal(targetsOn().cal, 2310);
});
test('a treadmill session without the phone never looks like a slow day, a slow day still does', () => {
  setup({ ...usual(), 1: h(8200) }); cardio([1, { modality: 'Treadmill run', minutes: 40 }]); assert.equal(stepCals().kcal, 0);
  setup({ ...usual(), 1: h(13000) }); cardio([1, { modality: 'Treadmill run', minutes: 40 }]); assert.equal(stepCals().kcal, 0); // phone was there
  setup({ ...usual(), 1: h(3000) }); cardio([1, { modality: 'Treadmill run', minutes: 40 }]); assert.equal(stepCals().kcal, -150);
});
test('one session from both the watch and ProFactor counts once', () => {
  const t = 1.7e12, app = { modality: 'Run', kcal: 442, gps: { start: t, end: t + 18e5 } }, watch = { modality: 'Run', kcal: 380, src: 'health', health: { start: t - 6e4, end: t + 19e5 } };
  setup({}); cardio([0, app], [0, watch]); assert.equal(cardioCals().sessions.length, 1); assert.equal(cardioCals().added, 380);
  setup({}); cardio([0, { modality: 'Run', kcal: 342 }], [0, { ...watch, minutes: 32, kcal: 310 }]); assert.equal(cardioCals().added, 310); // typed in by hand
  setup({}); cardio([0, app], [0, { ...watch, health: { start: t + 4e7, end: t + 42e6 } }]); assert.equal(cardioCals().sessions.length, 2); // morning and evening
  setup({}); cardio([0], [0, { ...watch, modality: 'Walk' }]); assert.equal(cardioCals().sessions.length, 2); // a ride and a walk
});
test('odd entries stay sensible', () => {
  setup({}); cardio([0, { kcal: 5000 }]); assert.equal(cardioCals().added, 720); // 5,000 kcal in 30 minutes isn't real
  setup({}); cardio([0, { kcal: null, src: 'health' }]); assert.equal(cardioCals().added, 210);
  setup({}); cardio([0, { kcal: null, minutes: null }]); assert.equal(cardioCals().added, 0);
  setup({}, { target: 1550 }); cardio(...weekly(60, 1, { kcal: 742, kday: D(1) })); assert.equal(targetsOn().cal, 1500); assert.equal(activityCals().held, true);
});
test('no days ahead are planned without cardio', () => { setup({}); cardio(...weekly(60, 0)); assert.equal(targetsOn(addDays(today(), 1)).cal, 2400); });

// ---------- what the import records ----------
const at = s => Date.parse(s);
const body = l => ({ steps: l.map(([d, v]) => ({ date: d + 'T00:00:00-05:00', value: v })) });
test('the import remembers what arrived during the day and when the day was over', () => {
  const d = { v: 1, profile: { units: 'metric' }, settings: {} };
  applyHealth(d, body([['2026-12-20', 5200]]), { now: at('2026-12-20T17:00:00Z') }); // noon in New York
  applyHealth(d, body([['2026-12-20', 11800]]), { now: at('2026-12-21T02:00:00Z') }); // 9 PM there, already the 21st in UTC
  assert.deepEqual([d.steps['2026-12-20'].n, d.steps['2026-12-20'].live, d.steps['2026-12-20'].done], [11800, 11800, undefined]);
  const r = applyHealth(d, body([['2026-12-20', 12300], ['2026-12-21', 400]]), { now: at('2026-12-21T13:00:00Z') }); // 8 AM
  assert.equal(r.changed, 2);
  assert.deepEqual([d.steps['2026-12-20'].n, d.steps['2026-12-20'].live, d.steps['2026-12-20'].done], [12300, 11800, true]);
  assert.equal(d.steps['2026-12-21'].live, 400);
  assert.equal(applyHealth(d, body([['2026-12-20', 12300], ['2026-12-21', 400]]), { now: at('2026-12-21T13:05:00Z') }).changed, 0);
});
test('the day is marked as over even when the count did not change overnight', () => {
  const d = { v: 1, settings: { tz: 300 } };
  applyHealth(d, { steps: [{ date: '2026-12-20', value: 9000 }] }, { now: at('2026-12-21T02:00:00Z') });
  assert.equal(d.steps['2026-12-20'].done, undefined);
  applyHealth(d, { steps: [{ date: '2026-12-20', value: 9000 }] }, { now: at('2026-12-21T13:00:00Z') });
  assert.equal(d.steps['2026-12-20'].done, true); assert.equal(d.steps['2026-12-20'].live, 9000);
});
test('imported workouts remember which day their calories count for', () => {
  const wo = (d, k = 300) => ({ type: 'Running', start: d + 'T17:00:00-05:00', end: d + 'T17:30:00-05:00', kcal: k });
  const d = { v: 1, profile: {}, settings: {} };
  applyHealth(d, { workouts: [wo('2026-12-18'), wo('2026-12-19'), wo('2026-12-20')] }, { now: at('2026-12-21T02:00:00Z') }); // 9 PM on the 20th
  const day = x => Object.values(d.workouts).find(w => w.date === x).kday;
  assert.deepEqual([day('2026-12-18'), day('2026-12-19'), day('2026-12-20')], [undefined, '2026-12-20', '2026-12-20']);
  applyHealth(d, { workouts: [wo('2026-12-20', 320)] }, { now: at('2026-12-21T13:00:00Z') }); // corrected the next morning: the day stays
  assert.equal(day('2026-12-20'), '2026-12-20'); assert.equal(Object.values(d.workouts).find(w => w.date === '2026-12-20').kcal, 320);
});
