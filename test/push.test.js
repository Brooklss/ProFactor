import test from 'node:test';
import assert from 'node:assert/strict';
import { patiently } from '../push.js';

/** Answers of a push service, one after the other. */
const says = (...codes) => { const f = async () => { f.n++; return codes.shift(); }; f.n = 0; return f; };

test('a phone that just signed up is not given up on the first "gone"', async () => {
  const s = says(410, 201); assert.equal(await patiently(s, true, [1, 1]), 201); assert.equal(s.n, 2);
});
test('a phone that stays gone is removed, and an old one at once', async () => {
  const a = says(410, 404, 410); assert.equal(await patiently(a, true, [1, 1]), 410); assert.equal(a.n, 3);
  const b = says(410, 201); assert.equal(await patiently(b, false, [1, 1]), 410); assert.equal(b.n, 1);
});
test('nothing is sent twice when it worked', async () => {
  const s = says(201, 201); assert.equal(await patiently(s, true, [1]), 201); assert.equal(s.n, 1);
});
