#!/usr/bin/env node
// Turns cached answers into results: study/results/report.html, summary.md and summary.json.
//   node study/analyze.mjs            (latest prompt version)
//   node study/analyze.mjs --prompt-version abc123
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSet } from './lib/data.mjs';
import { errorMetrics, bootstrapCI, wilcoxon, mean, median, quantile, cv } from './lib/stats.mjs';
import { PROMPT_VERSION, CONDITIONS, DEFAULT_MODELS } from './run.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const COND_LABEL = { photo: 'Photo only', 'photo+text': 'Photo + description', text: 'Description only' };
const MIN_COVERAGE = 0.6; // a model needs answers for ≥60% of the meals to be compared fairly

export function collect(version = PROMPT_VERSION) {
  const root = path.join(here, 'results', 'cache', version);
  if (!fs.existsSync(root)) throw new Error(`No results for prompt version ${version}. Run: node study/run.mjs`);
  const meals = new Map(), preds = [];
  for (const set of fs.readdirSync(root)) {
    const dir = path.join(here, 'data', set);
    if (!fs.existsSync(path.join(dir, 'meals.csv'))) continue;
    for (const m of loadSet(dir)) meals.set(`${set}/${m.id}`, m);
    for (const model of fs.readdirSync(path.join(root, set))) for (const cond of fs.readdirSync(path.join(root, set, model))) {
      for (const f of fs.readdirSync(path.join(root, set, model, cond))) {
        const r = JSON.parse(fs.readFileSync(path.join(root, set, model, cond, f), 'utf8'));
        const meal = meals.get(`${set}/${r.id}`);
        if (!meal) continue;
        const tot = k => r.estimate.items.reduce((a, it) => a + (Number(it[k]) || 0), 0);
        preds.push({ key: `${set}/${r.id}`, meal, model, modelVersion: r.modelVersion, cond, rep: r.rep, latencyMs: r.latencyMs,
          kcal: tot('cal'), protein: tot('p'), carbs: tot('c'), fat: tot('f'), mass: tot('grams'), items: r.estimate.items.length, notes: r.estimate.notes });
      }
    }
  }
  return { meals, preds };
}

const ape = p => Math.abs(p.kcal - p.meal.kcal) / p.meal.kcal * 100;

