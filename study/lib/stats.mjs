// Small, dependency-free statistics helpers for the accuracy study.
// Everything random uses a seeded generator so a report can be reproduced exactly.

/** Seeded PRNG (mulberry32): same seed, same numbers. */
export function rng(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const sum = xs => xs.reduce((a, b) => a + b, 0);
export const mean = xs => (xs.length ? sum(xs) / xs.length : NaN);
export function quantile(xs, q) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export const median = xs => quantile(xs, 0.5);
export function sd(xs) {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map(x => (x - m) ** 2)) / (xs.length - 1));
}

/**
 * Error metrics for paired (predicted, true) values.
 * MAE: mean absolute error. MAPE: mean absolute % error. Bias: mean signed % error (negative = underestimates).
 * within20: share of predictions within ±20% of the truth.
 */
export function errorMetrics(pairs) {
  const ok = pairs.filter(p => Number.isFinite(p.pred) && Number.isFinite(p.true) && p.true > 0);
  const abs = ok.map(p => Math.abs(p.pred - p.true));
  const pct = ok.map(p => (p.pred - p.true) / p.true * 100);
  return {
    n: ok.length,
    mae: mean(abs),
    mape: mean(pct.map(Math.abs)),
    medianApe: median(pct.map(Math.abs)),
    bias: mean(pct),
    within20: ok.length ? ok.filter((p, i) => Math.abs(pct[i]) <= 20).length / ok.length : NaN,
    r: pearson(ok.map(p => p.pred), ok.map(p => p.true)),
  };
}

export function pearson(xs, ys) {
  if (xs.length < 3) return NaN;
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
}

/** Percentile bootstrap 95% CI of statistic(sample). */
export function bootstrapCI(xs, statistic, { iters = 2000, seed = 42, level = 0.95 } = {}) {
  if (xs.length < 2) return [NaN, NaN];
  const rand = rng(seed), stats = [];
  for (let i = 0; i < iters; i++) {
    const s = new Array(xs.length);
    for (let j = 0; j < xs.length; j++) s[j] = xs[Math.floor(rand() * xs.length)];
    stats.push(statistic(s));
  }
  const a = (1 - level) / 2;
  return [quantile(stats, a), quantile(stats, 1 - a)];
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26 erf approximation, error < 1.5e-7). */
export function normCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/**
 * Wilcoxon signed-rank test (two-sided) on paired differences, normal approximation with tie
 * and continuity correction. Zero differences are dropped (Wilcoxon's method).
 */
export function wilcoxon(diffs) {
  const d = diffs.filter(x => Number.isFinite(x) && x !== 0);
  const n = d.length;
  if (n < 6) return { n, W: NaN, z: NaN, p: NaN };
  const order = d.map((x, i) => [Math.abs(x), i]).sort((a, b) => a[0] - b[0]);
  const ranks = new Array(n);
  let tieTerm = 0;
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && order[j + 1][0] === order[i][0]) j++;
    const r = (i + j) / 2 + 1, t = j - i + 1;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = r;
    tieTerm += t ** 3 - t;
    i = j + 1;
  }
  const Wplus = sum(d.map((x, i) => (x > 0 ? ranks[i] : 0)));
  const mu = n * (n + 1) / 4;
  const sigma = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - tieTerm / 48);
  const z = (Wplus - mu - Math.sign(Wplus - mu) * 0.5) / sigma;
  return { n, W: Wplus, z, p: Math.min(1, 2 * (1 - normCdf(Math.abs(z)))) };
}

/** Coefficient of variation (%) of repeated predictions for one input: how consistent the model is. */
export const cv = xs => (xs.length >= 2 && mean(xs) ? sd(xs) / mean(xs) * 100 : NaN);
