import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNum, parseWhen, parseDuration, applyHealth, dayNutrition } from '../lib/health.js';

const NOW = Date.parse('2026-12-20T20:00:00Z');
const fresh = (units = 'imperial', tz = 480) => ({ v: 1, profile: { units, birthDate: '1990-01-01' }, settings: { tz } });

test('numbers in the forms Shortcuts sends', () => {
  assert.deepEqual(parseNum('8,421'), { n: 8421, unit: '' });
  assert.deepEqual(parseNum('80,5 kg'), { n: 80.5, unit: 'kg' });
  assert.deepEqual(parseNum('176.4 lb'), { n: 176.4, unit: 'lb' });
  assert.deepEqual(parseNum('1.234,5'), { n: 1234.5, unit: '' });
  assert.equal(parseNum('Asleep'), null);
  assert.deepEqual(parseDuration('1:02:03'), { sec: 3723 });
  assert.deepEqual(parseDuration('1 hr 5 min'), { sec: 3900 });
});

test('dates: ISO with offset, UTC, plain day and locale text', () => {
  assert.equal(parseWhen('2026-12-19T23:30:00-08:00').date, '2026-12-19');
  assert.equal(parseWhen('2026-12-20T07:30:00Z', 480).date, '2026-12-19'); // UTC → user's day (UTC-8)
  assert.equal(parseWhen('2026-12-20').date, '2026-12-20');
  assert.equal(parseWhen('Dec 19, 2026 at 6:05 PM', 480).date, '2026-12-19');
  assert.equal(parseWhen('19 Dec 2026 at 18:05').date, '2026-12-19');
  assert.equal(parseWhen('nonsense'), null);
});

test('imports every metric into the existing record shapes', () => {
  const d = fresh();
  const r = applyHealth(d, {
    steps: [{ date: '2026-12-19T00:00:00-08:00', value: 9100 }, { date: '2026-12-20T00:00:00-08:00', value: '4,210' }],
    weight: [{ date: '2026-12-20T07:00:00-08:00', value: 176.4, unit: 'lb' }],
    bodyFat: 0.18, water: [{ date: '2026-12-20', value: 64, unit: 'fl oz US' }],
    activeEnergy: 512, restingEnergy: '1,720 kcal', restingHR: 56, hrv: [{ date: '2026-12-20', value: 40 }, { date: '2026-12-20', value: 50 }],
    vo2max: 44.2, sleep: [{ end: '2026-12-20T06:30:00-08:00', duration: '3 hr' }, { end: '2026-12-20T06:30:00-08:00', duration: '4 hr 15 min' }],
    dietaryEnergy: 2100,
    workouts: [{ type: 'Running', start: '2026-12-19T17:00:00-08:00', end: '2026-12-19T17:42:30-08:00', distance: '5.1 km', kcal: 410, avgHR: 152 }],
    date: '2026-12-20',
  }, { now: NOW });
  assert.equal(r.issues.length, 0, r.issues.join('\n'));
  assert.equal(d.steps['2026-12-19'].n, 9100);
  assert.equal(d.steps['2026-12-20'].n, 4210);
  assert.equal(d.weights['2026-12-20'].kg, 80.01);
  assert.equal(d.bodyfat['2026-12-20'].pct, 18);
  assert.equal(d.water['2026-12-20'].ml, 1893);
  assert.equal(d.health['2026-12-20'].active, 512);
  assert.equal(d.health['2026-12-20'].resting, 1720);
  assert.equal(d.health['2026-12-20'].hrv, 45);
  assert.equal(d.health['2026-12-20'].sleep, 7.25);
  assert.equal(d.health['2026-12-20'].dietary, 2100);
  assert.equal(d.vo2tests['ah-vo2-2026-12-20'].vo2, 44.2);
  const w = Object.values(d.workouts)[0];
  assert.equal(w.date, '2026-12-19');
  assert.equal(w.minutes, 42.5);
  assert.equal(w.distanceKm, 5.1);
  assert.equal(w.distance, 3.17); // miles for an imperial user
  assert.equal(w.kind, 'cardio');
  assert.equal(w.modality, 'Run');
  assert.ok(w.zoneMin[4] === 42.5); // 152 bpm of max ~183 → zone 4
  assert.equal(w.u, NOW);
});

test('re-sending the same data changes nothing; a new value updates in place', () => {
  const d = fresh();
  const body = { steps: [{ date: '2026-12-19', value: 9100 }], workouts: [{ type: 'Walking', start: '2026-12-19T09:00:00-08:00', duration: '30 min' }] };
  assert.equal(applyHealth(d, body, { now: NOW }).changed, 2);
  const again = applyHealth(d, body, { now: NOW + 1000 });
  assert.equal(again.changed, 0);
  assert.equal(again.unchanged, 2);
  assert.equal(Object.keys(d.workouts).length, 1);
  assert.equal(d.steps['2026-12-19'].u, NOW);
  applyHealth(d, { steps: [{ date: '2026-12-19', value: 9800 }] }, { now: NOW + 2000 });
  assert.equal(d.steps['2026-12-19'].n, 9800);
  assert.equal(d.steps['2026-12-19'].u, NOW + 2000);
});

test('out-of-range and unreadable values are skipped and reported', () => {
  const d = fresh('metric');
  const r = applyHealth(d, { weight: 5, steps: -40, restingHR: 400, bodyFat: 95, vo2max: 'abc', workouts: [{ type: 'Run', start: 'when?' }, { type: 'Run', start: '2026-12-19T09:00:00Z', duration: 0 }], date: '2026-12-20' }, { now: NOW });
  assert.equal(r.changed, 0);
  assert.ok(r.issues.length >= 6, r.issues.join('\n'));
  assert.equal(d.weights, undefined);
});

test('deleted records stay deleted; water keeps the larger day total', () => {
  const d = fresh('metric');
  d.weights = { '2026-12-20': { del: true, u: 1 } };
  d.water = { '2026-12-20': { date: '2026-12-20', ml: 2500, u: 1 } };
  const r = applyHealth(d, { weight: 80, water: 1500, date: '2026-12-20' }, { now: NOW });
  assert.equal(d.weights['2026-12-20'].del, true);
  assert.equal(d.water['2026-12-20'].ml, 2500);
  assert.match(r.issues.join(' '), /deleted/);
});

test('a list Shortcuts turned into text (one dictionary per line) still parses', () => {
  const d = fresh();
  applyHealth(d, { steps: '{"date":"2026-12-18","value":"7000"}\n{"date":"2026-12-19","value":"8000"}' }, { now: NOW });
  assert.equal(d.steps['2026-12-18'].n, 7000);
  assert.equal(d.steps['2026-12-19'].n, 8000);
});

test('food totals for the write-back Shortcut', () => {
  const d = { entries: { a: { date: '2026-12-19', n: { cal: 500.4, p: 30.04, c: 50, f: 12 } }, b: { date: '2026-12-19', n: { cal: 300, p: 20 } }, c: { date: '2026-12-19', del: true }, e: { date: '2026-12-18', n: { cal: 999 } } } };
  const t = dayNutrition(d, '2026-12-19');
  assert.equal(t.calories, 800);
  assert.equal(t.protein, 50);
  assert.equal(t.entries, 2);
});
