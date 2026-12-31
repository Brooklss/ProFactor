import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {}; globalThis.Event ??= class {};
const { newSteps, stepSource } = await import('../public/js/steps.js');
const { applyHealth } = await import('../lib/health.js');

const day = '2026-12-31', first = '2026-12-02', now = 1e12, source = 'Google Health';
const from = (days, have = {}, more = {}) => newSteps(days, have, { day, source, now, ...more });
const known = [first, 5000]; // the oldest day that's asked for: counting began before it

test('the last month comes in at once: finished days are done, today is live', () => {
  assert.deepEqual(from([[day, 4200], known, ['2026-12-30', 8000]]), [
    { date: first, n: 5000, src: 'health', source, done: true },
    { date: '2026-12-30', n: 8000, src: 'health', source, done: true },
    { date: day, n: 4200, src: 'health', source, live: 4200, at: now }]);
});
test('it saves the same records as the iPhone Shortcut', () => {
  const data = { v: 1, settings: { tz: 0 } }, t = Date.parse(day + 'T18:00:00Z');
  applyHealth(data, { steps: [{ date: '2026-12-30T08:00:00Z', value: 8000 }, { date: day + 'T08:00:00Z', value: 4200 }] }, { now: t });
  for (const r of from([known, ['2026-12-30', 8000], [day, 4200]], {}, { now: t }).slice(1)) {
    const { u, source: theirs, ...a } = data.steps[r.date], { source: ours, ...b } = r;
    assert.deepEqual(b, a);
    assert.deepEqual([stepSource(data.steps[r.date]), stepSource(r)], ['Apple Health', 'Google Health']);
  }
});
test('nothing is written when nothing changed', () => {
  const have = Object.fromEntries(from([known, ['2026-12-30', 8000], [day, 4200]]).map(r => [r.date, r]));
  assert.deepEqual(from([known, ['2026-12-30', 8000], [day, 4200]], have), []);
  const [r, ...rest] = from([known, ['2026-12-30', 8000], [day, 5000]], have);
  assert.deepEqual([r.date, r.n, r.live, rest.length], [day, 5000, 5000, 0]);
});
test('the next morning the day is finished, and keeps what had arrived during it', () => {
  const have = { '2026-12-30': { date: '2026-12-30', n: 6000, live: 6000, at: 5, src: 'health', source } };
  assert.deepEqual(from([known, ['2026-12-30', 9000]], have).at(-1), { live: 6000, at: 5, date: '2026-12-30', n: 9000, src: 'health', source, done: true });
});
test('the day counting began is only shown, also later on', () => {
  assert.deepEqual(from([[day, 900]]), [{ date: day, n: 900, src: 'part', source }]);
  const have = { [day]: { date: day, n: 900, src: 'part', source } };
  assert.deepEqual(from([[day, 900]], have), []);
  assert.deepEqual(from([[day, 2500], ['2027-01-01', 7000]], have, { day: '2027-01-01' }).map(r => [r.n, r.src]), [[2500, 'part'], [7000, 'health']]);
});
test('a whole day is never turned back into part of one, and older days make it a whole one', () => {
  const whole = { date: '2026-12-10', n: 7000, src: 'health', source, done: true };
  assert.deepEqual(from([['2026-12-10', 7000]], { '2026-12-10': whole }), []);
  assert.deepEqual(from([known, [day, 900]], { [day]: { date: day, n: 900, src: 'part', source } }).map(r => r.src), ['health', 'health']);
});
test('what you typed or deleted long ago stays; the last days follow the phone', () => {
  const have = { '2026-12-20': { n: 5000 }, '2026-12-21': { del: true }, '2026-12-30': { n: 5000 } };
  assert.deepEqual(from([['2026-12-20', 8000], ['2026-12-21', 8000], ['2026-12-30', 8000]], have).map(r => [r.date, r.n]), [['2026-12-30', 8000]]);
  assert.deepEqual(from([[day, 900]], { [day]: { n: 5000 } }), [], 'a count that just began never replaces a bigger one');
});
test('odd counts are left out', () => {
  assert.deepEqual(from([['2026-12-29', 0], ['2026-12-30', 999999], ['2027-01-02', 5000]]), []);
});
