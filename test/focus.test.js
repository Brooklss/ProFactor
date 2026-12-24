import { test } from 'node:test';
import assert from 'node:assert/strict';

// a tiny browser stand-in so the app's own modules run here
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {}; globalThis.Event ??= class {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, hidden: false, querySelector: () => null, getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, append() {}, classList: { add() {} } }), head: { append() {} }, body: { append() {} } };
const store = await import('../public/js/store.js');
const { suggest, finisher, index, history, setsByMuscle, setText, setPRs, blockOn, blockToClose, muscleStats, strengthSince, cutCheck, LIBRARY, exInfo, liftReps, fixOldPartials } = await import('../public/js/lift.js');
const S = () => store.S();
const { setValue, hardSets, setLoad, repsOf, dropWeight, freshSets, matchPrev, suits, nextFinisher, pushedCount } = await import('../public/js/intensity.js');
const { PHASES, phaseOf, phasePlan, proteinFor, goalAdvice, goalLabel, strengthVerdict } = await import('../public/js/goals.js');
const { goalDelta, goalPerWeek, KCAL_PER_KG } = await import('../public/js/calc.js');
const { ramp, holdSets, holdShare, blockWeek, blockSets, setsToday, lagging, LENGTHS } = await import('../public/js/blocks.js');
const { today, addDays } = await import('../public/js/util.js');
const { applyFocus } = await import('../public/js/views/focus.js');

const DAY = 864e5;
const st = (w, r, x = {}) => ({ w, r, ...x });
/** sessions: [daysAgo, { exercise: [set, ...] }] in kg */
function setup(sessions, { plan = null, blocks = [], routines = [], settings = {} } = {}) {
  const S = store.S();
  for (const k of ['lifts', 'routines', 'weights', 'exercises', 'blocks', 'injuries']) S[k] = {};
  S.profile = { units: 'metric', weightKg: 80, birthDate: '2000-01-01' }; S.liftProgram = null; S.plan = plan; S.settings = { ...S.settings, gym: {}, ...settings };
  sessions.forEach(([ago, ex], i) => { S.lifts['l' + i] = { id: 'l' + i, date: addDays(today(), -ago), start: Date.now() - ago * DAY + i, title: 'x', ex: Object.entries(ex).map(([n, sets]) => ({ n, sets })), u: 1 }; });
  blocks.forEach((b, i) => { S.blocks['b' + i] = { id: 'b' + i, u: 1, ...b }; });
  routines.forEach((r, i) => { S.routines['r' + i] = { id: 'r' + i, name: 'R' + i, u: 1, ...r }; });
  store.put('weights', today(), { date: today(), kg: 80 });
}
const three = (w, r) => [st(w, r), st(w, r), st(w, r)];

// ---------- counting ----------
test('hard sets: a drop is half a set, and partials do not change what a set counts for', () => {
  assert.equal(setValue(st(50, 10)), 1); assert.equal(setValue(st(20, 10, { t: 'w' })), 0); assert.equal(setValue(st(50, 10, { t: 'f' })), 1);
  assert.equal(setValue(st(40, 8, { t: 'd' })), 0.5); assert.equal(setValue(st(40, 0, { p: 12 })), 1);
  assert.equal(setValue(st(50, 10, { p: 3 })), 1); assert.equal(setValue(st(50, 10, { p: 20 })), 1);
  assert.equal(hardSets([st(20, 10, { t: 'w' }), st(50, 10), st(50, 9, { p: 4 }), st(40, 6, { t: 'd' })]), 2.5);
});
test('a partial is half a rep', () => {
  assert.equal(repsOf(st(50, 10, { p: 4 })), 12); assert.equal(repsOf(st(50, 5, { p: 3 })), 6.5); assert.equal(repsOf(st(50, 0, { p: 6 })), 3); assert.equal(repsOf(st(50, null)), 0);
  assert.equal(setLoad(st(50, 10)), 500); assert.equal(setLoad(st(50, 10, { p: 4 })), 600); assert.equal(setLoad(st(50, 0, { p: 10 })), 250); assert.equal(setLoad(st(null, 10)), 0);
});
test('drop weights are lighter, about a fifth, and loadable', () => {
  assert.equal(dropWeight(100, 2.5), 80); assert.equal(dropWeight(50, 2.5), 40); assert.equal(dropWeight(12, 2), 10); assert.equal(dropWeight(4, 2), 2); assert.equal(dropWeight(2, 2), null); assert.equal(dropWeight(null, 2), null);
  for (let w = 3; w <= 200; w += 0.5) for (const s of [1, 2, 2.5, 5]) { const d = dropWeight(w, s); if (d != null) assert.ok(d < w && d > 0, `${w} ${s} → ${d}`); }
});
test('last time’s sets line up by kind, even when drops were in the middle', () => {
  const prev = [st(20, 10, { t: 'w' }), st(50, 10), st(40, 6, { t: 'd' }), st(50, 9), st(50, 8), st(40, 5, { t: 'd' }), st(30, 5, { t: 'd' })];
  const now = [st(null, null), st(null, null), st(null, null), { t: 'd' }, { t: 'd' }];
  assert.deepEqual(matchPrev(now, prev).map(s => s && s.r), [10, 9, 8, 5, 5]);
  assert.deepEqual(matchPrev([{}, { t: 'd' }], prev).map(s => s && s.r), [10, 6]);
  assert.deepEqual(matchPrev([{}], undefined), [null]);
});
test('sets after going past failure are not counted as fresh', () => {
  const s = [st(50, 12), st(40, 8, { t: 'd' }), st(50, 7), st(50, 6)];
  assert.deepEqual(freshSets(s).map(x => x.r), [12]); assert.equal(pushedCount(s), 1);
  assert.equal(freshSets([st(50, 12), st(50, 11), st(50, 10, { p: 4 })]).length, 3);
});

