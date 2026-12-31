// ProFactor server: static PWA hosting, accounts, multi-device sync,
// friend challenges, food database proxy and optional AI meal estimates.
// No framework: Node's built-in http + sqlite.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { openDB } from './db.js';
import Anthropic from '@anthropic-ai/sdk';
import { loadVapid, sendPush, patiently, awayCues, awayTimers } from './push.js';
import { AI_PROMPT, AI_SYSTEM, GEM_SCHEMA, cleanAI } from './lib/food-ai.js';
import { applyHealth, dayNutrition } from './lib/health.js';
import { googleSteps } from './lib/ghealth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Settings can live in a .env file next to server.js (e.g. ANTHROPIC_API_KEY=...).
try { process.loadEnvFile(path.join(here, '.env')); } catch { }
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(here, 'data');
const PUBLIC = path.join(here, 'public');
const FDC_KEY = process.env.FDC_API_KEY || 'DEMO_KEY';
// several keys (GEMINI_API_KEY, GEMINI_API_KEY_2, _3 … or a comma list): when one hits its limit, the next is used
const GEMINI_KEYS = [...new Set([process.env.GEMINI_API_KEY, process.env.GOOGLE_API_KEY, ...Object.keys(process.env).filter(k => /^GEMINI_API_KEY_\d+$/.test(k)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(k => process.env[k])]
  .flatMap(v => String(v || '').split(',')).map(s => s.trim()).filter(Boolean))];
const GEMINI_KEY = GEMINI_KEYS[0] || '';
// strongest first; busy or unavailable models fall through to the next
const GEMINI_MODELS = (process.env.GEMINI_MODEL || 'gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash,gemini-flash-lite-latest,gemini-3.5-flash-lite').split(',').map(s => s.trim()).filter(Boolean);
const AI_PROVIDER = GEMINI_KEY ? 'gemini' : (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) ? 'anthropic' : null;
const AI_ENABLED = !!AI_PROVIDER;
const AI_MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const UA = 'ProFactor/1.0 (personal nutrition app)';

fs.mkdirSync(DATA_DIR, { recursive: true });
const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, display TEXT, pass TEXT NOT NULL, color TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created INTEGER);
CREATE TABLE IF NOT EXISTS userdata (user_id INTEGER PRIMARY KEY, data TEXT, version INTEGER DEFAULT 0, updated INTEGER);
CREATE TABLE IF NOT EXISTS summaries (user_id INTEGER, date TEXT, json TEXT, PRIMARY KEY(user_id, date));
CREATE TABLE IF NOT EXISTS challenges (id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT, type TEXT, start TEXT, end TEXT, goal REAL, description TEXT, creator INTEGER, created INTEGER);
CREATE TABLE IF NOT EXISTS members (challenge_id INTEGER, user_id INTEGER, joined INTEGER, PRIMARY KEY(challenge_id, user_id));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, challenge_id INTEGER, user_id INTEGER, kind TEXT, text TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS follows (follower INTEGER NOT NULL, followee INTEGER NOT NULL, created INTEGER, PRIMARY KEY(follower, followee));
CREATE TABLE IF NOT EXISTS likes (user_id INTEGER NOT NULL, target TEXT NOT NULL, created INTEGER, PRIMARY KEY(user_id, target));
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
`;
const TABLES = ['users', 'sessions', 'userdata', 'summaries', 'challenges', 'members', 'messages', 'follows', 'likes', 'push_subs', 'meta'];
const { db, remote: TURSO, flush: flushDB } = await openDB(path.join(DATA_DIR, 'profactor.db'), SCHEMA, { tables: TABLES });
// columns added after launch (ALTER runs once; on later starts it fails harmlessly because the column exists)
for (const sql of ['ALTER TABLE challenges ADD COLUMN repeat TEXT', 'ALTER TABLE challenges ADD COLUMN next_id INTEGER', 'ALTER TABLE users ADD COLUMN recovery TEXT', 'ALTER TABLE users ADD COLUMN reset TEXT', 'ALTER TABLE users ADD COLUMN reset_exp INTEGER', 'ALTER TABLE users ADD COLUMN google TEXT', 'CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google)', 'ALTER TABLE users ADD COLUMN health_key TEXT', 'CREATE UNIQUE INDEX IF NOT EXISTS users_health ON users(health_key)']) { try { db.exec(sql); } catch { } }

// ---------- helpers ----------
// Data from features that were removed (the habit tracker) is dropped whenever a user's data passes through sync.
const REMOVED_COLLECTIONS = ['habits', 'habitLog'];
function stripRemoved(d) { if (d && typeof d === 'object') for (const k of REMOVED_COLLECTIONS) delete d[k]; return d; }
const json = (res, status, body) => {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(s);
};
const readBody = (req, limit = 12e6) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Body too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); } });
  req.on('error', reject);
});
const hashPass = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
const checkPass = (pw, stored) => {
  if (!stored || !stored.includes(':')) return false; // Google-only account: no password set
  const [salt, h] = stored.split(':');
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const newToken = () => crypto.randomBytes(32).toString('base64url');
// Password recovery without email: a personal recovery code (shown once) or a 24-hour reset code from the admin.
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { const b = crypto.randomBytes(12); let c = ''; for (let i = 0; i < 12; i++) c += CODE_ABC[b[i] % CODE_ABC.length]; return c.match(/.{4}/g).join('-'); };
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const setRecovery = id => { const code = newCode(); db.prepare('UPDATE users SET recovery = ? WHERE id = ?').run(hashPass(normCode(code)), id); return code; };
// admins can make reset codes for friends: ADMIN_USERS=name1,name2, or else the first account made
const isAdmin = u => {
  const list = String(process.env.ADMIN_USERS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  if (list.length) return list.includes(String(u.username).toLowerCase());
  return db.prepare('SELECT MIN(id) AS id FROM users').get()?.id === u.id;
};

// ---------- Sign in with Google (OpenID Connect, no client secret needed) ----------
// The app sends people to Google; Google posts a signed ID token back to /api/auth/google.
// We check Google's signature, then hand the app a short-lived ticket it trades for a session.
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '255199760703-cj861rfi8d1a1ou0crg54bb0b7eh29is.apps.googleusercontent.com';
let googleKeys = { at: 0, keys: {} };
async function googleKey(kid) {
  if (process.env.GOOGLE_JWKS_FILE) { // tests only: a local key set instead of Google's
    const j = JSON.parse(fs.readFileSync(process.env.GOOGLE_JWKS_FILE, 'utf8'));
    return j.keys.find(k => k.kid === kid);
  }
  if (!googleKeys.keys[kid] || Date.now() - googleKeys.at > 6 * 36e5) {
    const j = await getJSON('https://www.googleapis.com/oauth2/v3/certs');
    googleKeys = { at: Date.now(), keys: Object.fromEntries((j.keys || []).map(k => [k.kid, k])) };
  }
  return googleKeys.keys[kid];
}
async function verifyGoogle(idToken) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Bad sign-in response from Google');
  const dec = x => JSON.parse(Buffer.from(x, 'base64url').toString('utf8'));
  const head = dec(parts[0]), body = dec(parts[1]);
  if (head.alg !== 'RS256') throw new Error('Unexpected Google token');
  const jwk = await googleKey(head.kid);
  if (!jwk) throw new Error('Unknown Google signing key');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  if (!ok) throw new Error('Google sign-in could not be verified');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(body.iss)) throw new Error('Token not from Google');
  if (body.aud !== GOOGLE_CLIENT_ID) throw new Error('Token was made for a different app');
  if (!(body.exp * 1000 > Date.now() - 60e3)) throw new Error('Google sign-in expired, try again');
  if (!body.sub) throw new Error('Google account missing');
  return body;
}
const gTickets = new Map(); // ticket -> { sub, email, name, nonce, exp }
// Steps from Google Health need a client secret, which signing in doesn't. Without one, the app doesn't offer them.
const gSteps = process.env.GOOGLE_CLIENT_SECRET ? googleSteps({
  id: GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET.trim(), meta: {
    get: k => db.prepare('SELECT value FROM meta WHERE key = ?').get(k)?.value || '',
    set: (k, v) => db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').run(k, v),
    del: k => db.prepare('DELETE FROM meta WHERE key = ?').run(k),
  },
}) : null;
const readForm = req => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > 64e3) { reject(Object.assign(new Error('Body too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')))));
  req.on('error', reject);
});
const redirect = (res, to) => { res.writeHead(303, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
const APK = 'https://github.com/Brooklss/ProFactor/releases/latest/download/ProFactor.apk';
/** A page that opens the Android app at this #hash. Useless to anyone else: finishing needs the secret the app kept (nonce). */
function toApp(res, hash) {
  const url = `intent://app/${hash.replace('#', '?')}#Intent;scheme=profactor;package=io.github.brooklss.profactor;end`.replace(/[^\w\-.~:/?#=&;%]/g, encodeURIComponent).replace(/&/g, '&amp;');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.end(`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ProFactor</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#000;color:#fff;font:16px system-ui,sans-serif}a{padding:16px 28px;border-radius:16px;background:#fff;color:#000;font-weight:700;text-decoration:none}</style>
