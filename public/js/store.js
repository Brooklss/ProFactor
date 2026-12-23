// Local-first state with per-record timestamps, merged across devices via the server.
import { uid, debounce, today } from './util.js';

const KEY = 'pf:state:v1';
const AUTH = 'pf:auth';

// Keyed collections: each record carries `u` (updated ms) and optional `del` tombstone.
export const COLLECTIONS = ['entries', 'weights', 'bodyfat', 'measurements', 'water', 'steps', 'notes', 'foods', 'recipes',
  'savedMeals', 'workouts', 'vo2tests', 'checkins', 'dayflags', 'fasts', 'favorites', 'photosMeta', 'achievements',
  'lifts', 'routines', 'exercises', 'exphotos', 'health', 'waterEvents', 'injuries', 'blocks'];
// Collections that used to exist and are deleted wherever they're found (the habit tracker was removed).
const REMOVED = ['habits', 'habitLog'];
// Whole-object last-write-wins singletons.
export const SINGLETONS = ['profile', 'plan', 'settings', 'meals', 'program', 'recents', 'fastActive', 'liveLift', 'liftProgram'];

export function defaultState() {
  const s = { v: 1 };
  for (const c of COLLECTIONS) s[c] = {};
  s.profile = null;
  s.plan = null;
  s.settings = {
    u: 0, theme: 'dark', waterGoalMl: 2500, stepGoal: 10000, showMicros: true, weekStart: 1,
    sounds: true, voice: true, nutrientsPinned: ['fiber', 'sodium', 'sugar'],
  };
  s.meals = { u: 0, list: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] };
  s.program = null;
  s.recents = { u: 0, list: [] };
  s.fastActive = null;
  s.liveLift = null;
  s.liftProgram = null;
  return s;
}

let state = load();
const subs = new Set();
let version = 0; // bumps on each change (for memoization)

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (REMOVED.some(k => k in s)) {
        for (const k of REMOVED) delete s[k];
        for (const k of Object.keys(localStorage)) if (k.startsWith('pf:tier:') && k !== 'pf:tier:log' && k !== 'pf:tier:gym') localStorage.removeItem(k);
        localStorage.setItem(KEY, JSON.stringify(s));
      }
      return { ...defaultState(), ...s };
    }
  } catch (e) { console.warn('state load failed', e); }
  return defaultState();
}
const persist = debounce(() => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { console.error(e); window.dispatchEvent(new CustomEvent('pf:toast', { detail: 'Storage is full. Export a backup in Settings.' })); }
}, 150);

export const S = () => state;
export const ver = () => version;
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
function changed(local = true) {
  if (batching) { batchDirty = true; return; }
  version++;
  persist();
  for (const fn of subs) fn();
  if (local) { if (getAuth()) localStorage.setItem('pf:dirty', '1'); scheduleSync(); }
}

// ----- mutations -----
export function put(coll, id, rec) {
  state[coll][id] = { ...rec, u: Date.now() };
  delete state[coll][id].del;
  changed();
  return id;
}
export function add(coll, rec) { return put(coll, rec.id || uid(), { ...rec, id: rec.id }); }
export function patch(coll, id, fields) {
  const cur = state[coll][id];
  if (!cur) return;
  put(coll, id, { ...cur, ...fields });
}
export function del(coll, id) {
  if (!state[coll][id]) return;
  state[coll][id] = { del: true, u: Date.now() };
  changed();
}
export function setSingle(key, obj) {
  state[key] = obj == null ? null : { ...obj, u: Date.now() };
  // remember when a singleton was cleared so a sync can't bring the old value back
  state.cleared = { ...(state.cleared || {}), [key]: obj == null ? Date.now() : 0 };
  changed();
}
// Apply several mutations with a single notify.
let batching = 0, batchDirty = false;
export function batch(fn) {
  batching++;
  try { fn(); } finally { batching--; if (!batching && batchDirty) { batchDirty = false; changed(); } }
}

// Live (non-deleted) records of a collection.
export function list(coll) { return Object.entries(state[coll] || {}).filter(([, r]) => !r.del).map(([id, r]) => ({ ...r, id })); }
export function get(coll, id) { const r = state[coll]?.[id]; return r && !r.del ? { ...r, id } : null; }

