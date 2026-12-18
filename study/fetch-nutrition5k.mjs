#!/usr/bin/env node
// Downloads a reproducible sample of Nutrition5k (Thames et al., CVPR 2021; Google Research, CC BY 4.0):
// real cafeteria meals photographed from above, with every ingredient weighed.
//   node study/fetch-nutrition5k.mjs --n 60 --seed 7
// Sample is drawn from the official RGB test split, stratified by calories so small and large meals are both covered.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './lib/stats.mjs';
import { toCSV, MEAL_COLUMNS } from './lib/data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset';
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const N = Number(arg('n', 60)), SEED = Number(arg('seed', 7));
const out = path.join(here, 'data', 'nutrition5k');

const get = async (url, as = 'text') => {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${r.status} ${url}`); return as === 'text' ? r.text() : Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 2000)); }
  }
};

const testIds = new Set((await get(`${BASE}/dish_ids/splits/rgb_test_ids.txt`)).split(/\s+/).filter(Boolean));
const dishes = [];
for (const cafe of ['cafe1', 'cafe2']) {
  for (const line of (await get(`${BASE}/metadata/dish_metadata_${cafe}.csv`)).split('\n')) {
    const c = line.trim().split(',');
    if (c.length < 13 || !testIds.has(c[0])) continue;
    const ingr = [];
    for (let i = 6; i + 6 < c.length; i += 7) ingr.push({ name: c[i + 1], grams: Number(c[i + 2]) });
    const d = { id: c[0], kcal: Number(c[1]), mass: Number(c[2]), fat: Number(c[3]), carbs: Number(c[4]), protein: Number(c[5]), ingr };
    // skip near-empty plates and implausible labels (the dataset has a few)
    if (d.kcal >= 40 && d.mass >= 30 && d.kcal / d.mass < 9) dishes.push(d);
  }
}
dishes.sort((a, b) => a.kcal - b.kcal);
// stratified sample: split by calorie quartile, draw evenly from each
const rand = rng(SEED), q = 4, picked = [];
for (let s = 0; s < q; s++) {
  const stratum = dishes.slice(Math.floor(dishes.length * s / q), Math.floor(dishes.length * (s + 1) / q));
  for (let i = stratum.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [stratum[i], stratum[j]] = [stratum[j], stratum[i]]; }
  picked.push(...stratum.slice(0, Math.ceil(N / q) + 4)); // a few spares in case a photo is missing
}
fs.mkdirSync(path.join(out, 'photos'), { recursive: true });
const rows = [];
for (const s of [0, 1, 2, 3]) {
  const stratum = picked.slice(s * (Math.ceil(N / q) + 4), (s + 1) * (Math.ceil(N / q) + 4));
  let got = 0;
  for (const d of stratum) {
    if (got >= Math.ceil(N / q) || rows.length >= N) break;
    const file = path.join(out, 'photos', `${d.id}.png`);
    try { if (!fs.existsSync(file)) fs.writeFileSync(file, await get(`${BASE}/imagery/realsense_overhead/${d.id}/rgb.png`, 'buffer')); }
    catch { continue; }
    // the description names the foods (largest first) without amounts, like a user would
    const names = [...new Set(d.ingr.sort((a, b) => b.grams - a.grams).map(x => x.name).filter(Boolean))];
    rows.push({ id: d.id, photo: `photos/${d.id}.png`, description: names.join(', '), kcal: d.kcal.toFixed(1), protein: d.protein.toFixed(1), carbs: d.carbs.toFixed(1), fat: d.fat.toFixed(1), mass_g: d.mass.toFixed(0), group: 'cafeteria (Nutrition5k)', notes: '' });
    got++;
    process.stdout.write(`\r${rows.length}/${N} dishes`);
  }
}
fs.writeFileSync(path.join(out, 'meals.csv'), toCSV(MEAL_COLUMNS, rows));
fs.writeFileSync(path.join(out, 'ABOUT.txt'), `Nutrition5k test split, stratified sample of ${rows.length} dishes (seed ${SEED}); Thames et al., CVPR 2021, CC BY 4.0`);
console.log(`\nSaved ${rows.length} dishes to ${out}`);
