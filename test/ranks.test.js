import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, xpAt, RANKS, rankOf, nextRank, levelUpText } from '../public/js/ranks.js';

test('levels start at 1 and each one begins exactly at its XP', () => {
  assert.equal(levelOf(0), 1);
  for (let lv = 2; lv <= 60; lv++) { assert.equal(levelOf(xpAt(lv)), lv); assert.equal(levelOf(xpAt(lv) - 1), lv - 1); }
});

test('ranks go up in order and every one says what it means', () => {
  assert.equal(RANKS[0].lv, 1);
  RANKS.forEach((r, i) => { assert.ok(r.name && r.means); if (i) assert.ok(r.lv > RANKS[i - 1].lv); });
  assert.equal(rankOf(1).name, 'Day One');
  assert.equal(rankOf(12).name, 'Muscle Builder');
  assert.equal(rankOf(13).name, 'Still Standing');
  assert.equal(rankOf(99).name, 'Advanced');
  assert.equal(nextRank(99), null);
});

test('level-up text: meaning on a new rank, the next rank otherwise', () => {
  assert.match(levelUpText(12, 13), /Still Standing.*63%/);
  assert.match(levelUpText(6, 13), /Still Standing/); // several levels at once
  assert.match(levelUpText(10, 11), /Next rank: <b>Still Standing<\/b> at level 13/);
  assert.equal(levelUpText(40, 41), '.');
});
