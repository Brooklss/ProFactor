#!/usr/bin/env node
// Runs every (meal × model × condition × repeat) through Gemini with the app's exact prompt and caches each answer.
// Safe to stop and re-run: finished calls are never repeated, so free-tier limits just mean "resume later".
//
//   node study/run.mjs --sets nutrition5k,my-meals --models gemini-4-hydrogen,gemini-flash-lite-latest
//   node study/run.mjs --limit 10 --reps 2 --conditions photo,photo+text
//   node study/run.mjs --timeout 60 --retries 1   (give up on overloaded models sooner; failed calls are retried next run)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AI_PROMPT, AI_SYSTEM, GEM_SCHEMA, cleanAI } from '../lib/food-ai.js';
import { loadSet, imagePart } from './lib/data.mjs';
import { callGemini, loadKeys } from './lib/gemini.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(here, '..', '.env')); } catch { }

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const list = s => String(s).split(',').map(x => x.trim()).filter(Boolean);
export const DEFAULT_MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-lite-latest'];
export const CONDITIONS = ['photo', 'photo+text', 'text'];
// Changing the prompt or schema changes this, so old answers are not mixed with new ones.
export const PROMPT_VERSION = crypto.createHash('sha256').update(AI_SYSTEM + AI_PROMPT('{TEXT}') + AI_PROMPT('') + JSON.stringify(GEM_SCHEMA)).digest('hex').slice(0, 10);
export const cachePath = (set, model, cond, id, rep) => path.join(here, 'results', 'cache', PROMPT_VERSION, set, model, cond, `${id}.r${rep}.json`);

async function main() {
  const dataDir = path.join(here, 'data');
  const sets = list(arg('sets', fs.existsSync(dataDir) ? fs.readdirSync(dataDir).filter(d => fs.existsSync(path.join(dataDir, d, 'meals.csv'))).join(',') : ''));
  const models = list(arg('models', DEFAULT_MODELS.join(',')));
  const conditions = list(arg('conditions', CONDITIONS.join(',')));
  const reps = Number(arg('reps', 1)), limit = Number(arg('limit', Infinity)), gap = Number(arg('gap', 2500));
  const timeoutMs = Number(arg('timeout', 90)) * 1000, retries = Number(arg('retries', 3));
  for (const c of conditions) if (!CONDITIONS.includes(c)) throw new Error(`Unknown condition ${c}. Use: ${CONDITIONS.join(', ')}`);
  if (!sets.length) throw new Error('No data sets in study/data. Run: node study/fetch-nutrition5k.mjs (or add study/data/my-meals/meals.csv)');
  const keys = loadKeys();
  if (!keys.length) throw new Error('No GEMINI_API_KEY in .env');

  // build the job list; jobs are interleaved by meal so a partial run still covers every model evenly
  const jobs = [];
  for (const set of sets) {
    const meals = loadSet(path.join(dataDir, set)).slice(0, limit);
    for (let rep = 0; rep < reps; rep++) for (const meal of meals) for (const cond of conditions) for (const model of models) {
      if (cond !== 'text' && !meal.photo) continue;
      if (cond !== 'photo' && !meal.description) continue;
      jobs.push({ set, meal, cond, model, rep });
    }
  }
  const todo = jobs.filter(j => !fs.existsSync(cachePath(j.set, j.model, j.cond, j.meal.id, j.rep)));
  console.log(`Prompt version ${PROMPT_VERSION} · ${keys.length} key(s) · ${jobs.length} calls in total, ${jobs.length - todo.length} cached, ${todo.length} to run\n`);

  const cooldown = new Map(), exhausted = new Set(), log = path.join(here, 'results', 'attempts.jsonl');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  let done = 0, failed = 0;
  for (const j of todo) {
    if (exhausted.has(j.model)) continue;
    const parts = [];
    if (j.cond !== 'text') parts.push(imagePart(j.meal.photo));
    parts.push({ text: AI_PROMPT(j.cond === 'photo' ? '' : j.meal.description) });
    let res;
    for (;;) {
      res = await callGemini({ model: j.model, parts, keys, cooldown, timeoutMs, retries });
      if (res.kind !== 'limit') break;
      // every key is rate-limited for this model: wait if it's a per-minute limit, otherwise stop using the model
      const until = Math.min(...keys.map((_, ki) => cooldown.get(`${ki}|${j.model}`) || 0));
      if (until - Date.now() > 3 * 6e4) { exhausted.add(j.model); console.log(`  ${j.model}: daily limit reached on every key; re-run later to continue.`); break; }
      process.stdout.write(`  ${j.model}: rate-limited, waiting ${Math.ceil((until - Date.now()) / 1000)} s…\n`);
      await new Promise(r => setTimeout(r, Math.max(1000, until - Date.now() + 500)));
    }
    fs.appendFileSync(log, JSON.stringify({ at: new Date().toISOString(), set: j.set, id: j.meal.id, model: j.model, cond: j.cond, rep: j.rep, kind: res.kind, latencyMs: res.latencyMs, attempts: res.attempts, error: res.error, promptVersion: PROMPT_VERSION }) + '\n');
    const tag = `[${++done}/${todo.length}] ${j.model} · ${j.cond} · ${j.set}/${j.meal.id}`;
    if (res.ok) {
      const est = cleanAI(res.raw), kcal = est.items.reduce((a, b) => a + b.cal, 0);
      const file = cachePath(j.set, j.model, j.cond, j.meal.id, j.rep);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ set: j.set, id: j.meal.id, model: j.model, modelVersion: res.modelVersion, cond: j.cond, rep: j.rep, latencyMs: res.latencyMs, usage: res.usage, at: new Date().toISOString(), promptVersion: PROMPT_VERSION, estimate: est }, null, 1));
      console.log(`${tag}  ${Math.round(kcal)} kcal (true ${Math.round(j.meal.kcal)})  ${(res.latencyMs / 1000).toFixed(1)} s`);
    } else if (res.kind !== 'limit') { failed++; console.log(`${tag}  FAILED (${res.kind}): ${res.error}`); }
    if (gap) await new Promise(r => setTimeout(r, gap));
  }
  const left = jobs.filter(j => !fs.existsSync(cachePath(j.set, j.model, j.cond, j.meal.id, j.rep))).length;
  console.log(`\nDone. ${failed} failed this run, ${left} call(s) still missing${left ? ' (re-run to retry them)' : ''}. Next: node study/analyze.mjs`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error('Error:', e.message); process.exit(1); });