<p>Almost done.</p><a id="go" href="${url}">Back to ProFactor</a><script>location.href = document.getElementById('go').href</script></html>`);
}
const suggestName = g => {
  const base = String(g.email || g.name || 'user').split('@')[0].toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 18) || 'user';
  let n = base.length >= 3 ? base : base + 'fit';
  for (let i = 0; db.prepare('SELECT 1 FROM users WHERE username = ?').get(n); i++) n = (base + (i + 2)).slice(0, 24);
  return n;
};
const COLORS = ['#ff6b4a', '#4a9dff', '#36c98e', '#b46bff', '#ffb020', '#ff4a8d', '#2ec4d6', '#8bc34a'];

const buckets = new Map();
function rateLimit(key, max, perMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, t: now };
  if (now - b.t > perMs) { b.n = 0; b.t = now; }
  b.n++; buckets.set(key, b);
  return b.n <= max;
}
const ipOf = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;

function auth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const row = db.prepare('SELECT u.id, u.username, u.display, u.color FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token);
  return row || null;
}
const publicUser = u => ({ id: u.id, username: u.username, display: u.display || u.username, color: u.color });

// ---------- food database proxy ----------
const cache = new Map();
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const v = await fn();
  cache.set(key, { v, t: Date.now() });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return v;
}
async function getJSON(url, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}
const round = (v, d = 2) => (v == null || !isFinite(v)) ? undefined : Math.round(v * 10 ** d) / 10 ** d;
const clean = o => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null || Number.isNaN(o[k])) delete o[k]; return o; };

const FDC_MAP = { 208: 'cal', 203: 'p', 205: 'c', 204: 'f', 291: 'fiber', 269: 'sugar', 539: 'addsugar', 606: 'satfat', 605: 'transfat', 645: 'mono', 646: 'poly', 601: 'chol', 307: 'sodium', 306: 'potassium', 301: 'calcium', 303: 'iron', 304: 'magnesium', 309: 'zinc', 320: 'vita', 401: 'vitc', 328: 'vitd', 418: 'b12', 417: 'folate', 430: 'vitk', 323: 'vite', 221: 'alcohol', 262: 'caffeine', 415: 'b6', 305: 'phosphorus', 404: 'thiamin', 405: 'riboflavin', 406: 'niacin', 317: 'selenium' };
function normFdc(f) {
  const n = {};
  for (const x of f.foodNutrients || []) {
    const num = Number(x.nutrientNumber);
    const k = FDC_MAP[num];
    let v = x.value;
    if (v == null) continue;
    if (num === 208 && x.unitName && x.unitName.toUpperCase() === 'KJ') v = v / 4.184;
    if (k && n[k] == null) n[k] = v;
    if ((num === 957 || num === 958) && n._atw == null && (x.unitName || '').toUpperCase() === 'KCAL') n._atw = v;
  }
  if (n.cal == null && n._atw != null) n.cal = n._atw;
  delete n._atw;
  if (n.cal == null && (n.p != null || n.c != null || n.f != null)) n.cal = (n.p || 0) * 4 + (n.c || 0) * 4 + (n.f || 0) * 9;
  if (n.cal == null) return null;
  for (const k of Object.keys(n)) n[k] = round(n[k], 3);
  const servings = [];
  if (f.servingSize && /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit || '')) {
    servings.push({ label: f.householdServingFullText ? `${f.householdServingFullText} (${round(f.servingSize, 1)} g)` : `1 serving (${round(f.servingSize, 1)} g)`, g: f.servingSize });
  }
  for (const m of f.foodMeasures || []) {
    if (m.gramWeight > 0 && m.disseminationText && m.disseminationText !== 'Quantity not specified') servings.push({ label: `${m.disseminationText} (${round(m.gramWeight, 1)} g)`, g: m.gramWeight });
    if (servings.length > 6) break;
  }
  const name = (f.description || '').replace(/\s+/g, ' ').trim();
  return clean({ key: `fdc:${f.fdcId}`, name: titleCase(name), brand: f.brandName || f.brandOwner || undefined, per100: n, servings, source: f.dataType === 'Branded' ? 'USDA Branded' : 'USDA', barcode: f.gtinUpc || undefined });
}
function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
function normOff(p) {
  const m = p.nutriments || {};
  const g = k => (m[k + '_100g'] != null && m[k + '_100g'] !== '') ? Number(m[k + '_100g']) : undefined;
  let cal = g('energy-kcal');
  if (cal == null && g('energy') != null) cal = g('energy') / 4.184;
  if (cal == null) return null;
  const mg = v => v == null ? undefined : v * 1000, ug = v => v == null ? undefined : v * 1e6;
  const per100 = clean({
    cal: round(cal, 2), p: round(g('proteins')), c: round(g('carbohydrates')), f: round(g('fat')), fiber: round(g('fiber')), sugar: round(g('sugars')), addsugar: round(g('added-sugars')),
    satfat: round(g('saturated-fat')), transfat: round(g('trans-fat')), mono: round(g('monounsaturated-fat')), poly: round(g('polyunsaturated-fat')),
    chol: round(mg(g('cholesterol'))), sodium: round(mg(g('sodium'))), potassium: round(mg(g('potassium'))), calcium: round(mg(g('calcium'))), iron: round(mg(g('iron'))),
    magnesium: round(mg(g('magnesium'))), zinc: round(mg(g('zinc'))), vitc: round(mg(g('vitamin-c'))), vitd: round(ug(g('vitamin-d'))), vita: round(ug(g('vitamin-a'))),
    b12: round(ug(g('vitamin-b12'))), alcohol: round(g('alcohol')), caffeine: round(mg(g('caffeine'))),
  });
  const servings = [];
  const sq = Number(p.serving_quantity);
  if (sq > 0) servings.push({ label: p.serving_size ? (/\d\s*(g|ml)\b/i.test(p.serving_size) ? p.serving_size : `${p.serving_size} (${round(sq, 1)} g)`) : `1 serving (${round(sq, 1)} g)`, g: sq });
  const qty = Number(p.product_quantity);
  if (qty > 0 && qty !== sq && qty < 5000) servings.push({ label: `1 package (${round(qty, 1)} g)`, g: qty });
  const brands = Array.isArray(p.brands) ? p.brands : String(p.brands || '').split(',');
  const brand = brands.map(b => String(b).replace(/^[a-z]{2}:/, '').trim()).filter(Boolean)[0];
  const name = p.product_name || p.product_name_en || p.generic_name;
  if (!name) return null;
  return clean({ key: `off:${p.code}`, name: String(name).trim(), brand, per100, servings, source: 'Open Food Facts', barcode: p.code });
}
const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,nutriments,serving_size,serving_quantity,product_quantity';

async function searchFoods(q) {
  const enc = encodeURIComponent(q);
  const [usda, off] = await Promise.allSettled([
    cached('fdc:' + q, 864e5, async () => {
      const d = await getJSON(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${FDC_KEY}&query=${enc}&dataType=Foundation,SR%20Legacy,Survey%20(FNDDS)&pageSize=25`);
      return (d.foods || []).map(normFdc).filter(Boolean);
    }),
    cached('off:' + q, 864e5, async () => {
      let hits;
      try {
        const d = await getJSON(`https://search.openfoodfacts.org/search?q=${enc}&page_size=30&fields=${OFF_FIELDS}`);
        hits = d.hits || [];
      } catch {
        const d = await getJSON(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc}&search_simple=1&action=process&json=1&page_size=30&fields=${OFF_FIELDS}`, 12000);
        hits = d.products || [];
      }
      return hits.map(normOff).filter(Boolean);
    }),
  ]);
  const a = usda.status === 'fulfilled' ? usda.value : [];
  const b = off.status === 'fulfilled' ? off.value : [];
  // Rank: prefer results whose name contains all query words, shorter names first.
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const score = f => {
    const n = (f.name + ' ' + (f.brand || '')).toLowerCase();
    let s = words.reduce((acc, w) => acc + (n.includes(w) ? 10 : 0), 0);
    if (n.startsWith(words[0] || '')) s += 5;
    s -= f.name.length / 20;
    if (f.source === 'USDA') s += 3;
    return s;
  };
  const seen = new Set();
  const all = [...a, ...b].filter(f => { const k = (f.name + '|' + (f.brand || '')).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  all.sort((x, y) => score(y) - score(x));
  return { results: all.slice(0, 40), errors: [usda, off].filter(r => r.status === 'rejected').map(r => String(r.reason?.message || r.reason)) };
}

async function lookupBarcode(code) {
  return cached('bc:' + code, 864e5, async () => {
    try {
      const d = await getJSON(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${OFF_FIELDS}`);
      if (d.product) { const f = normOff({ ...d.product, code }); if (f) return f; }
    } catch { /* fall through */ }
    try {
      const d = await getJSON(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${FDC_KEY}&query=${encodeURIComponent(code)}&dataType=Branded&pageSize=5`);
      const hit = (d.foods || []).find(f => (f.gtinUpc || '').replace(/^0+/, '') === code.replace(/^0+/, '')) || null;
      if (hit) return normFdc(hit);
    } catch { /* none */ }
    return null;
  });
}

// ---------- AI meal estimate ----------
let anthropic = null;
const AI_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items', 'notes'],
  properties: {
    notes: { type: 'string' },
    items: {
      type: 'array', items: {
        type: 'object', additionalProperties: false,
        required: ['name', 'grams', 'portion', 'cal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium', 'satfat'],
        properties: {
          name: { type: 'string' }, portion: { type: 'string' }, grams: { type: 'number' },
          cal: { type: 'number' }, p: { type: 'number' }, c: { type: 'number' }, f: { type: 'number' },
          fiber: { type: 'number' }, sugar: { type: 'number' }, sodium: { type: 'number' }, satfat: { type: 'number' },
        },
      },
    },
  },
};
/** Calls Gemini with a JSON response schema. Models go strongest first; if one hasn't answered after a few seconds the
 *  next one starts too, and the first good answer wins. A key that hits its limit hands over to the next key. */
const gemCool = new Map(); // 'keyIndex|model', 'keyIndex|*' or '*|model' -> time it can be tried again
const coolUntil = k => (gemCool.get(k) || 0) > Date.now();
const GEM_STAGGER = 5000; // head start each stronger model gets
const gemErr = (msg, status) => Object.assign(new Error(msg), { status });
async function geminiJSON({ parts, system, schema, temperature = 0.2, what = 'estimate' }) {
  const started = Date.now(), body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }],
    generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema } });
  const stop = new AbortController();
  // one model, trying each key in turn; resolves with the parsed JSON or rejects with an error carrying .kind
  const tryModel = async model => {
    let limited = false;
    for (const [ki, key] of GEMINI_KEYS.entries()) {
      if (coolUntil(ki + '|' + model) || coolUntil(ki + '|*')) { limited = true; continue; }
      let r;
      try { r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body,
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(45000)]) });
      } catch (e) { if (!stop.signal.aborted) gemCool.set('*|' + model, Date.now() + 3 * 6e4); throw Object.assign(gemErr('The AI took too long. Try again.', 504), { kind: 'busy' }); }
      const j = await r.json().catch(() => ({})), msg = j.error?.message || '';
      if (r.status === 429) { limited = true; gemCool.set(ki + '|' + model, Date.now() + (/per.?day|daily/i.test(msg) ? 3 * 36e5 : 6e4)); continue; }
      if ((r.status === 400 || r.status === 401 || r.status === 403) && /api key|permission|unauth|expired/i.test(msg)) { gemCool.set(ki + '|*', Date.now() + 36e5); console.warn(`Gemini key #${ki + 1} rejected`); continue; }
      if (r.status === 404) { gemCool.set('*|' + model, Date.now() + 36e5); throw Object.assign(gemErr(`Model ${model} unavailable`, 502), { kind: 'gone' }); }
      if (r.status === 503 || r.status === 500) { gemCool.set('*|' + model, Date.now() + 3 * 6e4); throw Object.assign(gemErr('Google’s free AI is busy right now. Try again in a minute.', 503), { kind: 'busy' }); }
      if (!r.ok) throw Object.assign(gemErr(`AI error: ${msg || r.status}`, 502), { kind: 'error' });
      const cand = j.candidates?.[0];
      if (!cand || cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw Object.assign(gemErr(`The AI declined to ${what} this.`, 422), { kind: 'declined' });
      const txt = (cand.content?.parts || []).map(x => x.text || '').join('');
      try { const out = JSON.parse(txt.replace(/^```(?:json)?|```$/g, '').trim()); console.log(`AI: ${model} (key #${ki + 1}) ${Date.now() - started}ms`); return out; }
      catch { throw Object.assign(gemErr('The AI reply could not be read. Try again.', 502), { kind: 'error' }); }
    }
    throw Object.assign(gemErr('Free AI limit reached for now. Try again in a minute (or tomorrow if the daily limit is used up).', 429), { kind: limited ? 'limit' : 'nokey' });
  };
  // models that were busy a moment ago go to the back instead of making everyone wait for them
  const models = [...GEMINI_MODELS.filter(m => !coolUntil('*|' + m)), ...GEMINI_MODELS.filter(m => coolUntil('*|' + m))];
  return new Promise((resolve, reject) => {
    const errs = [], pending = new Set(); let done = false, launched = 0, timer;
    // stronger models still thinking when a weaker one answered are busy: skip them for 2 minutes
    const finish = () => { done = true; clearTimeout(timer); for (const m of pending) gemCool.set('*|' + m, Date.now() + 2 * 6e4); stop.abort(); };
    const launch = () => {
      if (done || launched >= models.length) return;
      const model = models[launched++]; pending.add(model);
      tryModel(model).then(out => { pending.delete(model); if (!done) { finish(); resolve(out); } }, e => {
        pending.delete(model);
        if (done) return;
        if (e.kind === 'declined') { finish(); reject(e); return; }
        errs.push(e);
        if (errs.length === models.length) { finish(); const pick = errs.find(x => x.kind === 'busy') || errs.find(x => x.kind === 'limit') || errs[0]; reject(pick); return; }
        clearTimeout(timer); launch(); // failed fast: start the next one now
      });
      clearTimeout(timer); timer = setTimeout(launch, GEM_STAGGER);
    };
    launch();
  });
}
async function geminiEstimate({ text, image }) {
  const parts = [];
  if (image) {
    const m = /^data:(image\/(?:jpeg|png|webp|heic|heif));base64,(.+)$/.exec(image);
    if (!m) throw Object.assign(new Error('Unsupported image'), { status: 400 });
    parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
  }
  parts.push({ text: AI_PROMPT(text) });
  return cleanAI(await geminiJSON({ parts, system: AI_SYSTEM, schema: GEM_SCHEMA }));
}

// ---------- short coaching tips ----------
const TIPS_SYSTEM = 'You are a concise, encouraging nutrition and strength coach. Reply only with JSON.';
const TIPS_PROMPT = data => `Here is a summary of my last 14 days from my tracking app (JSON):
${String(data).slice(0, 5000)}
Give at most 3 short tips (each under 20 words) that are specific to these numbers and easy to act on this week.
For lifting, coach for muscle growth: enough hard sets per muscle each week, close to failure, adding reps or weight over time.
Cover the most important thing first. If something is going well, you may say so in one tip. No greetings, no emojis, no medical advice.`;
const TIPS_SCHEMA = { type: 'OBJECT', properties: { tips: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['tips'] };
const cleanTips = out => ({ tips: (Array.isArray(out?.tips) ? out.tips : []).map(t => String(t).trim().slice(0, 200)).filter(Boolean).slice(0, 3) });
async function aiTips(data) {
  if (AI_PROVIDER === 'gemini') return cleanTips(await geminiJSON({ parts: [{ text: TIPS_PROMPT(data) }], system: TIPS_SYSTEM, schema: TIPS_SCHEMA, temperature: 0.4, what: 'answer' }));
  if (!anthropic) anthropic = new Anthropic();
  const resp = await anthropic.beta.messages.create({
    model: AI_MODEL, max_tokens: 2000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object', properties: { tips: { type: 'array', items: { type: 'string' } } }, required: ['tips'], additionalProperties: false } } },
    system: TIPS_SYSTEM, messages: [{ role: 'user', content: TIPS_PROMPT(data) }],
  });
  if (resp.stop_reason === 'refusal') throw Object.assign(new Error('The AI declined to answer.'), { status: 422 });
  const block = resp.content.find(b => b.type === 'text');
  return cleanTips(block ? JSON.parse(block.text) : {});
}
// ---------- small AI extras: weekly review + workout builder ----------
async function aiJSON({ system, prompt, gem, cl, temperature = 0.4 }) {
  if (AI_PROVIDER === 'gemini') return geminiJSON({ parts: [{ text: prompt }], system, schema: gem, temperature, what: 'answer' });
  if (!anthropic) anthropic = new Anthropic();
  const resp = await anthropic.beta.messages.create({
    model: AI_MODEL, max_tokens: 3000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: cl } },
    system, messages: [{ role: 'user', content: prompt }],
  });
  if (resp.stop_reason === 'refusal') throw Object.assign(new Error('The AI declined to answer.'), { status: 422 });
  const block = resp.content.find(b => b.type === 'text');
  return block ? JSON.parse(block.text) : {};
}
const REVIEW_PROMPT = data => `Here is my last 7 days from my tracking app compared with the week before (JSON):
${String(data).slice(0, 5000)}
Write exactly 3 short lines, each under 22 words:
1) how my eating went (calories, protein, consistency) with the numbers,
2) how my training went (workouts, volume, PRs, cardio),
3) the single most useful focus for next week.
Write numbers as digits with units (e.g. 8,220 kg, 2,050 kcal, 140 g). If nothing was logged in an area, say so in a few words and move on.
Plain, specific and encouraging. No greetings, no emojis, no medical advice.`;
async function aiReview(data) {
  const out = await aiJSON({ system: TIPS_SYSTEM, prompt: REVIEW_PROMPT(data),
    gem: { type: 'OBJECT', properties: { lines: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['lines'] },
    cl: { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' } } }, required: ['lines'], additionalProperties: false } });
  return { lines: (Array.isArray(out?.lines) ? out.lines : []).map(t => String(t).trim().slice(0, 220)).filter(Boolean).slice(0, 3) };
}
const WORKOUT_SYSTEM = 'You are an experienced strength coach who writes safe, efficient single workouts. Reply only with JSON.';
const WORKOUT_PROMPT = b => `Build one gym workout.
Request: ${String(b.text || 'a balanced full-body workout').slice(0, 300)}
Time available: about ${Math.max(15, Math.min(120, Number(b.minutes) || 45))} minutes (allow ~2.5 minutes per working set including rest, plus 5 minutes to warm up).
Equipment available: ${String(b.equipment || 'full gym').slice(0, 100)}.
Level: ${String(b.level || 'intermediate').slice(0, 30)}.
${b.recent ? `Muscles trained hard in the last 2 days (avoid repeating heavy work on them unless asked): ${String(b.recent).slice(0, 200)}.` : ''}
Pick exercise names EXACTLY from this list whenever possible:
${(Array.isArray(b.names) ? b.names : []).slice(0, 400).map(n => String(n).slice(0, 60)).join('; ')}
Unless the request asks for strength, power or endurance, build it for muscle growth: 6–12 reps on compounds, 10–20 on isolation work, sets ending 1–3 reps before failure, 90–180 s rest on compounds and 60–90 s on isolation.
Order compound lifts first. Give 3–8 exercises. For each: sets (1–5), rep range lo–hi, rest in seconds (45–240). For timed holds, lo/hi are seconds.
Title: 2–4 words. Notes: one sentence on how to run it (e.g. supersets or pacing).`;
async function aiWorkout(b) {
  const ex = { n: 'string', sets: 'integer', lo: 'integer', hi: 'integer', rest: 'integer' };
  const out = await aiJSON({ system: WORKOUT_SYSTEM, prompt: WORKOUT_PROMPT(b), temperature: 0.6,
    gem: { type: 'OBJECT', properties: { title: { type: 'STRING' }, notes: { type: 'STRING' }, ex: { type: 'ARRAY', items: { type: 'OBJECT', properties: Object.fromEntries(Object.entries(ex).map(([k, t]) => [k, { type: t.toUpperCase() }])), required: Object.keys(ex) } } }, required: ['title', 'ex'] },
    cl: { type: 'object', properties: { title: { type: 'string' }, notes: { type: 'string' }, ex: { type: 'array', items: { type: 'object', properties: Object.fromEntries(Object.entries(ex).map(([k, t]) => [k, { type: t }])), required: Object.keys(ex), additionalProperties: false } } }, required: ['title', 'notes', 'ex'], additionalProperties: false } });
  const int = (v, a, z, d) => Math.max(a, Math.min(z, Math.round(Number(v) || d)));
  const list = (Array.isArray(out?.ex) ? out.ex : []).slice(0, 10).map(e => {
    const lo = int(e.lo, 1, 300, 8), hi = Math.max(lo, int(e.hi, 1, 300, lo));
    return { n: String(e.n || '').trim().slice(0, 70), sets: int(e.sets, 1, 6, 3), lo, hi, rest: int(e.rest, 30, 300, 90) };
  }).filter(e => e.n);
  if (!list.length) throw Object.assign(new Error('The AI did not return a workout. Try again.'), { status: 502 });
  return { title: String(out.title || 'AI workout').slice(0, 40), notes: String(out.notes || '').slice(0, 200), ex: list };
}
const aiError = (res, e) => {
  if (e.status) return json(res, e.status, { error: e.message });
  if (AI_PROVIDER === 'anthropic' && e instanceof Anthropic.APIError) return json(res, 502, { error: `AI error: ${e.message}` });
  return json(res, 502, { error: e.name === 'TimeoutError' ? 'The AI took too long. Try again.' : 'Could not reach the AI. Try again.' });
};
async function aiEstimate(b) {
  if (AI_PROVIDER === 'gemini') return geminiEstimate(b);
  return cleanAI(await claudeEstimate(b));
}
async function claudeEstimate({ text, image }) {
  if (!anthropic) anthropic = new Anthropic();

  const content = [];
  if (image) {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(image);
    if (!m) throw Object.assign(new Error('Unsupported image'), { status: 400 });
    content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  content.push({ type: 'text', text: `Estimate the nutrition of this meal so it can be logged in a food diary.${text ? `\nThe user describes it as: """${String(text).slice(0, 2000)}"""` : ''}\nSplit it into separate food items. For each item give a realistic portion description, its weight in grams, and the TOTAL nutrition for that portion: calories (kcal), protein, carbs, fat, fiber, sugar, saturated fat (grams) and sodium (mg). Use typical restaurant/home portions when amounts are not stated. In notes, give one short sentence on your main assumptions.` });
  const resp = await anthropic.beta.messages.create({
    model: AI_MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: AI_SCHEMA } },
    system: 'You are a registered dietitian who estimates meal nutrition accurately from descriptions and photos, using USDA reference values.',
    messages: [{ role: 'user', content }],
  });
  if (resp.stop_reason === 'refusal') throw Object.assign(new Error('The AI declined to estimate this meal.'), { status: 422 });
  const block = resp.content.find(b => b.type === 'text');
  if (!block) throw Object.assign(new Error('No estimate returned'), { status: 502 });
  return JSON.parse(block.text);
}

// ---------- challenges ----------
const CHALLENGE_TYPES = {
  points: 'Points (all-round)', logging: 'Logging streak', protein: 'Protein target days', adherence: 'Calorie adherence days',
  weightloss: 'Weight loss %', weightgain: 'Weight gain %', steps: 'Total steps', water: 'Water goal days',
  lifts: 'Strength workouts', volume: 'Lifting volume (kg)', hiit: 'HIIT / cardio sessions', cardio: 'Cardio minutes', vo2: 'VO2 max gain',
};
const todayStr = () => new Date().toISOString().slice(0, 10);

function scoreMember(type, rows) {
  // rows: [{date, s}] sorted by date
  let score = 0, days = 0;
  const byType = {
    logging: s => s.logged ? 1 : 0,
    protein: s => s.logged && s.tP > 0 && s.p >= s.tP * 0.95 ? 1 : 0,
    adherence: s => s.logged && s.tCal > 0 && Math.abs(s.cal - s.tCal) <= s.tCal * 0.1 ? 1 : 0,
    steps: s => s.steps || 0,
    water: s => s.waterGoal > 0 && s.water >= s.waterGoal ? 1 : 0,
    lifts: s => s.lifts || 0,
    volume: s => s.liftVol || 0,
    hiit: s => s.sessions || 0,
    cardio: s => s.cardioMin || 0,
    points: s => (s.logged ? 2 : 0) + (s.logged && s.tP > 0 && s.p >= s.tP * 0.95 ? 2 : 0)
      + (s.logged && s.tCal > 0 && Math.abs(s.cal - s.tCal) <= s.tCal * 0.1 ? 2 : 0)
      + (s.waterGoal > 0 && s.water >= s.waterGoal ? 1 : 0) + ((s.steps || 0) >= (s.stepGoal || 10000) ? 1 : 0) + Math.min(2, (s.sessions || 0) + (s.lifts || 0)) * 3,
  };
  if (type === 'weightloss' || type === 'weightgain' || type === 'vo2') {
    const key = type === 'vo2' ? 'vo2' : 'trend';
    const vals = rows.map(r => r.s[key]).filter(v => v > 0);
    if (vals.length < 2) return { score: 0, days: rows.filter(r => r.s.logged).length };
    const first = vals[0], last = vals[vals.length - 1];
    if (type === 'vo2') score = last - first;
    else score = (type === 'weightloss' ? first - last : last - first) / first * 100;
    return { score: Math.round(score * 100) / 100, days: rows.filter(r => r.s.logged).length };
  }
  const f = byType[type] || byType.points;
  for (const r of rows) { score += f(r.s); if (r.s.logged) days++; }
  return { score: Math.round(score), days };
}
function streakFor(userId) {
  const rows = db.prepare('SELECT date, json FROM summaries WHERE user_id = ? ORDER BY date DESC LIMIT 400').all(userId);
  const logged = new Set(rows.filter(r => JSON.parse(r.json).logged).map(r => r.date));
  let d = new Date(); let streak = 0;
  d.setUTCDate(d.getUTCDate() + 1); // a user ahead of UTC may already be on tomorrow
  for (let i = 0; i < 2 && !logged.has(d.toISOString().slice(0, 10)); i++) d.setUTCDate(d.getUTCDate() - 1);
  while (logged.has(d.toISOString().slice(0, 10))) { streak++; d.setUTCDate(d.getUTCDate() - 1); }
  return streak;
}
// Weekly challenges start again every Monday with the same people; last week's stays as history.
const mondayOf = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
const plusDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function rollWeekly() {
  const t = todayStr();
  for (const c of db.prepare("SELECT * FROM challenges WHERE repeat = 'week' AND next_id IS NULL AND end < ?").all(t)) {
    const start = mondayOf(t), end = plusDays(start, 6);
    const code = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
    const r = db.prepare('INSERT INTO challenges (code, name, type, start, end, goal, description, creator, created, repeat) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(code, c.name, c.type, start, end, c.goal, c.description, c.creator, Date.now(), 'week');
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE challenges SET next_id = ? WHERE id = ?').run(id, c.id);
    const mem = db.prepare('SELECT user_id FROM members WHERE challenge_id = ?').all(c.id);
    for (const m of mem) db.prepare('INSERT OR IGNORE INTO members VALUES (?,?,?)').run(id, m.user_id, Date.now());
    const anyone = mem[0] && { id: mem[0].user_id };
    if (anyone) {
      const top = challengeView(c, anyone).board[0];
      const text = top && top.score > 0 ? `New week! Last week's winner: ${top.display} 🏆` : 'New week, new scores!';
      db.prepare('INSERT INTO messages (challenge_id, user_id, kind, text, created) VALUES (?,?,?,?,?)').run(id, c.creator, 'event', text, Date.now());
    }
  }
}
const latestInChain = c => { let x = c, n = 0; while (x?.next_id && n++ < 520) x = db.prepare('SELECT * FROM challenges WHERE id = ?').get(x.next_id) || x; return x; };

function challengeView(c, me) {
  const mem = db.prepare('SELECT u.id, u.username, u.display, u.color FROM members m JOIN users u ON u.id = m.user_id WHERE m.challenge_id = ?').all(c.id);
  // summaries only exist up to each person's own "today", so no need to clamp to the server's (UTC) date
  const board = mem.map(u => {
    const rows = db.prepare('SELECT date, json FROM summaries WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date').all(u.id, c.start, c.end).map(r => ({ date: r.date, s: JSON.parse(r.json) }));
    const { score, days } = scoreMember(c.type, rows);
    const last = rows[rows.length - 1];
    const upd = db.prepare('SELECT updated FROM userdata WHERE user_id = ?').get(u.id)?.updated || 0;
    return { ...publicUser(u), score, days, streak: streakFor(u.id), loggedToday: !!(last && last.date >= todayStr() && last.s.logged), synced: upd, following: isFollowing(me.id, u.id) };
  }).sort((a, b) => b.score - a.score);
  const msgs = db.prepare('SELECT m.id, m.kind, m.text, m.created, u.id AS uid, u.display, u.username, u.color FROM messages m JOIN users u ON u.id = m.user_id WHERE m.challenge_id = ? ORDER BY m.id DESC LIMIT 60').all(c.id)
    .map(m => ({ id: m.id, kind: m.kind, text: m.text, created: m.created, user: { id: m.uid, display: m.display || m.username, color: m.color } })).reverse();
  return { id: c.id, code: c.code, name: c.name, type: c.type, typeLabel: CHALLENGE_TYPES[c.type] || c.type, start: c.start, end: c.end, goal: c.goal, description: c.description, creator: c.creator, isCreator: c.creator === me.id, repeat: c.repeat || null, ended: !!c.next_id, board, messages: msgs };
}

// ---------- social: follows, profiles, shared workouts + routines ----------
const userData = id => { const r = db.prepare('SELECT data, updated FROM userdata WHERE user_id = ?').get(id); if (!r) return null; try { return Object.assign(JSON.parse(r.data), { _updated: r.updated }); } catch { return null; } };
const live = coll => Object.values(coll || {}).filter(x => x && !x.del);
const isFollowing = (a, b) => !!db.prepare('SELECT 1 FROM follows WHERE follower = ? AND followee = ?').get(a, b);
const counts = id => ({ followers: db.prepare('SELECT COUNT(*) n FROM follows WHERE followee = ?').get(id).n, followingCount: db.prepare('SELECT COUNT(*) n FROM follows WHERE follower = ?').get(id).n });
const sharesWorkouts = d => d?.settings?.shareWorkouts !== false;
const e1 = (w, r) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + r / 30)) : 0);
/** Workout cards for a user's recent lifts, with PR counts worked out from their full history. */
function workoutCards(d, sinceDate, limit = 30) {
  const lifts = live(d?.lifts).sort((a, b) => (a.start || 0) - (b.start || 0) || String(a.date).localeCompare(String(b.date)));
  const rec = new Map(), out = [];
  for (const l of lifts) {
    let prs = 0, vol = 0, sets = 0;
    const ex = [];
    for (const e of l.ex || []) {
      const work = (e.sets || []).filter(s => s.t !== 'w');
      const key = String(e.n || '').toLowerCase();
      const r = rec.get(key);
      let best = 0, top = 0, bestSet = null;
      for (const s of work) { const v = e1(s.w, s.r); if (v > best) { best = v; bestSet = s; } if ((s.w || 0) > top) top = s.w; vol += s.w > 0 && s.r > 0 ? s.w * s.r : 0; }
      sets += work.length;
      if (r) { if (best > r.best + 0.01) prs++; if (top > r.top + 0.01) prs++; }
      rec.set(key, { best: Math.max(r?.best || 0, best), top: Math.max(r?.top || 0, top) });
      ex.push({ n: e.n, sets: work.length, best: bestSet ? { w: bestSet.w || 0, r: bestSet.r || 0, sec: bestSet.sec || 0 } : null });
    }
    if (l.date >= sinceDate) out.push({ id: l.id, date: l.date, start: l.start || 0, end: l.end || 0, title: l.title || 'Workout', vol: Math.round(vol), sets, prs, ex });
  }
  return out.reverse().slice(0, limit);
}
/** Consecutive weeks (Mon–Sun, in the user's own time zone) with at least one workout; the current week counts once it has one. */
function gymWeeks(d) {
  const shift = (s, n) => { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const wk = s => { const t = new Date(s + 'T00:00:00Z'); return shift(s, -((t.getUTCDay() + 6) % 7)); };
  const have = new Set(live(d?.lifts).map(l => l.date).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || '')).map(wk));
  // a week with an injury in it can't break the run (same rule as streakWeeks in the app)
  const t = localNow(d).date, hurt = live(d?.injuries).filter(i => i.start);
  const paused = w => hurt.some(i => i.start <= shift(w, 6) && (i.end || t) >= w);
  const days = [...have].sort();
  let w = wk(t), cur = 0;
  if (!have.has(w)) w = shift(w, -7);
  while (days.length && w >= days[0] && (have.has(w) || paused(w))) { if (have.has(w)) cur++; w = shift(w, -7); }
  let best = 0, run = 0, prev = null;
  for (const x of days) {
    let next = prev && shift(prev, 7);
    while (next && next < x && paused(next)) next = shift(next, 7);
    run = next === x ? run + 1 : 1; best = Math.max(best, run); prev = x;
  }
  return { cur, best };
}
const likeInfo = (key, meId) => ({ likes: db.prepare('SELECT COUNT(*) n FROM likes WHERE target = ?').get(key).n, liked: !!db.prepare('SELECT 1 FROM likes WHERE target = ? AND user_id = ?').get(key, meId) });