// ---------- the log ----------
test('drops and partials flow into weekly sets, records and set text', () => {
  const n = 'Bicep Curl (Dumbbell)';
  setup([[9, { [n]: three(12, 10) }], [1, { [n]: [st(12, 10), st(12, 10, { p: 4 }), st(10, 6, { t: 'd' }), st(20, 0, { p: 15 })] }]]);
  assert.equal(setsByMuscle(addDays(today(), -6)).Biceps, 3.5);
  assert.equal(liftReps(S().lifts.l1), 10 + 12 + 6 + 8, 'half a rep each, rounded'); assert.equal(history(n)[1].reps, 35.5);
  assert.equal(history(n).rec.top, 12, 'a set of partials is not a weight record');
  assert.equal(history(n)[1].lp.length, 1); assert.equal(setPRs('l1', 0, 3).length, 0);
  assert.equal(setText(st(12, 10, { p: 4 }), 'wr', 'metric'), '12 kg × 10 + 4 partials'); assert.equal(setText(st(12, 10, { p: 4 }), 'wr', 'metric', true), '12 kg × 10+4');
  assert.equal(setText(st(20, 0, { p: 15 }), 'wr', 'metric'), '20 kg × 15 partials'); assert.equal(setText(st(null, 8, { p: 1 }), 'bw', 'metric'), '8 reps + 1 partial');
});
test('a session of only partials does not break anything, and full reps come next', () => {
  const n = 'Seated Calf Raise';
  setup([[3, { [n]: [st(40, 0, { p: 15 }), st(40, 0, { p: 14 })] }]]);
  assert.equal(index().byEx.size, 1); assert.equal(history(n).rec.best, 0);
  const s = suggest(n, { lo: 10, hi: 20 });
  assert.equal(s.w, 40); assert.equal(s.r, 10); assert.match(s.msg, /full reps first/);
  assert.equal(finisher(n, s), null);
  setup([[9, { [n]: three(50, 12) }], [3, { [n]: [st(40, 0, { p: 15 })] }]]);
  assert.equal(suggest(n, { lo: 10, hi: 15 }).w, 50, 'the advice comes from sets with full reps');
});
test('sets saved as "lengthened partials" become partials, wherever they come from', async () => {
  const n = 'Seated Calf Raise', want = [st(40, 12), { ...st(40, 0), t: 'n', p: 15 }];
  setup([[3, { [n]: [st(40, 12), st(40, 15, { t: 'l' })] }], [9, { [n]: three(40, 12) }]]);
  S().liveLift = { active: true, ex: [{ n, sets: [st(40, 15, { t: 'l' })] }] };
  assert.equal(history(n).rec.maxReps, 12, 'already right before they are rewritten'); assert.equal(history(n).reduce((a, h) => a + h.lp.length, 0), 1);
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(JSON.parse(JSON.stringify(S().lifts.l0.ex[0].sets)), JSON.parse(JSON.stringify(want)));
  assert.deepEqual([S().liveLift.ex[0].sets[0].t, S().liveLift.ex[0].sets[0].p], ['n', 15]);
  const u = S().lifts.l1.u; fixOldPartials(); assert.equal(S().lifts.l1.u, u, 'other workouts are left alone');
});

