import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, querySelector: () => null };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { heatmap } = await import('../public/js/charts.js');

/** [month name, first day in that column] for every column of a finished range */
function columns(start, end) {
  const html = heatmap({}, { start, end, label: k => k });
  return html.split('<div class="hm-col">').slice(1).map(c => [c.match(/hm-m">([^<]*)/)[1], c.match(/data-t="([^"]*)/)?.[1]]);
}
const name = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short' });

test('the day under a month name is that month’s first Monday', () => {
  for (const [a, b] of [['2025-01-01', '2025-12-31'], ['2024-06-15', '2025-03-02'], ['2025-11-24', '2025-12-24'], ['2023-02-01', '2023-05-01']]) {
    const cols = columns(a, b), named = cols.filter(c => c[0]);
    assert.ok(cols.every(c => new Date(c[1] + 'T12:00').getDay() === 1), 'every column starts on a Monday');
    named.forEach(([m, d], i) => { assert.equal(m, name(d)); if (i) assert.ok(+d.slice(8) <= 7, `${m} starts on ${d}`); });
    assert.equal(new Set(cols.map(c => c[1])).size, cols.length); assert.ok(cols[0][1] <= a);
  }
});
test('month names never sit on top of each other', () => {
  for (let y = 2015; y < 2026; y++) {
    const cols = columns(`${y}-01-01`, `${y}-12-31`);
    cols.forEach((c, i) => assert.ok(!(c[0] && cols[i + 1]?.[0]), `${y}, column ${i}`));
    assert.ok(cols.some(c => c[0] === name(`${y}-01-15`)));
  }
});