/** Side-by-side numbers for the compare screen (no body weight or food details, only training + consistency). */
const BIG4 = { squat: ['squat (barbell)', 'front squat (barbell)'], bench: ['bench press (barbell)'], deadlift: ['deadlift (barbell)', 'sumo deadlift (barbell)', 'trap bar deadlift'], ohp: ['overhead press (barbell)'] };
function compareStats(id, d) {
  const now = localNow(d).date;
  const back = n => { const t = new Date(now + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); };
  const lifts = live(d?.lifts).filter(l => l.date);
  const vol = l => (l.ex || []).reduce((a, e) => a + (e.sets || []).filter(s => s.t !== 'w').reduce((b, s) => b + (s.w > 0 && s.r > 0 ? s.w * s.r : 0), 0), 0);
  const sets = l => (l.ex || []).reduce((a, e) => a + (e.sets || []).filter(s => s.t !== 'w').length, 0);
  const in30 = lifts.filter(l => l.date >= back(29)), in7 = lifts.filter(l => l.date >= back(6));
  const mins = in30.map(l => l.end && l.start && l.end - l.start > 6e4 ? (l.end - l.start) / 6e4 : 0).filter(Boolean);
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const a = back(i * 7 + 6), b = back(i * 7); weeks.push(Math.round(lifts.filter(l => l.date >= a && l.date <= b).reduce((x, l) => x + vol(l), 0))); }
  const ex = new Map();
  for (const l of lifts) for (const e of l.ex || []) {
    const k = String(e.n || '').toLowerCase(); if (!k) continue;
    const r = ex.get(k) || { n: e.n, count: 0, best: 0, set: null };
    r.count++;
    for (const s of (e.sets || []).filter(s => s.t !== 'w')) { const v = e1(s.w, s.r); if (v > r.best) { r.best = v; r.set = { w: s.w, r: s.r }; } }
    ex.set(k, r);
  }
  const big = {};
  for (const [k, names] of Object.entries(BIG4)) big[k] = Math.round(Math.max(0, ...names.map(n => ex.get(n)?.best || 0)) * 10) / 10;
  const logged30 = db.prepare('SELECT json FROM summaries WHERE user_id = ? AND date >= ?').all(id, back(29)).filter(r => JSON.parse(r.json).logged).length;
  const g = gymWeeks(d);
  return {
    month: { workouts: in30.length, volume: Math.round(in30.reduce((a, l) => a + vol(l), 0)), sets: in30.reduce((a, l) => a + sets(l), 0), avgMin: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : 0, week: in7.length, daysLogged: logged30 },
    streaks: { food: streakFor(id), gym: g.cur, gymBest: g.best },
    total: { workouts: lifts.length, prs: workoutCards(d, '0000', 100000).reduce((a, w) => a + w.prs, 0) },
    weeks, big, ex: Object.fromEntries([...ex].map(([k, v]) => [k, { n: v.n, count: v.count, best: Math.round(v.best * 10) / 10, set: v.set }])),
  };
}
async function socialRoutes(p, m, req, res, url, me) {
  if (p === '/api/users/search' && m === 'GET') {
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase().replace(/^@/, '');
    if (q.length < 2) return json(res, 200, { users: [] });
    const rows = db.prepare("SELECT id, username, display, color FROM users WHERE id != ? AND (lower(username) LIKE ? OR lower(display) LIKE ?) ORDER BY (lower(username) = ?) DESC, username LIMIT 15").all(me.id, `%${q}%`, `%${q}%`, q);
    return json(res, 200, { users: rows.map(u => ({ ...publicUser(u), following: isFollowing(me.id, u.id) })) });
  }
  const fm = /^\/api\/follow\/(\d+)$/.exec(p);
  if (fm && (m === 'POST' || m === 'DELETE')) {
    const id = Number(fm[1]);
    if (id === me.id || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return json(res, 400, { error: 'Can’t follow that user' });
    if (m === 'POST') {
      if (!rateLimit('follow:' + me.id, 60, 36e5)) return json(res, 429, { error: 'Slow down' });
      const r = db.prepare('INSERT OR IGNORE INTO follows VALUES (?,?,?)').run(me.id, id, Date.now());
      if (r.changes && once(`follow:${me.id}:${id}`, 7 * 864e5)) notify(id, 'follows', { title: 'New follower', body: `${nameOf(me)} (@${me.username}) started following you`, url: '/#friends' });
    }
    else db.prepare('DELETE FROM follows WHERE follower = ? AND followee = ?').run(me.id, id);
    return json(res, 200, { ok: true, following: m === 'POST', ...counts(id) });
  }
  if (p === '/api/social' && m === 'GET') {
    const map = sql => db.prepare(sql).all(me.id).map(u => ({ ...publicUser(u), following: isFollowing(me.id, u.id), followsYou: isFollowing(u.id, me.id) }));
    return json(res, 200, { ...counts(me.id),
      followingList: map('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee WHERE f.follower = ? ORDER BY f.created DESC'),
      followerList: map('SELECT u.* FROM follows f JOIN users u ON u.id = f.follower WHERE f.followee = ? ORDER BY f.created DESC') });
  }
  const pm = /^\/api\/profile\/(\d+)$/.exec(p);
  if (pm && m === 'GET') {
    const id = Number(pm[1]);
    const u = db.prepare('SELECT id, username, display, color FROM users WHERE id = ?').get(id);
    if (!u) return json(res, 404, { error: 'Not found' });
    const following = isFollowing(me.id, id), canSee = id === me.id || following;
    const d = canSee ? userData(id) : null;
    const showWorkouts = canSee && (id === me.id || sharesWorkouts(d));
    const all = showWorkouts ? live(d?.lifts) : [];
    return json(res, 200, { user: publicUser(u), ...counts(id), following, followsYou: isFollowing(id, me.id), canSee, private: canSee && !showWorkouts,
      stats: showWorkouts ? { workouts: all.length, streak: streakFor(id), gymWeeks: gymWeeks(d).cur, bestGymWeeks: gymWeeks(d).best } : null,
      workouts: showWorkouts ? workoutCards(d, '0000', 25) : [],
      routines: showWorkouts ? live(d?.routines).map(r => ({ id: r.id, name: r.name, notes: r.notes || '', ex: (r.ex || []).map(e => ({ n: e.n, sets: e.sets, lo: e.lo, hi: e.hi, rest: e.rest })) })) : [] });
  }
  if (p === '/api/friends/foods' && m === 'GET') {
    const ids = new Set([
      ...db.prepare('SELECT followee AS id FROM follows WHERE follower = ?').all(me.id),
      ...db.prepare('SELECT follower AS id FROM follows WHERE followee = ?').all(me.id),
      ...db.prepare('SELECT DISTINCT m2.user_id AS id FROM members m1 JOIN members m2 ON m1.challenge_id = m2.challenge_id WHERE m1.user_id = ?').all(me.id),
    ].map(r => r.id));
    ids.delete(me.id);
    const foods = [];
    for (const id of ids) {
      const u = db.prepare('SELECT id, username, display FROM users WHERE id = ?').get(id); if (!u) continue;
      const d = userData(id);
      for (const f of live(d?.foods)) {
        if (f.share === false || !f.name || !f.per100 || foods.length >= 500) continue;
        foods.push({ id: f.id, name: String(f.name).slice(0, 80), brand: String(f.brand || '').slice(0, 60), barcode: f.barcode, per100: f.per100, servings: Array.isArray(f.servings) ? f.servings.slice(0, 6) : [], byId: u.id, by: u.display || u.username });
      }
    }
    return json(res, 200, { foods });
  }
  const cmp = /^\/api\/compare\/(\d+)$/.exec(p);
  if (cmp && m === 'GET') {
    const id = Number(cmp[1]);
    const u = db.prepare('SELECT id, username, display, color FROM users WHERE id = ?').get(id);
    if (!u || id === me.id) return json(res, 404, { error: 'Not found' });
    if (!isFollowing(me.id, id)) return json(res, 403, { error: 'Follow them to compare' });
    const d = userData(id);
    if (!sharesWorkouts(d)) return json(res, 403, { error: `${u.display || u.username} keeps workouts private` });
    const mine = compareStats(me.id, userData(me.id)), theirs = compareStats(id, d);
    // only exercises you both do, most-trained first
    const both = Object.keys(mine.ex).filter(k => theirs.ex[k] && mine.ex[k].best > 0 && theirs.ex[k].best > 0)
      .sort((a, b) => (theirs.ex[b].count + mine.ex[b].count) - (theirs.ex[a].count + mine.ex[a].count)).slice(0, 10)
      .map(k => ({ n: mine.ex[k].n, me: mine.ex[k], them: theirs.ex[k] }));
    delete mine.ex; delete theirs.ex;
    return json(res, 200, { user: publicUser(u), me: mine, them: theirs, shared: both });
  }
  if (p === '/api/feed/like' && m === 'POST') {
    const b = await readBody(req);
    const key = String(b.key || '').slice(0, 120);
    if (!/^(lift|cardio|day):\d+:[\w.-]+$/.test(key)) return json(res, 400, { error: 'Bad target' });
    const owner = Number(key.split(':')[1]);
    const ok = owner === me.id || isFollowing(me.id, owner) || db.prepare('SELECT 1 FROM members m1 JOIN members m2 ON m1.challenge_id = m2.challenge_id WHERE m1.user_id = ? AND m2.user_id = ?').get(me.id, owner);
    if (!ok) return json(res, 403, { error: 'Follow them first' });
    if (b.on === false) db.prepare('DELETE FROM likes WHERE user_id = ? AND target = ?').run(me.id, key);
    else {
      const r = db.prepare('INSERT OR IGNORE INTO likes VALUES (?,?,?)').run(me.id, key, Date.now());
      const what = key.startsWith('lift') ? 'workout' : key.startsWith('cardio') ? 'cardio session' : 'day of eating';
      if (r.changes && owner !== me.id && once(`like:${me.id}:${key}`)) notify(owner, 'likes', { title: `${nameOf(me)} liked your ${what}`, body: 'Keep it up 🔥', url: '/#friends' });
    }
    return json(res, 200, likeInfo(key, me.id));
  }
  return null;
}

// ---------- push notifications ----------
const VAPID = loadVapid(DATA_DIR, {
  get: () => db.prepare("SELECT value FROM meta WHERE key = 'vapid'").get()?.value,
  set: v => db.prepare("INSERT OR REPLACE INTO meta VALUES ('vapid', ?)").run(v),
});
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const NOTIFY_DEFAULTS = { rest: true, likes: true, follows: true, prs: true, passed: true, weigh: '', log: '', workout: '', workoutDays: [] };
const notifyPrefs = d => ({ ...NOTIFY_DEFAULTS, ...(d?.settings?.notify || {}) });
const sentOnce = new Map(); // dedupe keys -> time
function once(key, ms = 864e5) {
  const now = Date.now();
  if (sentOnce.size > 5000) for (const [k, t] of sentOnce) if (now - t > 2 * 864e5) sentOnce.delete(k);
  if (sentOnce.has(key) && now - sentOnce.get(key) < ms) return false;
  sentOnce.set(key, now); return true;
}
/** Push to every device of a user, if they allow this kind. Dead subscriptions are removed. */
async function notify(userId, kind, msg, opts = {}) {
  const subs = db.prepare('SELECT * FROM push_subs WHERE user_id = ?').all(userId);
  if (!subs.length) return 0;
  if (kind !== 'test' && !notifyPrefs(opts.data || userData(userId))[kind]) return 0;
  let ok = 0;
  await Promise.all(subs.map(async s => {
    try {
      const st = await patiently(() => sendPush(VAPID, s, { tag: kind, url: '/#today', ...msg }, { ttl: opts.ttl ?? 86400, urgency: opts.urgency || 'normal', topic: opts.topic }), Date.now() - s.created < 6e5);
      if (st === 404 || st === 410) db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(s.endpoint);
      else if (st < 300) ok++;
      else console.warn('push', kind, st);
    } catch (e) { console.warn('push failed', e.message); }
  }));
  return ok;
}
const nameOf = u => u.display || u.username;

// Rests and interval timers: what is still to come for a user whose app is in the background, each sent on time.
// A newer one replaces the one before it, on the phone and on its way there.
const away = awayTimers((id, { title, body, url }) => notify(id, 'rest', { title, body, url, tag: 'rest' }, { ttl: 120, urgency: 'high', topic: 'rest' }));

/** Board scores for a challenge, to spot who got passed after a sync. */
function boardScores(c) {
  const mem = db.prepare('SELECT user_id FROM members WHERE challenge_id = ?').all(c.id).map(r => r.user_id);
  const out = new Map();
  for (const id of mem) {
    const rows = db.prepare('SELECT date, json FROM summaries WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date').all(id, c.start, c.end).map(r => ({ date: r.date, s: JSON.parse(r.json) }));
    out.set(id, scoreMember(c.type, rows).score);
  }
  return out;
}
function activeChallenges(userId) {
  const from = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  return db.prepare('SELECT c.* FROM challenges c JOIN members m ON m.challenge_id = c.id WHERE m.user_id = ? AND c.end >= ?').all(userId, from);
}
/** After a sync: tell people I just passed on a leaderboard, and my followers about fresh PRs. */
function afterSync(me, before, oldData, newData) {
  for (const c of activeChallenges(me.id)) {
    const was = before.get(c.id), now = boardScores(c);
    if (!was) continue;
    const mineWas = was.get(me.id) ?? 0, mineNow = now.get(me.id) ?? 0;
    for (const [other, sNow] of now) {
      if (other === me.id) continue;
      const sWas = was.get(other) ?? 0;
      if (sWas > mineWas && mineNow > sNow && once(`passed:${other}:${me.id}:${c.id}`))
        notify(other, 'passed', { title: `${nameOf(me)} passed you`, body: `You dropped behind in “${c.name}”. Time to catch up.`, url: '/#friends' });
    }
  }
  if (!sharesWorkouts(newData)) return;
  const oldIds = new Set(Object.keys(oldData?.lifts || {}));
  const since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const fresh = workoutCards(newData, since, 5).filter(w => w.prs > 0 && !oldIds.has(w.id));
  if (!fresh.length) return;
  const fans = db.prepare('SELECT follower FROM follows WHERE followee = ?').all(me.id).map(r => r.follower);
  for (const w of fresh) {
    if (!once(`pr:${me.id}:${w.id}`, 30 * 864e5)) continue;
    for (const f of fans) notify(f, 'prs', { title: `${nameOf(me)} hit ${w.prs} PR${w.prs > 1 ? 's' : ''} 🏆`, body: `${w.title}: ${w.ex.slice(0, 3).map(e => e.n).join(', ')}`, url: `/#friends` });
  }
}

// Reminders: checked every minute in each user's own time zone (settings.tz = getTimezoneOffset()).
function localNow(d) {
  const tz = Number(d?.settings?.tz) || 0;
  const t = new Date(Date.now() - tz * 60000);
  return { date: t.toISOString().slice(0, 10), hm: t.toISOString().slice(11, 16), dow: t.getUTCDay() };
}
async function reminderTick() {
  try { rollWeekly(); } catch (e) { console.warn('rollWeekly', e.message); }
  const users = db.prepare('SELECT DISTINCT user_id FROM push_subs').all().map(r => r.user_id);
  for (const id of users) {
    const d = userData(id); if (!d) continue;
    const n = notifyPrefs(d), now = localNow(d);
    const due = k => n[k] && n[k] === now.hm && once(`rem:${id}:${k}:${now.date}`);
    if (due('weigh') && !live(d.weights).some(w => w.date === now.date))
      notify(id, 'test', { title: 'Weigh-in', body: 'Step on the scale before breakfast and log it.', url: '/#progress', tag: 'weigh' }, { data: d });
    if (due('log') && !live(d.entries).some(e => e.date === now.date))
      notify(id, 'test', { title: 'Nothing logged today', body: 'Add what you ate so your coach can keep your targets right.', url: '/#diary', tag: 'log' }, { data: d });
    const days = Array.isArray(n.workoutDays) ? n.workoutDays : [];
    if ((days.length === 0 || days.includes(now.dow)) && due('workout') && !live(d.lifts).some(l => l.date === now.date)) {
      const prog = d.liftProgram;
      const next = prog?.name ? `Next up: ${prog.nextTitle || prog.name}.` : 'Your session is waiting.';
      notify(id, 'test', { title: 'Workout time 🏋️', body: next, url: '/#lift', tag: 'workout' }, { data: d });
    }
  }
}
setInterval(() => reminderTick().catch(e => console.warn('reminders', e.message)), 60000).unref();
// Render's free plan sleeps after 15 idle minutes. Visiting our own public address every
// 10 minutes counts as traffic, so the app stays awake (one service fits the 750 free hours).
if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_AWAKE !== 'off') {
  const pingUrl = process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '') + '/api/ping';
  setInterval(() => fetch(pingUrl, { signal: AbortSignal.timeout(15000) }).catch(() => { }), 10 * 60000).unref();
}