// ---------- next session ----------
test('a drop on set 1 does not hold back a weight increase', () => {
  const n = 'Chest Fly (Machine)', plain = [st(50, 12), st(50, 8), st(50, 7)], dropped = [st(50, 12), st(40, 8, { t: 'd' }), st(50, 8), st(50, 7)];
  setup([[3, { [n]: plain }]]); assert.equal(suggest(n, { lo: 8, hi: 12 }).kind, 'reps');
  setup([[3, { [n]: dropped }]]); assert.equal(suggest(n, { lo: 8, hi: 12 }).kind, 'add');
});
test('next time you get a drop or partials to beat', () => {
  const n = 'Chest Fly (Machine)';
  setup([[3, { [n]: [st(50, 10), st(50, 10), st(40, 7, { t: 'd' })] }]]);
  let f = finisher(n, suggest(n, { lo: 8, hi: 12 }));
  assert.equal(f.kind, 'drop'); assert.equal(f.w, 40); assert.equal(f.r, 8);
  setup([[3, { [n]: [st(50, 12), st(50, 12), st(40, 7, { t: 'd' })] }]]);
  const sg = suggest(n, { lo: 8, hi: 12 }); f = finisher(n, sg);
  assert.equal(sg.kind, 'add'); assert.ok(f.w >= 40 && f.w < sg.w); assert.ok(f.r <= 8);
  setup([[3, { [n]: [st(50, 10), st(50, 10, { p: 4 })] }]]);
  f = finisher(n, suggest(n, { lo: 8, hi: 12 })); assert.equal(f.kind, 'partials'); assert.equal(f.p, 4, 'the same again: a full rep is worth more');
  setup([[3, { [n]: [st(50, 10), st(50, 10, { p: 9 })] }]]);
  assert.equal(finisher(n, suggest(n, { lo: 8, hi: 12 })).p, 8, 'more than 8 is plenty');
  setup([[3, { [n]: [st(50, 10), st(50, 10, { p: 4 })] }]], { settings: { gym: { push: false } } });
  assert.equal(finisher(n, suggest(n, { lo: 8, hi: 12 })), null, 'can be turned off');
});
test('nobody gets told to start drops for no reason, on a cut, or on big barbell lifts', () => {
  setup([[3, { 'Bicep Curl (Dumbbell)': three(12, 10), 'Squat (Barbell)': three(100, 8) }]]);
  for (const n of ['Bicep Curl (Dumbbell)', 'Squat (Barbell)']) assert.equal(finisher(n, suggest(n, { lo: 8, hi: 12 })), null);
  for (const e of LIBRARY) {
    const f = suits(e);
    if (/^(squat|deadlift|bench press|overhead press|romanian deadlift|good morning|clean|snatch)/i.test(e.name) && e.equip === 'Barbell') assert.deepEqual(f, { drop: false, partials: false }, e.name);
    if (/press/i.test(e.name) && e.muscle !== 'Calves') assert.equal(f.partials, false, `${e.name}: partials in the stretch would pin you`);
  }
  assert.equal(suits(exInfo('Lat Pulldown (Cable)')).partials, true); assert.equal(suits(exInfo('Standing Calf Raise (Machine)')).partials, true); assert.equal(suits(exInfo('Lateral Raise (Dumbbell)')).drop, true);
});
test('too much past failure with a falling top set gets a warning', () => {
  const s = [st(50, 8, { p: 4 }), st(50, 7, { p: 3 }), st(40, 6, { t: 'd' })];
  const a = { fit: { drop: true, partials: true }, top: 50, step: 2.5 };
  assert.equal(nextFinisher({ ...a, last: { sets: s, best: 60 }, prev: { best: 66 } }).kind, 'less');
  assert.notEqual(nextFinisher({ ...a, last: { sets: s, best: 66 }, prev: { best: 66 } }).kind, 'less');
});
const stuck = { 'Bicep Curl (Dumbbell)': three(12, 10) };
test('stuck while losing weight: hold the weight, never add sets', () => {
  const s = [[22, stuck], [15, stuck], [8, stuck], [1, stuck]];
  setup(s); assert.equal(suggest('Bicep Curl (Dumbbell)', { lo: 8, hi: 12 }).kind, 'sets');
  setup(s, { plan: { goal: 'lose', ratePct: 0.5 } });
  const c = suggest('Bicep Curl (Dumbbell)', { lo: 8, hi: 12 });
  assert.equal(c.kind, 'same'); assert.equal(c.w, 12); assert.match(c.msg, /keeping muscle/);
  assert.equal(finisher('Bicep Curl (Dumbbell)', c), null);
  setup(s, { plan: { goal: 'lose', ratePct: 0.5 }, blocks: [{ start: addDays(today(), -9), weeks: 6, focus: ['Biceps'], base: { Biceps: 3 }, share: 0.5 }] });
  assert.doesNotMatch(suggest('Bicep Curl (Dumbbell)', { lo: 8, hi: 12 }).msg, /add sets/, 'the focus muscle is the one getting sets');
});