export function analyze({ meals, preds }, { attempts = [] } = {}) {
  const first = preds.filter(p => p.rep === 0);
  const models = [...new Set(preds.map(p => p.model))].sort((a, b) => (DEFAULT_MODELS.indexOf(a) + 1 || 99) - (DEFAULT_MODELS.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const conds = CONDITIONS.filter(c => preds.some(p => p.cond === c));
  const out = { promptVersion: PROMPT_VERSION, generated: new Date().toISOString(), meals: new Set(preds.map(p => p.key)).size, conditions: [], models, versions: {} };
  for (const p of preds) (out.versions[p.model] ||= new Set()).add(p.modelVersion);
  for (const k in out.versions) out.versions[k] = [...out.versions[k]];

  for (const cond of conds) {
    const byModel = Object.fromEntries(models.map(m => [m, new Map(first.filter(p => p.cond === cond && p.model === m).map(p => [p.key, p]))]));
    const most = Math.max(...models.map(m => byModel[m].size));
    const included = models.filter(m => byModel[m].size >= MIN_COVERAGE * most && byModel[m].size >= 3);
    // fair comparison: only meals that every included model answered
    const common = [...(byModel[included[0]]?.keys() || [])].filter(k => included.every(m => byModel[m].has(k)));
    const rows = models.map(model => {
      const ps = included.includes(model) ? common.map(k => byModel[model].get(k)) : [...byModel[model].values()];
      const pair = f => ps.map(p => ({ pred: p[f], true: p.meal[f] }));
      const m = errorMetrics(pair('kcal'));
      const apes = ps.map(ape);
      const macro = f => { const v = ps.filter(p => Number.isFinite(p.meal[f])); return v.length ? mean(v.map(p => Math.abs(p[f] - p.meal[f]))) : NaN; };
      const reps = new Map();
      for (const p of preds.filter(p => p.cond === cond && p.model === model)) (reps.get(p.key) || reps.set(p.key, []).get(p.key)).push(p.kcal);
      const cvs = [...reps.values()].filter(v => v.length >= 2).map(cv);
      const lat = preds.filter(p => p.cond === cond && p.model === model && p.latencyMs).map(p => p.latencyMs / 1000);
      return {
        model, included: included.includes(model), n: ps.length, ...m,
        mapeCI: bootstrapCI(apes, mean), maeCI: bootstrapCI(ps.map(p => Math.abs(p.kcal - p.meal.kcal)), mean),
        proteinMAE: macro('protein'), carbsMAE: macro('carbs'), fatMAE: macro('fat'), massMAPE: (() => { const v = ps.filter(p => p.meal.mass > 0 && p.mass > 0); return v.length ? mean(v.map(p => Math.abs(p.mass - p.meal.mass) / p.meal.mass * 100)) : NaN; })(),
        consistencyCV: cvs.length ? median(cvs) : NaN, repeatedMeals: cvs.length,
        latencyMedian: median(lat), latencyP90: quantile(lat, 0.9),
        points: ps.map(p => ({ id: p.key, true: p.meal.kcal, pred: p.kcal, group: p.meal.group })),
      };
    });
    // each included model vs the most accurate one, on the same meals
    const best = rows.filter(r => r.included).sort((a, b) => a.mape - b.mape)[0];
    const vsBest = best ? rows.filter(r => r.included && r !== best).map(r => {
      const d = common.map(k => ape(byModel[r.model].get(k)) - ape(byModel[best.model].get(k)));
      return { model: r.model, best: best.model, n: d.length, meanDiff: mean(d), ci: bootstrapCI(d, mean), ...pick(wilcoxon(d)) };
    }) : [];
    // accuracy by group (e.g. cafeteria vs Ethiopian home meals)
    const groups = [...new Set(common.map(k => meals.get(k).group))];
    const byGroup = groups.length > 1 ? groups.map(g => ({ group: g, rows: rows.filter(r => r.included).map(r => {
      const ps = common.filter(k => meals.get(k).group === g).map(k => byModel[r.model].get(k));
      return { model: r.model, n: ps.length, mape: mean(ps.map(ape)), bias: mean(ps.map(p => (p.kcal - p.meal.kcal) / p.meal.kcal * 100)) };
    }) })) : [];
    out.conditions.push({ cond, label: COND_LABEL[cond], commonMeals: common.length, rows, best: best?.model, vsBest, byGroup });
  }

  // does adding a description help? same model, same meals, photo vs photo + description
  out.contextEffect = models.map(model => {
    const a = new Map(first.filter(p => p.model === model && p.cond === 'photo').map(p => [p.key, p]));
    const b = new Map(first.filter(p => p.model === model && p.cond === 'photo+text').map(p => [p.key, p]));
    const keys = [...a.keys()].filter(k => b.has(k));
    if (keys.length < 3) return null;
    const d = keys.map(k => ape(b.get(k)) - ape(a.get(k)));
    return { model, n: keys.length, photoMAPE: mean(keys.map(k => ape(a.get(k)))), withTextMAPE: mean(keys.map(k => ape(b.get(k)))), meanDiff: mean(d), ci: bootstrapCI(d, mean), ...pick(wilcoxon(d)) };
  }).filter(Boolean);

  // reliability: how often a call succeeded (rate limits excluded; they are a quota, not a failure)
  out.reliability = models.map(model => {
    const a = attempts.filter(x => x.model === model && x.kind !== 'limit' && x.promptVersion === PROMPT_VERSION);
    const ok = a.filter(x => x.kind === 'ok').length;
    return { model, calls: a.length, ok, successRate: a.length ? ok / a.length : NaN, busy: a.filter(x => x.kind === 'busy').length, other: a.filter(x => !['ok', 'busy'].includes(x.kind)).length };
  });
  return out;
}
const pick = w => ({ W: w.W, z: w.z, p: w.p });

// ---------- report ----------
const f0 = v => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '–');
const f1 = v => (Number.isFinite(v) ? v.toFixed(1) : '–');
const fp = v => (!Number.isFinite(v) ? '–' : v < 0.001 ? '<0.001' : v.toFixed(3));
const pct = v => (Number.isFinite(v) ? (v * 100).toFixed(0) + '%' : '–');
const sgn = v => (Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) : '–');
const ci = c => (c && Number.isFinite(c[0]) ? `[${c[0].toFixed(1)}, ${c[1].toFixed(1)}]` : '');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SHADES = ['#111', '#555', '#8a8a8a', '#bbb', '#2b2b2b', '#707070'];

