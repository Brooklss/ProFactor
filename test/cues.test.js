import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSet, spokenSet, spokenName, shownSet } from '../public/js/cues.js';

const ex = (n, done, total, o = {}) => ({ n, ...o, sets: Array.from({ length: total }, (_, i) => ({ done: i < done })) });
const up = (list, from) => { const x = nextSet(list, from); return x && `${x.e.n} ${x.e.sets.indexOf(x.st) + 1}`; };

test('next set: same exercise, then the one after it, then anything skipped', () => {
  assert.equal(up([ex('A', 1, 3), ex('B', 0, 3)], 0), 'A 2');
  assert.equal(up([ex('A', 3, 3), ex('B', 0, 3)], 0), 'B 1');
  assert.equal(up([ex('A', 1, 3), ex('B', 3, 3), ex('C', 0, 2)], 1), 'C 1');
  assert.equal(up([ex('A', 1, 3), ex('B', 3, 3)], 1), 'A 2');
  assert.equal(up([ex('A', 3, 3)], 0), null);
  assert.equal(up([], -1), null);
});
test('next set: a superset goes round, and an exercise stopped for pain is left out', () => {
  const s = { sup: 'a' };
  assert.equal(up([ex('A', 1, 3, s), ex('B', 0, 3, s)], 0), 'B 1');
  assert.equal(up([ex('A', 1, 3, s), ex('B', 1, 3, s)], 1), 'A 2');
  assert.equal(up([ex('A', 2, 2, s), ex('B', 2, 3, s), ex('C', 0, 1)], 1), 'B 3');
  assert.equal(up([ex('A', 1, 3, { stopped: true }), ex('B', 0, 3)], 0), 'B 1');
});
test('sets are said the way people say them', () => {
  assert.equal(spokenName('Bench Press (Barbell)'), 'Bench Press');
  assert.equal(spokenSet({ label: '3', w: '82.5', r: 8, type: 'wr', unit: 'metric' }), 'Set 3, 82.5 kilos for 8 reps.');
  assert.equal(spokenSet({ label: 'W', w: '95', r: 1, type: 'wr', unit: 'imperial' }), 'Warm-up set, 95 pounds for 1 rep.');
  assert.equal(spokenSet({ label: '4', w: '', r: '5+', type: 'bw', unit: 'metric' }), 'Set 4, 5 or more reps.');
  assert.equal(spokenSet({ label: '1', w: '', r: 45, type: 'dur', unit: 'metric' }), 'Set 1, 45 seconds.');
  assert.equal(spokenSet({ label: '1', w: '', r: '', type: 'wr', unit: 'metric' }), 'Set 1.');
  assert.equal(spokenSet({ label: '1', w: '', r: 20, type: 'car', unit: 'metric' }), 'Set 1.');
  assert.equal(spokenSet(undefined), '');
  assert.equal(shownSet('Squat (Barbell)', { label: '2', w: '100', r: 5, type: 'wr', unit: 'metric' }), 'Squat (Barbell): set 2, 100 kg × 5');
  assert.equal(shownSet('Plank', undefined), 'Next: Plank');
});