// ---------- goals ----------
test('goal types are consistent and old plans land on a sensible one', () => {
  for (const [id, p] of Object.entries(PHASES)) {
    assert.ok(p.label && p.desc && goalAdvice(id, p.rate), id); assert.equal(phaseOf(phasePlan(id)), id);
    if (p.group === 'maintain') assert.equal(p.rate, 0); else assert.ok(p.min <= p.rate && p.rate <= p.max, id);
  }
  assert.equal(phaseOf({ goal: 'lose', ratePct: 0.5 }), 'cut'); assert.equal(phaseOf({ goal: 'gain', ratePct: 0.25 }), 'lean'); assert.equal(phaseOf({ goal: 'gain', ratePct: 0.75 }), 'dirty');
  assert.equal(phaseOf({ goal: 'gain', ratePct: 0.1 }), 'maingain'); assert.equal(phaseOf({ goal: 'maintain', ratePct: 0 }), 'maintain'); assert.equal(phaseOf(null), null);
  assert.equal(phaseOf({ goal: 'gain', phase: 'keep', ratePct: 0.25 }), 'lean', 'a stale type never beats the goal');
  assert.equal(phasePlan('keep', 2).ratePct, 0.7); assert.equal(goalLabel(phasePlan('recomp')), 'Recomp'); assert.equal(goalLabel(phasePlan('bulk')), 'Bulk · 0.4%/wk');
});
test('calories: more surplus for bigger bulks, a capped deficit when keeping muscle', () => {
  const kcal = (id, kg = 80, r) => goalDelta(phasePlan(id, r), kg);
  assert.ok(kcal('maingain') > 0 && kcal('maingain') < 120); assert.ok(kcal('maingain') < kcal('lean') && kcal('lean') < kcal('bulk') && kcal('bulk') < kcal('dirty'));
  assert.equal(kcal('recomp'), 0); assert.ok(kcal('mini') < kcal('cut') && kcal('cut') < kcal('keep'));
  assert.equal(kcal('keep', 120, 0.7), -500); assert.ok(Math.abs(goalPerWeek(phasePlan('keep', 0.7), 120) + 500 * 7 / KCAL_PER_KG) < 1e-9);
  assert.equal(Math.round(goalDelta({ goal: 'lose', ratePct: 1 }, 120)), Math.round(-0.01 * 120 * 7700 / 7), 'existing plans are not changed');
  assert.equal(proteinFor('keep', 'moderate'), 'high'); assert.equal(proteinFor('keep', 'extra'), null); assert.equal(proteinFor('bulk', 'low'), 'moderate');
});
test('strength watch during a cut', () => {
  const n = 'Bench Press (Barbell)', plan = { goal: 'lose', phase: 'keep', ratePct: 0.5, phaseStart: addDays(today(), -35) };
  setup([[37, { [n]: three(100, 5) }], [10, { [n]: three(90, 5) }], [3, { [n]: three(90, 5) }]], { plan });
  assert.equal(cutCheck().pct, -10); assert.equal(strengthVerdict(-10).tone, 'bad'); assert.equal(strengthVerdict(0.5).tone, 'ok'); assert.equal(strengthVerdict(null), null);
  const small = 'Triceps Pushdown (Cable)';
  setup([[37, { [n]: three(100, 5), [small]: three(20, 10) }], [3, { [n]: three(88, 5), [small]: three(28, 10) }]], { plan });
  assert.equal(cutCheck().pct, -3.5, 'a 40% jump on a small lift counts as 5%');
  setup([[3, { [n]: three(90, 5) }]], { plan }); assert.equal(cutCheck(), null);
});