function barChart(res) {
  const conds = res.conditions, models = res.models;
  const W = 760, H = 300, L = 48, B = 46, T = 16, gw = (W - L - 10) / conds.length, bw = Math.min(34, (gw - 24) / models.length);
  const max = Math.max(10, ...conds.flatMap(c => c.rows.filter(r => r.included).map(r => r.mapeCI[1] || r.mape))) * 1.1;
  const y = v => T + (H - T - B) * (1 - v / max);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean absolute percentage error by model and condition">`;
  for (let t = 0; t <= max; t += max > 80 ? 20 : 10) s += `<line x1="${L}" x2="${W - 10}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="tick">${t}%</text>`;
  conds.forEach((c, gi) => {
    const x0 = L + gi * gw + (gw - bw * models.length) / 2;
    models.forEach((m, mi) => {
      const r = c.rows.find(r => r.model === m);
      if (!r || !r.included || !Number.isFinite(r.mape)) return;
      const x = x0 + mi * bw;
      s += `<rect x="${x + 2}" y="${y(r.mape)}" width="${bw - 4}" height="${y(0) - y(r.mape)}" fill="${SHADES[mi % SHADES.length]}"><title>${esc(m)}: ${f1(r.mape)}% ${ci(r.mapeCI)}</title></rect>`;
      if (Number.isFinite(r.mapeCI[0])) s += `<line x1="${x + bw / 2}" x2="${x + bw / 2}" y1="${y(r.mapeCI[0])}" y2="${y(r.mapeCI[1])}" class="whisker"/><line x1="${x + bw / 2 - 5}" x2="${x + bw / 2 + 5}" y1="${y(r.mapeCI[1])}" y2="${y(r.mapeCI[1])}" class="whisker"/><line x1="${x + bw / 2 - 5}" x2="${x + bw / 2 + 5}" y1="${y(r.mapeCI[0])}" y2="${y(r.mapeCI[0])}" class="whisker"/>`;
    });
    s += `<text x="${L + gi * gw + gw / 2}" y="${H - B + 20}" text-anchor="middle" class="label">${esc(c.label)}</text><text x="${L + gi * gw + gw / 2}" y="${H - B + 36}" text-anchor="middle" class="tick">n = ${c.commonMeals} meals</text>`;
  });
  return s + '</svg>' + legend(models);
}
const legend = models => `<div class="legend">${models.map((m, i) => `<span><i style="background:${SHADES[i % SHADES.length]}"></i>${esc(m)}</span>`).join('')}</div>`;