async function pushRoutes(p, m, req, res, me) {
  if (p === '/api/push/subscribe' && m === 'POST') {
    const b = await readBody(req, 8e3);
    let host = '';
    try { const u = new URL(b.endpoint); if (u.protocol === 'https:') host = u.hostname; } catch { }
    if (!PUSH_HOSTS.test(host) || !b.keys?.p256dh || !b.keys?.auth) return json(res, 400, { error: 'Unsupported push service' });
    db.prepare('INSERT INTO push_subs VALUES (?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth')
      .run(String(b.endpoint).slice(0, 1000), me.id, String(b.keys.p256dh).slice(0, 200), String(b.keys.auth).slice(0, 100), Date.now());
    return json(res, 200, { ok: true, devices: db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id = ?').get(me.id).n });
  }
  if (p === '/api/push/subscribe' && m === 'DELETE') {
    const b = await readBody(req, 8e3);
    db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').run(String(b.endpoint || ''), me.id);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/push/test' && m === 'POST') {
    if (!rateLimit('ptest:' + me.id, 10, 36e5)) return json(res, 429, { error: 'Slow down' });
    const n = await notify(me.id, 'test', { title: 'ProFactor', body: 'Notifications are working 🎉', tag: 'test' });
    return json(res, n ? 200 : 404, n ? { ok: true, sent: n } : { error: 'No device is subscribed yet' });
  }
  if (p === '/api/push/rest' && m === 'POST') {
    const cues = awayCues(await readBody(req, 4e4));
    away.set(me.id, cues);
    return json(res, 200, { ok: true, cues: cues.length });
  }
  if (p === '/api/push/rest' && m === 'DELETE') { away.clear(me.id); return json(res, 200, { ok: true }); }
  return null;
}


// ---------- Apple Health (an iOS Shortcut posts Health data; a second one reads today's food back) ----------
// The Shortcut can't sign in, so it carries a per-user "Health key" in the x-health-key header.
// It is separate from the login token (it sits inside a Shortcut) and can be replaced any time.
const newHealthKey = () => 'pfh_' + crypto.randomBytes(24).toString('base64url');
const setHealthKey = id => { const k = newHealthKey(); db.prepare('UPDATE users SET health_key = ? WHERE id = ?').run(k, id); return k; };
function healthUser(req) {
  const k = String(req.headers['x-health-key'] || '').trim();
  if (!/^pfh_[\w-]{20,}$/.test(k)) return null;
  return db.prepare('SELECT id, username FROM users WHERE health_key = ?').get(k) || null;
}
const healthLast = id => { try { return JSON.parse(db.prepare('SELECT value FROM meta WHERE key = ?').get('health:' + id)?.value || 'null'); } catch { return null; } };
const userDay = (d, offset = 0) => new Date(Date.now() - (Number(d?.settings?.tz) || 0) * 6e4 + offset * 864e5).toISOString().slice(0, 10);
const HEALTH_401 = 'Wrong or replaced Health key. Copy the current key from ProFactor › Settings › Apple Health into the Shortcut’s x-health-key header.';

async function healthRoutes(p, m, req, res, url) {
  if (p === '/api/health/import' && m === 'POST') {
    if (!rateLimit('hip:' + ipOf(req), 120, 36e5)) return json(res, 429, { error: 'Too many imports, try again in an hour' });
    const u = healthUser(req);
    if (!u) return json(res, 401, { error: HEALTH_401 });
    if (!rateLimit('hu:' + u.id, 60, 36e5)) return json(res, 429, { error: 'Too many imports, try again in an hour' });
    const body = await readBody(req, 5e6);
    // read and write with no await in between, so a phone's sync can't slip in and be overwritten
    const row = db.prepare('SELECT data, version FROM userdata WHERE user_id = ?').get(u.id);
    let data; try { data = row ? JSON.parse(row.data) : null; } catch { data = null; }
    data = data && typeof data === 'object' ? data : { v: 1 };
    const out = applyHealth(data, body);
    let version = row ? row.version : 0;
    if (out.changed) {
      version++;
      db.prepare('INSERT INTO userdata (user_id, data, version, updated) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated')
        .run(u.id, JSON.stringify(data), version, Date.now());
    }
    const last = { at: Date.now(), saved: out.counts, changed: out.changed, unchanged: out.unchanged, ignored: out.issues };
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)').run('health:' + u.id, JSON.stringify(last));
    const n = out.changed, msg = n ? `ProFactor: saved ${n} new or updated value${n === 1 ? '' : 's'}` : out.unchanged ? 'ProFactor: already up to date' : 'ProFactor: nothing to save';
    return json(res, 200, { ok: true, message: msg + (out.issues.length ? ` (${out.issues.length} skipped)` : ''), saved: out.counts, changed: out.changed, unchanged: out.unchanged, ignored: out.issues });
  }
  if (p === '/api/health/today' && m === 'GET') {
    if (!rateLimit('hrd:' + ipOf(req), 240, 36e5)) return json(res, 429, { error: 'Too many requests, try again later' });
    const u = healthUser(req);
    if (!u) return json(res, 401, { error: HEALTH_401 });
    const d = userData(u.id) || {};
    const q = String(url.searchParams.get('date') || '').trim().toLowerCase();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : q === 'yesterday' ? userDay(d, -1) : userDay(d);
    // noon of that day in the user's zone, for the Shortcut's Log Health Sample date
    const tz = Number(d.settings?.tz) || 0, off = `${tz > 0 ? '-' : '+'}${String(Math.floor(Math.abs(tz) / 60)).padStart(2, '0')}:${String(Math.abs(tz) % 60).padStart(2, '0')}`;
    return json(res, 200, { ...dayNutrition(d, date), logDate: `${date}T12:00:00${off}` });
  }
  return null;
}

// ---------- routes ----------
async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/ping') return json(res, 200, { ok: true, up: Math.round(process.uptime()) });
  if (p === '/api/config') return json(res, 200, { ai: AI_ENABLED, aiKeys: GEMINI_KEYS.length, googleClientId: GOOGLE_CLIENT_ID, googleSteps: !!gSteps, challengeTypes: CHALLENGE_TYPES, pushKey: VAPID.publicKey, version: (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7) });

  if (p === '/api/register' && m === 'POST') {
    if (!rateLimit('reg:' + ipOf(req), 10, 36e5)) return json(res, 429, { error: 'Too many attempts, try later' });
    const b = await readBody(req);
    const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,24}$/.test(username)) return json(res, 400, { error: 'Username: 3-24 letters, numbers, _ . -' });
    if (String(b.password || '').length < 6) return json(res, 400, { error: 'Password must be at least 6 characters' });
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return json(res, 409, { error: 'Username taken' });
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const r = db.prepare('INSERT INTO users (username, display, pass, color, created) VALUES (?,?,?,?,?)').run(username, String(b.display || username).slice(0, 40), hashPass(String(b.password)), color, Date.now());
    const token = newToken();
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, r.lastInsertRowid, Date.now());
    const recovery = setRecovery(Number(r.lastInsertRowid));
    return json(res, 200, { token, recovery, user: { id: Number(r.lastInsertRowid), username, display: b.display || username, color } });
  }
  if (p === '/api/login' && m === 'POST') {
    if (!rateLimit('login:' + ipOf(req), 20, 9e5)) return json(res, 429, { error: 'Too many attempts, try later' });
    const b = await readBody(req);
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(b.username || '').trim().toLowerCase());
    if (!u || !checkPass(String(b.password || ''), u.pass)) return json(res, 401, { error: 'Wrong username or password' });
    const token = newToken();
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, u.id, Date.now());
    return json(res, 200, { token, user: publicUser(u) });
  }

  if (p === '/api/reset' && m === 'POST') {
    const b = await readBody(req);
    const username = String(b.username || '').trim().toLowerCase();
    if (!rateLimit('reset:' + ipOf(req), 10, 9e5) || !rateLimit('resetu:' + username, 10, 36e5)) return json(res, 429, { error: 'Too many attempts, try again later' });
    if (String(b.password || '').length < 6) return json(res, 400, { error: 'New password must be at least 6 characters' });
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    const code = normCode(b.code);
    const byRecovery = u?.recovery && code && checkPass(code, u.recovery);
    const byReset = !byRecovery && u?.reset && u.reset_exp > Date.now() && code && checkPass(code, u.reset);
    if (!byRecovery && !byReset) return json(res, 401, { error: 'That username and code don’t match' });
    db.prepare('UPDATE users SET pass = ?, reset = NULL, reset_exp = NULL WHERE id = ?').run(hashPass(String(b.password)), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // sign out every other device
    const recovery = setRecovery(u.id); // codes work once: here is the next one
    const token = newToken();
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, u.id, Date.now());
    return json(res, 200, { token, recovery, user: publicUser(u) });
  }

  if (p === '/api/auth/google' && m === 'POST') {
    // Google posts the ID token (or, for steps, a code) here (response_mode=form_post), then we send the browser back to the app
    const f = await readForm(req), state = String(f.state || '').slice(0, 100);
    // the Android app signs in through the browser, so there the answer has to open the app again
    const back = hash => (state.startsWith('app.') ? toApp(res, hash) : redirect(res, '/' + hash));
    if (!rateLimit('gauth:' + ipOf(req), 30, 9e5)) return back('#gauth-error=' + encodeURIComponent('Too many attempts, try later'));
    if (f.error) return back('#gauth-error=' + encodeURIComponent(f.error === 'access_denied' ? 'Google sign-in was cancelled' : 'Google sign-in failed'));
    try {
      if (f.code && gSteps) return back(`#gauth=${gSteps.ticket(String(f.code), state)}&state=${encodeURIComponent(state)}`);
      const g = await verifyGoogle(f.id_token);
      const ticket = newToken();
      gTickets.set(ticket, { sub: String(g.sub), email: g.email || '', name: g.name || g.given_name || '', nonce: g.nonce || '', exp: Date.now() + 10 * 6e4 });
      for (const [k, v] of gTickets) if (v.exp < Date.now()) gTickets.delete(k);
      return back(`#gauth=${ticket}&state=${encodeURIComponent(state)}`);
    } catch (e) { return back('#gauth-error=' + encodeURIComponent(e.message)); }
  }
  if (p === '/api/auth/google/finish' && m === 'POST') {
    if (!rateLimit('gfin:' + ipOf(req), 30, 9e5)) return json(res, 429, { error: 'Too many attempts, try later' });
    const b = await readBody(req);
    const t = gTickets.get(String(b.ticket || ''));
    if (!t || t.exp < Date.now()) return json(res, 410, { error: 'Google sign-in timed out. Try again.' });
    if (!b.nonce || b.nonce !== t.nonce) return json(res, 400, { error: 'Google sign-in didn’t start on this device. Try again.' });
    const owner = db.prepare('SELECT * FROM users WHERE google = ?').get(t.sub);
    const session = u => { const token = newToken(); db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, u.id, Date.now()); return token; };
    const done = (u, extra = {}) => { gTickets.delete(String(b.ticket)); return json(res, 200, { token: session(u), user: publicUser(u), ...extra }); };
    if (b.mode === 'link') {
      const me = auth(req);
      if (!me) return json(res, 401, { error: 'Sign in first, then connect Google' });
      if (owner && owner.id !== me.id) return json(res, 409, { error: `That Google account is already connected to @${owner.username}` });
      db.prepare('UPDATE users SET google = ? WHERE id = ?').run(t.sub, me.id);
      gTickets.delete(String(b.ticket));
      return json(res, 200, { linked: true, email: t.email });
    }
    if (owner) return done(owner);
    if (b.mode === 'existing') {
      if (!rateLimit('login:' + ipOf(req), 20, 9e5)) return json(res, 429, { error: 'Too many attempts, try later' });
      const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(b.username || '').trim().toLowerCase().replace(/^@/, ''));
      if (!u || !checkPass(String(b.password || ''), u.pass)) return json(res, 401, { error: 'Wrong username or password' });
      if (u.google && u.google !== t.sub) return json(res, 409, { error: 'That account is connected to a different Google account' });
      db.prepare('UPDATE users SET google = ? WHERE id = ?').run(t.sub, u.id);
      return done(u, { linked: true });
    }
    if (b.mode === 'new') {
      if (!rateLimit('reg:' + ipOf(req), 10, 36e5)) return json(res, 429, { error: 'Too many attempts, try later' });
      const username = String(b.username || '').trim().toLowerCase();
      if (!/^[a-z0-9_.-]{3,24}$/.test(username)) return json(res, 400, { error: 'Username: 3-24 letters, numbers, _ . -' });
      if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return json(res, 409, { error: 'Username taken' });
      // a password is optional here: it lets them sign in without Google too
      const pw = String(b.password || '');
      if (pw && pw.length < 6) return json(res, 400, { error: 'Password must be at least 6 characters' });
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const r = db.prepare('INSERT INTO users (username, display, pass, color, created, google) VALUES (?,?,?,?,?,?)').run(username, String(b.display || t.name || username).slice(0, 40), pw ? hashPass(pw) : '', color, Date.now(), t.sub);
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid));
      return done(u, { recovery: setRecovery(u.id) });
    }
    // first time with this Google account: the app asks whether they already have a ProFactor account
    return json(res, 200, { needsAccount: true, name: t.name, email: t.email, suggested: suggestName(t) });
  }

  // Food database (public, cached)
  if (p === '/api/food/search' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    if (q.length < 2) return json(res, 200, { results: [] });
    if (!rateLimit('food:' + ipOf(req), 120, 6e4)) return json(res, 429, { error: 'Slow down' });
    return json(res, 200, await searchFoods(q.toLowerCase()));
  }
  const bc = /^\/api\/food\/barcode\/(\d{6,14})$/.exec(p);
  if (bc && m === 'GET') {
    const food = await lookupBarcode(bc[1]);
    return food ? json(res, 200, { food }) : json(res, 404, { error: 'Product not found' });
  }

  const hr = await healthRoutes(p, m, req, res, url);
  if (hr !== null) return hr;

  const me = auth(req);
  if (!me) return json(res, 401, { error: 'Sign in required' });

  if (p === '/api/health/key' && (m === 'GET' || m === 'POST')) {
    // GET shows the key (making one the first time); POST replaces it, so an old Shortcut stops working
    let key = m === 'GET' ? db.prepare('SELECT health_key FROM users WHERE id = ?').get(me.id)?.health_key : null;
    if (!key) key = setHealthKey(me.id);
    return json(res, 200, { key, last: healthLast(me.id) });
  }

  if (p === '/api/steps/google' && gSteps) {
    if (m !== 'DELETE' && !rateLimit('gsteps:' + me.id, 90, 36e5)) return json(res, 429, { error: 'Too many requests, try again later' });
    return json(res, ...await gSteps.route(me.id, m, url.searchParams.get('day') || '', m === 'POST' ? await readBody(req) : {}));
  }

  const pr = await pushRoutes(p, m, req, res, me);
  if (pr !== null) return pr;
  if (p === '/api/me' && m === 'GET') {
    const row = db.prepare('SELECT recovery, google, pass FROM users WHERE id = ?').get(me.id);
    return json(res, 200, { user: publicUser(me), hasRecovery: !!row?.recovery, admin: isAdmin(me), google: !!row?.google, hasPassword: String(row?.pass || '').includes(':') });
  }
  if (p === '/api/auth/google/unlink' && m === 'POST') {
    const row = db.prepare('SELECT pass FROM users WHERE id = ?').get(me.id);
    if (!String(row?.pass || '').includes(':')) return json(res, 400, { error: 'Tap “Set a password” first, or you’d have no way to sign in' });
    db.prepare('UPDATE users SET google = NULL WHERE id = ?').run(me.id);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/recovery' && m === 'POST') {
    if (!rateLimit('recov:' + me.id, 10, 36e5)) return json(res, 429, { error: 'Try again later' });
    return json(res, 200, { recovery: setRecovery(me.id) });
  }
  if (p === '/api/admin/reset' && m === 'POST') {
    if (!isAdmin(me)) return json(res, 403, { error: 'Only the app admin can do this' });
    const b = await readBody(req);
    const u = db.prepare('SELECT id, username, display FROM users WHERE username = ?').get(String(b.username || '').trim().toLowerCase().replace(/^@/, ''));
    if (!u) return json(res, 404, { error: 'No account with that username' });
    const code = newCode();
    db.prepare('UPDATE users SET reset = ?, reset_exp = ? WHERE id = ?').run(hashPass(normCode(code)), Date.now() + 864e5, u.id);
    return json(res, 200, { code, username: u.username, display: u.display || u.username });
  }
  if (p === '/api/me' && m === 'PATCH') {
    const b = await readBody(req);
    if (b.display) db.prepare('UPDATE users SET display = ? WHERE id = ?').run(String(b.display).slice(0, 40), me.id);
    if (b.color && /^#[0-9a-f]{6}$/i.test(b.color)) db.prepare('UPDATE users SET color = ? WHERE id = ?').run(b.color, me.id);
    if (b.newPassword) {
      if (String(b.newPassword).length < 6) return json(res, 400, { error: 'Password must be at least 6 characters' });
      db.prepare('UPDATE users SET pass = ? WHERE id = ?').run(hashPass(String(b.newPassword)), me.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(me.id, (req.headers.authorization || '').slice(7));
    }
    return json(res, 200, { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(me.id)) });
  }
  if (p === '/api/logout' && m === 'POST') {
    db.prepare('DELETE FROM sessions WHERE token = ?').run((req.headers.authorization || '').slice(7));
    return json(res, 200, { ok: true });
  }

  if (p === '/api/sync' && m === 'GET') {
    const row = db.prepare('SELECT data, version, updated FROM userdata WHERE user_id = ?').get(me.id);
    return json(res, 200, row ? { data: stripRemoved(JSON.parse(row.data)), version: row.version, updated: row.updated } : { data: null, version: 0 });
  }
  if (p === '/api/sync' && m === 'PUT') {
    const b = await readBody(req, 20e6);
    const row = db.prepare('SELECT version FROM userdata WHERE user_id = ?').get(me.id);
    const cur = row ? row.version : 0;
    if (Number(b.baseVersion) !== cur) {
      const full = db.prepare('SELECT data, version FROM userdata WHERE user_id = ?').get(me.id);
      return json(res, 409, { error: 'conflict', data: stripRemoved(JSON.parse(full.data)), version: full.version });
    }
    const version = cur + 1;
    stripRemoved(b.data);
    const oldData = userData(me.id);
    const before = new Map(activeChallenges(me.id).map(c => [c.id, boardScores(c)]));
    db.prepare('INSERT INTO userdata (user_id, data, version, updated) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated')
      .run(me.id, JSON.stringify(b.data), version, Date.now());
    if (b.summaries && typeof b.summaries === 'object') {
      const ins = db.prepare('INSERT INTO summaries (user_id, date, json) VALUES (?,?,?) ON CONFLICT(user_id, date) DO UPDATE SET json = excluded.json');
      for (const [date, s] of Object.entries(b.summaries)) if (/^\d{4}-\d{2}-\d{2}$/.test(date)) ins.run(me.id, date, JSON.stringify(s));
    }
    try { afterSync(me, before, oldData, b.data); } catch (e) { console.warn('afterSync', e.message); }
    return json(res, 200, { version });
  }

  if (p === '/api/ai/tips' && m === 'POST') {
    if (!AI_ENABLED) return json(res, 503, { error: 'AI is not set up on this server.' });
    if (!rateLimit('tips:' + me.id, 12, 36e5)) return json(res, 429, { error: 'Tip limit reached, try again later' });
    const b = await readBody(req);
    try { return json(res, 200, await aiTips(JSON.stringify(b.summary || {}))); }
    catch (e) {
      if (e.status) return json(res, e.status, { error: e.message });
      if (AI_PROVIDER === 'anthropic' && e instanceof Anthropic.APIError) return json(res, 502, { error: `AI error: ${e.message}` });
      return json(res, 502, { error: 'Could not reach the AI. Try again.' });
    }
  }
  if ((p === '/api/ai/review' || p === '/api/ai/workout') && m === 'POST') {
    if (!AI_ENABLED) return json(res, 503, { error: 'AI is not set up on this server.' });
    const review = p === '/api/ai/review';
    if (!rateLimit((review ? 'rev:' : 'wk:') + me.id, review ? 8 : 20, 36e5)) return json(res, 429, { error: 'AI limit reached, try again later' });
    const b = await readBody(req, 60e3);
    try { return json(res, 200, review ? await aiReview(JSON.stringify(b.summary || {})) : await aiWorkout(b)); }
    catch (e) { return aiError(res, e); }
  }
  if (p === '/api/ai/food' && m === 'POST') {
    if (!AI_ENABLED) return json(res, 503, { error: 'AI logging is not set up on this server (add GEMINI_API_KEY to .env).' });
    if (!rateLimit('ai:' + me.id, 40, 36e5)) return json(res, 429, { error: 'AI limit reached, try again later' });
    const b = await readBody(req);
    if (!b.text && !b.image) return json(res, 400, { error: 'Describe the meal or add a photo' });
    try { return json(res, 200, await aiEstimate(b)); }
    catch (e) {
      if (AI_PROVIDER === 'gemini') { if (e.status) return json(res, e.status, { error: e.message }); return json(res, 502, { error: e.name === 'TimeoutError' ? 'The AI took too long. Try again.' : 'Could not reach the AI. Try again.' }); }
      if (e instanceof Anthropic.AuthenticationError) return json(res, 503, { error: 'AI key on the server is invalid.' });
      if (e instanceof Anthropic.RateLimitError) return json(res, 429, { error: 'AI is busy, try again in a minute.' });
      if (e instanceof Anthropic.APIError) return json(res, 502, { error: `AI error: ${e.message}` });
      throw e;
    }
  }

  // Mini feed: recent activity of everyone you share a challenge with (from shared daily summaries only)
  const sr = await socialRoutes(p, m, req, res, url, me);
  if (sr !== null) return sr;
  if (p === '/api/feed' && m === 'GET') {
    const mates = db.prepare('SELECT DISTINCT m2.user_id AS id FROM members m1 JOIN members m2 ON m1.challenge_id = m2.challenge_id WHERE m1.user_id = ?').all(me.id).map(r => r.id);
    const follows = db.prepare('SELECT followee AS id FROM follows WHERE follower = ?').all(me.id).map(r => r.id);
    const ids = [...new Set([me.id, ...follows, ...mates])];
    const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
    const users = {}, items = [];
    const addUser = u => { users[u.id] = { id: u.id, display: u.display || u.username, username: u.username, color: u.color }; };
    for (const id of ids) {
      const u = db.prepare('SELECT id, username, display, color FROM users WHERE id = ?').get(id); if (!u) continue;
      addUser(u);
      const d = userData(id);
      const share = d && (id === me.id || sharesWorkouts(d));
      if (share) {
        for (const w of workoutCards(d, since, 20)) { const key = `lift:${id}:${w.id}`; items.push({ u: id, kind: 'lift', key, at: w.end || w.start || Date.parse(w.date + 'T18:00:00Z'), date: w.date, w, ...likeInfo(key, me.id) }); }
        for (const c of live(d.workouts).filter(c => c.date >= since)) { const key = `cardio:${id}:${c.id}`; items.push({ u: id, kind: 'cardio', key, at: c.u || Date.parse(c.date + 'T18:00:00Z'), date: c.date, c: { name: c.name || 'Cardio', minutes: c.minutes || 0, kcal: c.kcal || 0, hiit: c.kind === 'hiit', distance: c.distance || 0 }, ...likeInfo(key, me.id) }); }
      }
      const rows = db.prepare('SELECT date, json FROM summaries WHERE user_id = ? AND date >= ? ORDER BY date DESC').all(id, since);
      for (const r of rows) {
        const x = JSON.parse(r.json), at = Math.min(Date.parse(r.date + 'T21:00:00Z'), Date.now() - 36e5);
        if (!share) continue; // feed turned off: post nothing about this person
        const onCal = x.logged && x.tCal && Math.abs(x.cal - x.tCal) <= x.tCal * 0.1, onP = x.logged && x.tP && x.p >= x.tP * 0.95;
        if (onCal || onP) { const key = `day:${id}:${r.date}`; items.push({ u: id, date: r.date, at: at - 2, kind: 'nutrition', key, cal: onCal, p: onP, ...likeInfo(key, me.id) }); }
      }
    }
    const msgs = db.prepare(`SELECT msg.user_id, msg.kind, msg.text, msg.created, c.name AS cname, c.id AS cid FROM messages msg
      JOIN members mm ON mm.challenge_id = msg.challenge_id AND mm.user_id = ? JOIN challenges c ON c.id = msg.challenge_id
      WHERE msg.created > ? ORDER BY msg.created DESC LIMIT 30`).all(me.id, Date.now() - 14 * 864e5);
    for (const mg of msgs) {
      if (!users[mg.user_id]) { const u = db.prepare('SELECT id, username, display, color FROM users WHERE id = ?').get(mg.user_id); if (u) addUser(u); }
      items.push({ u: mg.user_id, at: mg.created, kind: mg.kind === 'event' ? 'event' : 'msg', cheer: mg.kind === 'cheer', text: mg.text, challenge: mg.cname, cid: mg.cid });
    }
    for (const f of db.prepare('SELECT f.follower, f.created, u.id, u.username, u.display, u.color FROM follows f JOIN users u ON u.id = f.follower WHERE f.followee = ? AND f.created > ? ORDER BY f.created DESC LIMIT 10').all(me.id, Date.now() - 14 * 864e5)) {
      if (!users[f.id]) addUser(f);
      items.push({ u: f.id, at: f.created, kind: 'follow', back: follows.includes(f.id) });
    }
    items.sort((a, b) => b.at - a.at);
    return json(res, 200, { me: me.id, users, items: items.slice(0, 60), friends: ids.length - 1, following: follows.length });
  }
  if (p === '/api/feed/cheer' && m === 'POST') {
    if (!rateLimit('msg:' + me.id, 60, 6e4)) return json(res, 429, { error: 'Slow down' });
    const b = await readBody(req);
    const shared = db.prepare('SELECT m1.challenge_id AS cid FROM members m1 JOIN members m2 ON m1.challenge_id = m2.challenge_id JOIN challenges c ON c.id = m1.challenge_id WHERE m1.user_id = ? AND m2.user_id = ? ORDER BY c.end DESC LIMIT 1').get(me.id, Number(b.to));
    if (!shared) return json(res, 404, { error: 'You don’t share a challenge with them' });
    const to = db.prepare('SELECT display, username FROM users WHERE id = ?').get(Number(b.to));
    const text = `👏 cheered ${to.display || to.username}${b.what ? ' for ' + String(b.what).slice(0, 80) : ''}`;
    db.prepare('INSERT INTO messages (challenge_id, user_id, kind, text, created) VALUES (?,?,?,?,?)').run(shared.cid, me.id, 'cheer', text, Date.now());
    return json(res, 200, { ok: true });
  }

  // Challenges
  if (p === '/api/challenges' && m === 'GET') {
    try { rollWeekly(); } catch (e) { console.warn('rollWeekly', e.message); }
    const list = db.prepare('SELECT c.* FROM challenges c JOIN members m ON m.challenge_id = c.id WHERE m.user_id = ? ORDER BY c.end DESC').all(me.id);
    return json(res, 200, { challenges: list.map(c => challengeView(c, me)) });
  }
  if (p === '/api/challenges' && m === 'POST') {
    const b = await readBody(req);
    if (!CHALLENGE_TYPES[b.type]) return json(res, 400, { error: 'Unknown challenge type' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.start) || !/^\d{4}-\d{2}-\d{2}$/.test(b.end) || b.end < b.start) return json(res, 400, { error: 'Check the dates' });
    const code = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
    const weekly = b.repeat === 'week';
    if (weekly) { b.start = mondayOf(b.start); b.end = plusDays(b.start, 6); }
    const r = db.prepare('INSERT INTO challenges (code, name, type, start, end, goal, description, creator, created, repeat) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(code, String(b.name || CHALLENGE_TYPES[b.type]).slice(0, 60), b.type, b.start, b.end, Number(b.goal) || null, String(b.description || '').slice(0, 300), me.id, Date.now(), weekly ? 'week' : null);
    db.prepare('INSERT INTO members VALUES (?,?,?)').run(r.lastInsertRowid, me.id, Date.now());
    return json(res, 200, { challenge: challengeView(db.prepare('SELECT * FROM challenges WHERE id = ?').get(r.lastInsertRowid), me) });
  }
  if (p === '/api/challenges/join' && m === 'POST') {
    const b = await readBody(req);
    const c0 = db.prepare('SELECT * FROM challenges WHERE code = ?').get(String(b.code || '').trim().toUpperCase());
    if (!c0) return json(res, 404, { error: 'No challenge with that code' });
    const c = latestInChain(c0);
    db.prepare('INSERT OR IGNORE INTO members VALUES (?,?,?)').run(c.id, me.id, Date.now());
    db.prepare('INSERT INTO messages (challenge_id, user_id, kind, text, created) VALUES (?,?,?,?,?)').run(c.id, me.id, 'event', 'joined the challenge', Date.now());
    return json(res, 200, { challenge: challengeView(c, me) });
  }
  const cm = /^\/api\/challenges\/(\d+)(?:\/(leave|messages))?$/.exec(p);
  if (cm) {
    const c = db.prepare('SELECT * FROM challenges WHERE id = ?').get(Number(cm[1]));
    const isMember = c && db.prepare('SELECT 1 FROM members WHERE challenge_id = ? AND user_id = ?').get(c.id, me.id);
    if (!c || !isMember) return json(res, 404, { error: 'Not found' });
    if (!cm[2] && m === 'GET') return json(res, 200, { challenge: challengeView(c, me) });
    if (!cm[2] && m === 'DELETE') {
      if (c.creator !== me.id) return json(res, 403, { error: 'Only the creator can delete' });
      db.prepare('DELETE FROM members WHERE challenge_id = ?').run(c.id);
      db.prepare('DELETE FROM messages WHERE challenge_id = ?').run(c.id);
      db.prepare('DELETE FROM challenges WHERE id = ?').run(c.id);
      return json(res, 200, { ok: true });
    }
    if (cm[2] === 'leave' && m === 'POST') {
      db.prepare('DELETE FROM members WHERE challenge_id = ? AND user_id = ?').run(c.id, me.id);
      return json(res, 200, { ok: true });
    }
    if (cm[2] === 'messages' && m === 'POST') {
      if (!rateLimit('msg:' + me.id, 60, 6e4)) return json(res, 429, { error: 'Slow down' });
      const b = await readBody(req);
      const text = String(b.text || '').trim().slice(0, 500);
      if (!text) return json(res, 400, { error: 'Empty message' });
      const kind = b.kind === 'cheer' ? 'cheer' : 'chat';
      db.prepare('INSERT INTO messages (challenge_id, user_id, kind, text, created) VALUES (?,?,?,?,?)').run(c.id, me.id, kind, text, Date.now());
      return json(res, 200, { challenge: challengeView(c, me) });
    }
  }
  return json(res, 404, { error: 'Not found' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const GZ = new Map(); // file -> { mtime, buf }: text files are gzipped once and kept in memory
const ZIPPABLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);
function serveFile(res, file, cacheCtl = 'no-cache', req = null) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    const head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cacheCtl, 'X-Content-Type-Options': 'nosniff', 'Vary': 'Accept-Encoding' };
    if (ZIPPABLE.has(ext) && /\bgzip\b/.test(req?.headers['accept-encoding'] || '')) {
      let c = GZ.get(file);
      if (!c || c.mtime !== st.mtimeMs) { c = { mtime: st.mtimeMs, buf: zlib.gzipSync(fs.readFileSync(file), { level: 9 }) }; GZ.set(file, c); }
      res.writeHead(200, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': c.buf.length });
      return res.end(c.buf);
    }
    res.writeHead(200, { ...head, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/android') return redirect(res, APK);
    if (url.pathname === '/privacy') return serveFile(res, path.join(PUBLIC, 'privacy.html'), 'no-cache', req);
    if (url.pathname === '/vendor/zxing.min.js') return serveFile(res, path.join(here, 'node_modules/@zxing/library/umd/index.min.js'), 'public, max-age=604800', req);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    // exercise drawings never change under the same address (js/art.js adds a version)
    serveFile(res, file, rel.startsWith('/ex/') ? 'public, max-age=31536000, immutable' : 'no-cache', req);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Server error' });
  }
});
// hosts stop the app with SIGTERM on deploys/restarts: send any pending writes to Turso first
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { Promise.race([flushDB(), new Promise(r => setTimeout(r, 8000))]).finally(() => process.exit(0)); });
server.listen(PORT, () => console.log(`ProFactor running on http://localhost:${PORT}  (AI meal logging: ${AI_ENABLED ? 'on via ' + AI_PROVIDER : 'off'}, database: ${TURSO ? 'local + Turso' : 'local'})`));