export function replaceAll(newState) {
  state = { ...defaultState(), ...newState };
  changed();
}
export function resetAll() {
  state = defaultState();
  localStorage.removeItem(KEY);
  changed(false);
}

// ----- merge -----
export function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  const out = { ...defaultState() };
  for (const c of COLLECTIONS) {
    const A = a[c] || {}, B = b[c] || {};
    const m = { ...A };
    for (const [id, rb] of Object.entries(B)) {
      const ra = m[id];
      if (!ra || (rb.u || 0) > (ra.u || 0)) m[id] = rb;
    }
    out[c] = m;
  }
  out.cleared = {};
  for (const k of SINGLETONS) {
    const x = a[k], y = b[k];
    const tx = x ? (x.u || 0) : (a.cleared?.[k] || 0), ty = y ? (y.u || 0) : (b.cleared?.[k] || 0);
    const pick = ty > tx ? 'b' : 'a';
    out[k] = (pick === 'b' ? y : x) ?? null;
    if (out[k] == null) out.cleared[k] = Math.max(tx, ty);
  }
  out.v = 1;
  return out;
}

// ----- auth + server sync -----
export function getAuth() { try { return JSON.parse(localStorage.getItem(AUTH)); } catch { return null; } }
export function setAuth(a) { if (a) localStorage.setItem(AUTH, JSON.stringify(a)); else localStorage.removeItem(AUTH); changed(false); }

export async function apiFetch(path, opts = {}) {
  const a = getAuth();
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (a?.token) headers.Authorization = `Bearer ${a.token}`;
  const r = await fetch(path, { ...opts, headers, body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body });
  let data = null;
  try { data = await r.json(); } catch { }
  if (r.status === 401 && a?.token && !path.includes('/login')) { setAuth(null); }
  if (!r.ok) { const e = new Error(data?.error || `Request failed (${r.status})`); e.status = r.status; e.data = data; throw e; }
  return data;
}

export const syncStatus = { state: 'idle', at: 0, error: null };
let syncing = false, again = false;
let summariesFn = null;
export function setSummariesProvider(fn) { summariesFn = fn; }

export async function sync() {
  const a = getAuth();
  if (!a?.token) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { syncStatus.state = 'offline'; return; }
  syncing = true; syncStatus.state = 'syncing';
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const remote = await apiFetch('/api/sync');
      const merged = merge(state, remote.data);
      const before = JSON.stringify(state);
      state = merged;
      if (JSON.stringify(state) !== before) { version++; persist(); for (const fn of subs) fn(); }
      try {
        const res = await apiFetch('/api/sync', { method: 'PUT', body: { data: state, baseVersion: remote.version, summaries: summariesFn ? summariesFn() : {} } });
        localStorage.setItem('pf:syncver', String(res.version));
        break;
      } catch (e) { if (e.status !== 409) throw e; }
    }
    syncStatus.state = 'ok'; syncStatus.at = Date.now(); syncStatus.error = null;
    if (!localStorage.getItem('pf:owner') && a.user?.id) localStorage.setItem('pf:owner', String(a.user.id));
    localStorage.removeItem('pf:dirty');
  } catch (e) {
    // a network failure (no signal, server unreachable) just waits for the next chance; real errors are shown
    if (!navigator.onLine || e instanceof TypeError) { syncStatus.state = 'offline'; syncStatus.error = null; }
    else { syncStatus.state = 'error'; syncStatus.error = e.message; }
  } finally {
    syncing = false;
    if (again) { again = false; setTimeout(sync, 500); }
  }
}
const scheduleSync = debounce(() => sync(), 2500);
/** True when there are local changes the server hasn't received yet. */
export const hasUnsynced = () => !!getAuth() && localStorage.getItem('pf:dirty') === '1';
export { scheduleSync };

// ----- recents helper -----
export function pushRecent(food) {
  const lst = (state.recents?.list || []).filter(f => f.key !== food.key);
  lst.unshift(food);
  state.recents = { list: lst.slice(0, 60), u: Date.now() };
  changed();
}

export function exportJSON() {
  return JSON.stringify({ app: 'ProFactor', exported: new Date().toISOString(), state }, null, 1);
}
export const isOnboarded = () => !!(state.profile && state.plan);
export const todayKey = today;