function scatter(r, max) {
  const S = 230, P = 34, sc = v => P + (S - P - 8) * Math.min(v, max) / max;
  let s = `<svg viewBox="0 0 ${S} ${S}" class="scatter" role="img" aria-label="Predicted vs true calories for ${esc(r.model)}">`;
  s += `<polygon points="${sc(0)},${S - sc(0)} ${sc(max)},${S - sc(max * 1.2)} ${sc(max)},${S - sc(max * 0.8)}" class="band"/>`;
  s += `<line x1="${sc(0)}" y1="${S - sc(0)}" x2="${sc(max)}" y2="${S - sc(max)}" class="diag"/>`;
  s += `<line x1="${P}" y1="${S - P}" x2="${S - 8}" y2="${S - P}" class="axis"/><line x1="${P}" y1="${S - P}" x2="${P}" y2="8" class="axis"/>`;
  s += `<text x="${S / 2}" y="${S - 6}" text-anchor="middle" class="tick">true kcal</text><text x="10" y="${S / 2}" text-anchor="middle" class="tick" transform="rotate(-90 10 ${S / 2})">AI kcal</text>`;
  s += `<text x="${P}" y="${S - P + 12}" class="tick">0</text><text x="${S - 8}" y="${S - P + 12}" text-anchor="end" class="tick">${f0(max)}</text>`;
  for (const p of r.points) s += `<circle cx="${sc(p.true)}" cy="${S - sc(p.pred)}" r="2.6"><title>${esc(p.id)}: true ${f0(p.true)}, AI ${f0(p.pred)}</title></circle>`;
  return s + '</svg>';
}

function errorStrip(res) {
  const rows = res.conditions.flatMap(c => c.rows.filter(r => r.included).map(r => ({ ...r, label: `${r.model} · ${c.label}` })));
  const W = 760, RH = 22, L = 300, H = rows.length * RH + 40, lim = 100, x = v => L + (W - L - 16) * (Math.max(-lim, Math.min(lim, v)) + lim) / (2 * lim);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Signed percentage error per meal">`;
  for (const t of [-100, -50, -20, 0, 20, 50, 100]) s += `<line x1="${x(t)}" x2="${x(t)}" y1="10" y2="${H - 26}" class="${t === 0 ? 'diag' : 'grid'}"/><text x="${x(t)}" y="${H - 10}" text-anchor="middle" class="tick">${t > 0 ? '+' : ''}${t}%</text>`;
  rows.forEach((r, i) => {
    const cy = 20 + i * RH;
    s += `<text x="${L - 10}" y="${cy + 4}" text-anchor="end" class="label">${esc(r.label)}</text>`;
    for (const p of r.points) s += `<circle cx="${x((p.pred - p.true) / p.true * 100)}" cy="${cy}" r="2.4" class="dot"/>`;
    const med = median(r.points.map(p => (p.pred - p.true) / p.true * 100));
    s += `<line x1="${x(med)}" x2="${x(med)}" y1="${cy - 8}" y2="${cy + 8}" class="median"/>`;
  });
  return s + '</svg>';
}

