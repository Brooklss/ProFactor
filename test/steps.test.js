import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {}; globalThis.Event ??= class {};
const { newSteps, stepSource } = await import('../public/js/steps.js');
const { applyHealth } = await import('../lib/health.js');

const day = '2026-12-31', now = 1e12, from = (days, have = {}, more = {}) => newSteps(days, have, { day, since: day, source: 'Health Connect', now, ...more });

test('the last month comes in at once: finished days are done, today is live', () => {
  assert.deepEqual(from([['2026-12-31', 4200], ['2026-12-29', 9000], ['2026-12-30', 8000]]), [
    { date: '2026-12-29', n: 9000, src: 'health', source: 'Health Connect', done: true },
    { date: '2026-12-30', n: 8000, src: 'health', source: 'Health Connect', done: true },
    { date: '2026-12-31', n: 4200, src: 'health', source: 'Health Connect', live: 4200, at: now }]);
});
test('it saves the same records as the iPhone Shortcut', () => {
  const data = { v: 1, settings: { tz: 0 } }, t = Date.parse(day + 'T18:00:00Z');
  applyHealth(data, { steps: [{ date: '2026-12-30T08:00:00Z', value: 8000 }, { date: day + 'T08:00:00Z', value: 4200 }] }, { now: t });
  for (const r of from([['2026-12-30', 8000], [day, 4200]], {}, { now: t })) {
    const { u, source, ...theirs } = data.steps[r.date], { source: mine, ...ours } = r;
    assert.deepEqual(ours, theirs);
  }
});
test('nothing is written when nothing changed', () => {
  const have = Object.fromEntries(from([['2026-12-30', 8000], [day, 4200]]).map(r => [r.date, r]));
  assert.deepEqual(from([['2026-12-30', 8000], [day, 4200]], have), []);
  const [r] = from([['2026-12-30', 8000], [day, 5000]], have);
  assert.deepEqual([r.date, r.n, r.live], [day, 5000, 5000]);
});
test('the next morning the day is finished, and keeps what had arrived during it', () => {
  const have = { '2026-12-30': { date: '2026-12-30', n: 6000, live: 6000, at: 5, src: 'health', source: 'Health Connect' } };
  assert.deepEqual(from([['2026-12-29', 1], ['2026-12-30', 9000]], have).at(-1), { live: 6000, at: 5, date: '2026-12-30', n: 9000, src: 'health', source: 'Health Connect', done: true });
});
test('the day counting began is only shown, also the day after', () => {
  assert.deepEqual(from([[day, 900]]), [{ date: day, n: 900, src: 'part', source: 'Health Connect' }]);
  const have = { [day]: { date: day, n: 900, src: 'part' } };
  const next = from([[day, 2500], ['2027-01-01', 7000]], have, { day: '2027-01-01' });
  assert.deepEqual(next.map(r => [r.n, r.src]), [[2500, 'part'], [7000, 'health']]);
});
test('with days from before it was connected, that day is a whole one', () => {
  assert.equal(from([['2026-12-30', 8000], [day, 900]]).at(-1).src, 'health');
});
test('what you typed or deleted long ago stays; the last days follow the phone', () => {
  const have = { '2026-12-20': { n: 5000 }, '2026-12-21': { del: true }, '2026-12-30': { n: 5000 } };
  assert.deepEqual(from([['2026-12-20', 8000], ['2026-12-21', 8000], ['2026-12-30', 8000]], have).map(r => [r.date, r.n]), [['2026-12-30', 8000]]);
  assert.deepEqual(from([[day, 900]], { [day]: { n: 5000 } }), [], 'a count that just began never replaces a bigger one');
});
test('odd counts are left out', () => {
  assert.deepEqual(from([['2026-12-29', 0], ['2026-12-30', 999999], ['2027-01-02', 5000]]), []);
});
test('a day knows where its count came from', () => {
  assert.equal(stepSource({ n: 1, src: 'health' }), 'Apple Health'); assert.equal(stepSource({ source: 'your phone' }), 'your phone');
});
