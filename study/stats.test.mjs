// node --test study/
import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMetrics, bootstrapCI, wilcoxon, mean, median, quantile, pearson, normCdf, cv, rng } from './lib/stats.mjs';
import { parseCSV, toCSV } from './lib/data.mjs';

const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('basic statistics', () => {
  assert.equal(mean([1, 2, 3, 4]), 2.5);
  assert.equal(median([5, 1, 3]), 3);
  close(quantile([1, 2, 3, 4, 5], 0.9), 4.6);
  close(pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  close(cv([90, 100, 110]), 10);
  close(normCdf(1.96), 0.975, 1e-4);
});

test('error metrics', () => {
  const m = errorMetrics([{ pred: 110, true: 100 }, { pred: 80, true: 100 }, { pred: 150, true: 100 }, { pred: 100, true: 0 }]);
  assert.equal(m.n, 3); // a zero ground truth is ignored
  close(m.mae, (10 + 20 + 50) / 3);
  close(m.mape, (10 + 20 + 50) / 3);
  close(m.bias, (10 - 20 + 50) / 3);
  close(m.within20, 2 / 3);
});

test('wilcoxon signed-rank matches the textbook value', () => {
  // all ten differences positive: W+ = 55, z = (55 - 27.5 - 0.5) / sqrt(96.25) = 2.752, p ≈ 0.0059 (scipy: 0.00592)
  const w = wilcoxon([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(w.W, 55);
  close(w.z, 2.752);
  close(w.p, 0.0059, 2e-4);
  assert.ok(wilcoxon([1, -1, 2, -2, 3, -3, 4, -4]).p > 0.9); // symmetric: no effect
  assert.ok(Number.isNaN(wilcoxon([1, 2]).p)); // too few pairs
});

test('bootstrap CI is reproducible and contains the mean', () => {
  const r = rng(1), xs = Array.from({ length: 80 }, () => 10 + r() * 20);
  const a = bootstrapCI(xs, mean, { seed: 3 }), b = bootstrapCI(xs, mean, { seed: 3 });
  assert.deepEqual(a, b);
  assert.ok(a[0] < mean(xs) && mean(xs) < a[1]);
});

test('CSV round trip with quotes, commas and newlines', () => {
  const rows = [{ id: 'a', description: 'injera, shiro "spicy"\nextra', kcal: 500 }];
  const back = parseCSV(toCSV(['id', 'description', 'kcal'], rows));
  assert.deepEqual(back, [['id', 'description', 'kcal'], ['a', 'injera, shiro "spicy"\nextra', '500']]);
});