export function renderHTML(res, { sets }) {
  const rowsTable = c => `<table><thead><tr><th>Model</th><th>n</th><th>MAPE (95% CI)</th><th>Median APE</th><th>MAE kcal</th><th>Bias</th><th>Within ±20%</th><th>r</th><th>Protein / carbs / fat MAE (g)</th><th>Weight error</th><th>Repeat CV</th><th>Latency median / p90</th></tr></thead><tbody>
    ${c.rows.map(r => `<tr class="${r.included ? '' : 'muted'}${r.model === c.best ? ' best' : ''}"><td>${esc(r.model)}${r.model === c.best ? ' ★' : ''}${r.included ? '' : ' <small>(too few answers, not compared)</small>'}</td><td>${r.n}</td><td><b>${f1(r.mape)}%</b> <small>${ci(r.mapeCI)}</small></td><td>${f1(r.medianApe)}%</td><td>${f0(r.mae)}</td><td>${sgn(r.bias)}%</td><td>${pct(r.within20)}</td><td>${Number.isFinite(r.r) ? r.r.toFixed(2) : '–'}</td><td>${f1(r.proteinMAE)} / ${f1(r.carbsMAE)} / ${f1(r.fatMAE)}</td><td>${Number.isFinite(r.massMAPE) ? f1(r.massMAPE) + '%' : '–'}</td><td>${r.repeatedMeals ? f1(r.consistencyCV) + '%' : '–'}</td><td>${f1(r.latencyMedian)} / ${f1(r.latencyP90)} s</td></tr>`).join('')}</tbody></table>`;
  const best = res.conditions.find(c => c.cond === 'photo') || res.conditions[0];
  const maxK = Math.max(500, ...res.conditions.flatMap(c => c.rows.flatMap(r => r.points.map(p => Math.max(p.true, p.pred))))) ;
  const capK = Math.ceil(quantile(res.conditions.flatMap(c => c.rows.flatMap(r => r.points.map(p => Math.max(p.true, p.pred)))), 0.98) / 100) * 100 || maxK;
  const headline = best?.rows.find(r => r.model === best.best);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ProFactor · How accurate is AI calorie estimation?</title>
<style>
:root{--fg:#111;--mut:#6b6b6b;--line:#e4e4e4;--bg:#fff}
*{box-sizing:border-box}body{font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;color:var(--fg);background:var(--bg);margin:0}
main{max-width:980px;margin:0 auto;padding:40px 22px 80px}h1{font-size:30px;line-height:1.2;margin:0 0 6px;letter-spacing:-.02em}h2{font-size:20px;margin:42px 0 8px;letter-spacing:-.01em}h3{font-size:15px;margin:22px 0 6px}
p,li{max-width:72ch}.sub{color:var(--mut);margin:0 0 24px}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:22px 0}
.kpi{border:1px solid var(--line);border-radius:14px;padding:14px 16px}.kpi b{display:block;font-size:26px;letter-spacing:-.02em}.kpi span{color:var(--mut);font-size:13px}
table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0 4px;display:block;overflow-x:auto}th,td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--line);white-space:nowrap}th{font-weight:600;color:var(--mut);font-size:12px}
tr.best td{background:#f5f5f5}tr.muted td{color:#aaa}small{color:var(--mut)}svg{width:100%;height:auto;font-family:inherit}
.grid{stroke:#eee}.axis{stroke:#999}.diag{stroke:#111;stroke-dasharray:3 3}.band{fill:#f0f0f0}.whisker{stroke:#000;stroke-width:1.2}.tick{font-size:10px;fill:#777}.label{font-size:12px;fill:#222}
circle{fill:#111;fill-opacity:.7}.dot{fill:#111;fill-opacity:.45}.median{stroke:#d00;stroke-width:2}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:#333;margin:4px 0 0 48px}.legend i{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.scatters{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}.scatters figure{margin:0;border:1px solid var(--line);border-radius:12px;padding:10px}.scatters figcaption{font-size:12px;font-weight:600;margin-bottom:4px}
.note{border-left:3px solid #111;padding:2px 0 2px 14px;color:#333}code{font-size:12.5px;background:#f4f4f4;padding:1px 5px;border-radius:5px}
</style></head><body><main>
<h1>How accurate is AI calorie estimation from a meal photo?</h1>
<p class="sub">An evaluation of the photo logging in ProFactor · ${res.meals} meals with weighed ground truth · ${res.models.length} models · generated ${res.generated.slice(0, 10)}</p>
${headline ? `<div class="kpis"><div class="kpi"><b>${f1(headline.mape)}%</b><span>mean calorie error, best model (photo only)</span></div><div class="kpi"><b>${pct(headline.within20)}</b><span>of meals within ±20% of the truth</span></div><div class="kpi"><b>${sgn(headline.bias)}%</b><span>average bias (negative means it underestimates)</span></div><div class="kpi"><b>${esc(best.best)}</b><span>most accurate model, ${esc(best.label.toLowerCase())}</span></div></div>` : ''}

<h2>Research questions</h2>
<ol><li><b>Accuracy.</b> How far are AI calorie and macro estimates from weighed ground truth?</li>
<li><b>Model choice.</b> Is the strongest available model measurably more accurate than the cheaper, faster ones the app falls back to?</li>
<li><b>Context.</b> Does adding a short description of the meal (what the user would type or say) reduce the error compared with the photo alone?</li>
<li><b>Bias.</b> Do models systematically over- or underestimate, and does accuracy differ between meal groups (e.g. cafeteria meals vs Ethiopian home cooking)?</li></ol>

<h2>Calorie error by model and input</h2>
<p>Mean absolute percentage error (MAPE, lower is better) with 95% bootstrap confidence intervals. Models are compared on exactly the same meals within each input condition.</p>
${barChart(res)}

${res.conditions.map(c => `<h3>${esc(c.label)}</h3>${rowsTable(c)}
${c.vsBest.length ? `<p><small>Compared with the most accurate model (${esc(c.best)}), on the same ${c.commonMeals} meals: ${c.vsBest.map(v => `${esc(v.model)} ${sgn(v.meanDiff)} pp ${ci(v.ci)}, Wilcoxon p ${fp(v.p).startsWith("<") ? "" : "= "}${fp(v.p)}`).join(' · ')}</small></p>` : ''}
${c.byGroup.length ? `<table><thead><tr><th>Group</th>${c.byGroup[0].rows.map(r => `<th>${esc(r.model)}</th>`).join('')}</tr></thead><tbody>${c.byGroup.map(g => `<tr><td>${esc(g.group)} <small>(n=${g.rows[0]?.n})</small></td>${g.rows.map(r => `<td>${f1(r.mape)}% <small>bias ${sgn(r.bias)}%</small></td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}`).join('')}

${res.contextEffect.length ? `<h2>Does a description help?</h2>
<p>Same model and same meals; negative change means the description reduced the error.</p>
<table><thead><tr><th>Model</th><th>n</th><th>Photo only</th><th>Photo + description</th><th>Change (95% CI)</th><th>Wilcoxon p</th></tr></thead><tbody>
${res.contextEffect.map(e => `<tr><td>${esc(e.model)}</td><td>${e.n}</td><td>${f1(e.photoMAPE)}%</td><td>${f1(e.withTextMAPE)}%</td><td><b>${sgn(e.meanDiff)} pp</b> <small>${ci(e.ci)}</small></td><td>${fp(e.p)}</td></tr>`).join('')}</tbody></table>` : ''}

<h2>Predicted vs true calories</h2>
<p>Each dot is one meal (${esc(best?.label || '')}). Dashed line: perfect estimate; grey band: within ±20%. Axes are capped at ${f0(capK)} kcal.</p>
<div class="scatters">${(best?.rows || []).filter(r => r.n).map(r => `<figure><figcaption>${esc(r.model)} · MAPE ${f1(r.mape)}%</figcaption>${scatter(r, capK)}</figure>`).join('')}</div>

<h2>Error distribution</h2>
<p>Signed error per meal (clipped at ±100%). Red tick: median. Points left of 0 are underestimates.</p>
${errorStrip(res)}

<h2>Reliability on the free tier</h2>
<table><thead><tr><th>Model</th><th>Calls</th><th>Succeeded</th><th>Overloaded</th><th>Other errors</th></tr></thead><tbody>
${res.reliability.map(r => `<tr><td>${esc(r.model)}</td><td>${r.calls}</td><td>${pct(r.successRate)}</td><td>${r.busy}</td><td>${r.other}</td></tr>`).join('')}</tbody></table>
<p><small>Rate-limit responses are excluded: they reflect the free quota, not the model. Overloaded calls were retried three times with backoff before counting as failed. This is why the app races models in production instead of waiting for one.</small></p>

<h2>Method</h2>
<ul>
<li><b>Data.</b> ${sets.map(s => `<code>${esc(s.name)}</code>: ${s.n} meals${s.about ? ` (${esc(s.about)})` : ''}`).join('; ')}. Ground truth is the weighed total of every component.</li>
<li><b>System under test.</b> The production prompt, response schema and post-processing from <code>lib/food-ai.js</code> (prompt version <code>${esc(res.promptVersion)}</code>), temperature 0.2. Each model is called on its own, with none of the app's fallbacks.</li>
<li><b>Conditions.</b> Photo only; photo plus a description naming the foods without amounts; description only.</li>
<li><b>Models.</b> ${res.models.map(m => `<code>${esc(m)}</code>${res.versions[m]?.length && res.versions[m][0] !== m ? ` (served as ${res.versions[m].map(esc).join(', ')})` : ''}`).join(', ')}.</li>
<li><b>Statistics.</b> MAPE and MAE with 2,000-sample percentile bootstrap CIs (seeded); paired differences tested with the two-sided Wilcoxon signed-rank test (normal approximation, tie-corrected). Repeat CV is the median coefficient of variation of the estimate when the same input is sent more than once.</li>
</ul>
<h2>Limitations</h2>
<ul><li>Public benchmark photos are overhead cafeteria shots with consistent lighting; phone photos at home are harder.</li>
<li>Models behind “latest” aliases and preview names change over time; the served version is recorded above.</li>
<li>Ground truth for self-collected meals depends on food-composition tables, which carry their own error (often ±10%).</li>
<li>Sample sizes are modest; read the confidence intervals, not just the point estimates.</li></ul>
<p class="note">Reproduce: <code>node study/fetch-nutrition5k.mjs</code> → <code>node study/run.mjs</code> → <code>node study/analyze.mjs</code>. Every model answer is cached in <code>study/results/cache/</code>.</p>
</main></body></html>`;
}

function renderMD(res) {
  const lines = [`# AI calorie estimation: results`, '', `${res.meals} meals · prompt version \`${res.promptVersion}\` · ${res.generated.slice(0, 10)}`, ''];
  for (const c of res.conditions) {
    lines.push(`## ${c.label} (n = ${c.commonMeals})`, '', '| Model | MAPE (95% CI) | Within ±20% | Bias | MAE kcal |', '|---|---|---|---|---|');
    for (const r of c.rows.filter(r => r.included)) lines.push(`| ${r.model}${r.model === c.best ? ' ★' : ''} | ${f1(r.mape)}% ${ci(r.mapeCI)} | ${pct(r.within20)} | ${sgn(r.bias)}% | ${f0(r.mae)} |`);
    lines.push('');
  }
  if (res.contextEffect.length) {
    lines.push('## Effect of adding a description', '', '| Model | Photo only | + description | Change (95% CI) | p |', '|---|---|---|---|---|');
    for (const e of res.contextEffect) lines.push(`| ${e.model} | ${f1(e.photoMAPE)}% | ${f1(e.withTextMAPE)}% | ${sgn(e.meanDiff)} pp ${ci(e.ci)} | ${fp(e.p)} |`);
  }
  return lines.join('\n') + '\n';
}

function main() {
  const version = arg('prompt-version', PROMPT_VERSION);
  const data = collect(version);
  if (!data.preds.length) throw new Error('No cached answers yet. Run: node study/run.mjs');
  const logFile = path.join(here, 'results', 'attempts.jsonl');
  const attempts = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const res = analyze(data, { attempts });
  const sets = [...new Set([...data.meals.values()].map(m => m.set))].map(name => {
    const about = fs.existsSync(path.join(here, 'data', name, 'ABOUT.txt')) ? fs.readFileSync(path.join(here, 'data', name, 'ABOUT.txt'), 'utf8').trim() : '';
    return { name, n: [...data.meals.values()].filter(m => m.set === name).length, about };
  });
  const outDir = path.join(here, 'results');
  fs.writeFileSync(path.join(outDir, 'report.html'), renderHTML(res, { sets }));
  fs.writeFileSync(path.join(outDir, 'summary.md'), renderMD(res));
  const slim = JSON.parse(JSON.stringify(res, (k, v) => (k === 'points' ? undefined : v)));
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(slim, null, 1));
  console.log(renderMD(res));
  console.log(`Report: ${path.join(outDir, 'report.html')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { try { main(); } catch (e) { console.error('Error:', e.message); process.exit(1); } }