// ---------- specialization ----------
test('weekly set ramps climb, stay sane and end easy', () => {
  for (const w of LENGTHS) for (let b = 0; b <= 30; b += 0.5) {
    const r = ramp(b, w), work = r.slice(0, -1);
    assert.equal(r.length, w + 1); for (let i = 1; i < work.length; i++) assert.ok(work[i] >= work[i - 1], `${b}: ${r}`);
    assert.ok(work[0] >= Math.round(b) || b > 22); assert.ok(work[w - 1] <= Math.max(22, Math.round(b))); assert.ok(r[w] < work[w - 1]);
  }
  assert.deepEqual(ramp(10, 6), [12, 13, 14, 14, 15, 15, 8]);
});
test('blocks know their week, their easy week and when they are over', () => {
  assert.deepEqual([0, 6, 7, 41, 42, 48, 49].map(d => { const b = blockWeek(d, 6); return [b.week, b.easy, b.over]; }), [[1, false, false], [1, false, false], [2, false, false], [6, false, false], [7, true, false], [7, true, false], [8, false, true]]);
  setup([], { blocks: [{ start: addDays(today(), -8), weeks: 6, focus: ['Biceps'], base: { Biceps: 6 }, share: 0.5 }] });
  const on = blockOn(); assert.equal(on.week, 2); assert.equal(on.from, addDays(today(), -1)); assert.equal(on.to, addDays(today(), 5)); assert.equal(blockToClose(), null);
  assert.equal(blockOn(Date.now() - 20 * DAY), null, 'not before it started');
  setup([], { blocks: [{ start: addDays(today(), -60), weeks: 6, focus: ['Biceps'], base: {} }] }); assert.equal(blockOn(), null); assert.ok(blockToClose());
  setup([], { blocks: [{ start: addDays(today(), -8), end: today(), weeks: 6, focus: ['Biceps'], base: {} }] }); assert.equal(blockOn(), null); assert.equal(blockToClose(), null);
});
test('the rest is held, never dropped', () => {
  for (const s of [0.5, 0.75]) for (let n = 1; n <= 10; n++) { const h = holdSets(n, s); assert.ok(h >= Math.min(2, n) && h <= n); }
  assert.equal(holdSets(4, 0.5), 2); assert.equal(holdShare(25), 0.5); assert.equal(holdShare(65), 0.75);
});
test('today’s sets move toward the week’s target without overdoing one day', () => {
  assert.equal(setsToday({ target: 12, done: 12, planned: 3 }), 3); assert.equal(setsToday({ target: 12, done: 0, planned: 3, later: 3 }), 6); assert.equal(setsToday({ target: 30, done: 0, planned: 3 }), 12);
  const r = blockSets([{ n: 'a', muscle: 'Biceps', sets: 3 }, { n: 'b', muscle: 'Chest', sets: 4 }, { n: 'c', muscle: 'Chest', sets: 5, locked: true }, { n: 'd', muscle: 'Biceps', sets: 2 }], { focus: { Biceps: { target: 14, done: 0, later: 6 } }, share: 0.5 });
  assert.deepEqual(r.map(x => x.sets), [3, 2, 5, 4]); assert.deepEqual(r.map(x => x.d), [0, -2, 0, 2]); // 7 of 14 today, 6 or more to come
  assert.deepEqual(blockSets([{ n: 'a', muscle: 'Biceps', sets: 4 }], { focus: { Biceps: { target: 6, done: 0 } }, easy: true }).map(x => x.sets), [2]);
});
test('a planned workout gets the extra sets, warm-ups and program sets stay', () => {
  setup([[20, { 'Bicep Curl (Dumbbell)': three(12, 10) }]], { blocks: [{ start: addDays(today(), -8), weeks: 6, focus: ['Biceps'], base: { Biceps: 6 }, share: 0.5 }] });
  const mk = types => [...types].map(t => ({ t }));
  const out = applyFocus([{ n: 'Bench Press (Barbell)', sets: mk('wnnnn') }, { n: 'Squat (Barbell)', fixed: true, sets: mk('nnnnn') }, { n: 'Bicep Curl (Dumbbell)', sets: mk('nnn') }]);
  assert.equal(out[0].sets.length, 3); assert.equal(out[0].sets[0].t, 'w'); assert.equal(out[0].blk, -2);
  assert.equal(out[1].sets.length, 5); assert.equal(out[1].blk, undefined); assert.ok(out[2].sets.length > 3); assert.equal(out[2].blk, out[2].sets.length - 3);
  assert.equal(new Set(out[2].sets).size, out[2].sets.length, 'every set is its own object');
  setup([]); const plain = [{ n: 'Bench Press (Barbell)', sets: mk('n') }]; assert.equal(applyFocus(plain), plain);
});
test('during a block the focus muscle gets a finisher and the rest is told to hold', () => {
  const bl = days => [{ start: addDays(today(), -days), weeks: 6, focus: ['Biceps'], base: { Biceps: 6 }, share: 0.5 }];
  const bench = { 'Bench Press (Barbell)': three(80, 8) };
  setup([[22, bench], [15, bench], [8, bench], [1, { ...bench, ...stuck }]], { blocks: bl(9) });
  const b = suggest('Bench Press (Barbell)', { lo: 8, hi: 12 }); assert.equal(b.kind, 'same'); assert.match(b.msg, /biceps come first/);
  const c = suggest('Bicep Curl (Dumbbell)', { lo: 8, hi: 12 }), f = finisher('Bicep Curl (Dumbbell)', c); assert.equal(f.kind, 'partials');
  assert.equal(finisher('Bicep Curl (Dumbbell)', c, { lastOfMuscle: false }), null);
  const calf = { 'Seated Calf Raise': [st(40, 15), st(40, 14, { p: 4 })] };
  setup([[2, calf]]); assert.equal(finisher('Seated Calf Raise', suggest('Seated Calf Raise', null)).kind, 'partials');
  setup([[2, calf]], { blocks: bl(9) }); assert.equal(finisher('Seated Calf Raise', suggest('Seated Calf Raise', null)), null, 'held muscles are not pushed');
  setup([[1, stuck]], { blocks: bl(2) }); assert.equal(finisher('Bicep Curl (Dumbbell)', suggest('Bicep Curl (Dumbbell)', null)), null, 'week 1 is only sets');
  setup([[1, stuck]], { blocks: bl(43) }); assert.equal(suggest('Bicep Curl (Dumbbell)', null).kind, 'deload');
});
test('lagging muscles: weak, slow or neglected ones come first', () => {
  const even = Object.fromEntries(['Chest', 'Back', 'Shoulders', 'Biceps'].map(m => [m, { sets: 12, ratio: 1, trend: 5 }]));
  assert.ok(lagging(even).every(x => x.score === 0));
  assert.equal(lagging({ ...even, Shoulders: { sets: 12, ratio: 0.7, trend: 5 } })[0].m, 'Shoulders');
  assert.match(lagging({ ...even, Biceps: { sets: 1, ratio: 1, trend: 5 } })[0].why[0], /few sets/);
  setup([[30, { 'Bench Press (Barbell)': three(100, 8), 'Bent Over Row (Barbell)': three(50, 8) }], [3, { 'Bench Press (Barbell)': three(100, 8), 'Bent Over Row (Barbell)': three(50, 8) }]]);
  const s = muscleStats(); assert.ok(s.Back.ratio > 0 && s.Back.ratio < 0.8, `row vs bench ${s.Back.ratio}`); assert.ok(s.Chest.ratio > 1);
  assert.match(lagging(s)[0].m, /Back/); assert.match(lagging(s)[0].why[0], /weaker than your other lifts/);
  assert.ok(lagging(s).findIndex(x => x.m === 'Back') < lagging(s).findIndex(x => x.m === 'Chest'));
});
test('strength change needs time and the same lifts on both sides', () => {
  const n = 'Bicep Curl (Dumbbell)';
  setup([[30, { [n]: three(10, 10) }], [2, { [n]: three(12, 10) }]]);
  assert.equal(strengthSince(addDays(today(), -28), 'Biceps').pct, 20); assert.equal(strengthSince(addDays(today(), -28), 'Chest'), null); assert.equal(strengthSince(addDays(today(), -5)), null);
});
