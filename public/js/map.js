// The street map under a route. Reads free OpenStreetMap vector tiles (openfreemap.org: no key, no account)
// and draws the streets, water and parks in the app's own colours, so it stays sharp at any size.
import { fitView, tilesFor, toPx, pieces } from './geo.js';

const HOST = 'https://tiles.openfreemap.org/', SRC_KEY = 'pf:mapsrc', CACHE = 'pf-map', KEEP = 200;
export const MAP_CREDIT = '© OpenMapTiles  Data from OpenStreetMap';

const DARK = { land: '#0f0f11', green: '#141b16', water: '#16262f', rail: '#26262b', tiny: '#232328', small: '#33333a', mid: '#3e3e46', main: '#4a4a53', big: '#595964', label: '#96969e', route: '#30d158', dot: '#fff', ring: '#0f0f11' };
const LIGHT = { land: '#e9e9ed', green: '#dae5d8', water: '#bfdcee', rail: '#d6d6dc', tiny: '#f2f2f5', small: '#fff', mid: '#fff', main: '#fff', big: '#fff', label: '#77777f', route: '#1fa34a', dot: '#000', ring: '#fff' };
// drawn bottom to top; the number is the line width in px at street zoom
const LAYERS = [['green'], ['water'], ['river', 1.6], ['rail', 1], ['tiny', 0.7], ['small', 1.3], ['mid', 2], ['main', 2.7], ['big', 3.6]];
const ROADS = { motorway: 'big', trunk: 'big', primary: 'main', secondary: 'main', tertiary: 'mid', minor: 'small', busway: 'small', service: 'tiny', track: 'tiny', path: 'tiny' };
const PLACES = { city: 0, town: 1, village: 2, suburb: 3, borough: 3, quarter: 4, neighbourhood: 5, hamlet: 5 };

function layerFor(name, type, a) {
  const tunnel = a.brunnel === 'tunnel';
  if (name === 'transportation' && type === 2) return a.class === 'rail' || a.class === 'transit' ? (tunnel ? null : 'rail') : a.class === 'path' && tunnel ? null : ROADS[a.class];
  if (name === 'water' && type === 3) return tunnel ? null : 'water';
  if (name === 'waterway' && type === 2) return tunnel ? null : 'river';
  if (name === 'landcover' && type === 3) return a.class === 'grass' || a.class === 'wood' ? 'green' : null;
  return null;
}

/** Read a Mapbox vector tile (protobuf) into one drawable path per map layer, plus place names. */
export function decodeTile(buf, newPath = () => new Path2D()) {
  const b = new Uint8Array(buf), text = new TextDecoder(), out = { extent: 4096, paths: {}, places: [] };
  let i = 0;
  const num = () => { let r = 0, m = 1, x; do { x = b[i++]; r += (x & 127) * m; m *= 128; } while (x > 127); return r; };
  const zig = n => (n >> 1) ^ -(n & 1);
  // calls fn(field, end) for blocks of bytes and fn(field, value) for plain numbers
  const each = (end, fn) => {
    while (i < end) {
      const t = num(), wire = t & 7;
      if (wire === 0) fn(t >> 3, num());
      else if (wire === 2) { const n = num(), to = i + n; fn(t >> 3, to); i = to; }
      else if (wire === 5) i += 4; else if (wire === 1) i += 8; else throw new Error('Not a map tile');
    }
  };
  each(b.length, (f, end) => {
    if (f !== 3) return;
    let name = ''; const keys = [], vals = [], feats = [];
    each(end, (g, e) => {
      if (g === 1) name = text.decode(b.subarray(i, e));
      else if (g === 2) feats.push([i, e]);
      else if (g === 3) keys.push(text.decode(b.subarray(i, e)));
      else if (g === 4) { let v = null; each(e, (h, x) => { v = h === 1 ? text.decode(b.subarray(i, x)) : h > 3 ? x : null; }); vals.push(v); }
      else if (g === 5) out.extent = e;
    });
    if (!['transportation', 'water', 'waterway', 'landcover', 'place'].includes(name)) return;
    for (const [s, e] of feats) {
      let type = 0, geo = null; const a = {};
      i = s;
      each(e, (g, x) => { if (g === 2) while (i < x) { const k = keys[num()]; a[k] = vals[num()]; } else if (g === 3) type = x; else if (g === 4) geo = [i, x]; });
      if (!geo) continue;
      i = geo[0];
      if (name === 'place') {
        if (type === 1 && PLACES[a.class] != null) { num(); out.places.push({ x: zig(num()), y: zig(num()), name: a['name:en'] || a['name:latin'] || a.name, order: PLACES[a.class] * 100 + (Number(a.rank) || 50) }); }
        continue;
      }
      const layer = layerFor(name, type, a); if (!layer) continue;
      const p = out.paths[layer] || (out.paths[layer] = newPath());
      let x = 0, y = 0;
      while (i < geo[1]) {
        const c = num(), cmd = c & 7;
        if (cmd === 7) { p.closePath(); continue; }
        for (let n = c >> 3; n > 0; n--) { x += zig(num()); y += zig(num()); if (cmd === 1) p.moveTo(x, y); else p.lineTo(x, y); }
      }
    }
  });
  return out;
}

// ---------- fetching ----------
async function get(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try { return await fetch(url, { signal: c.signal, credentials: 'omit' }); } finally { clearTimeout(t); }
}
let source = null;
/** The current tile address. The map is rebuilt every week under a new one, so it is looked up once a day. */
function tileUrl() {
  if (source) return source;
  source = (async () => {
    try { const s = JSON.parse(localStorage.getItem(SRC_KEY)); if (s && Date.now() - s.t < 864e5) return s.u; } catch { }
    const u = (await (await get(HOST + 'planet')).json()).tiles[0];
    if (!u.startsWith(HOST)) throw new Error('Unexpected map address');
    try { localStorage.setItem(SRC_KEY, JSON.stringify({ u, t: Date.now() })); } catch { }
    return u;
  })();
  source.catch(() => { source = null; });
  return source;
}
async function fetchTile(id) {
  // kept on the phone under its own name, so a route you've seen still has its map offline
  const store = await (self.caches ? caches.open(CACHE) : Promise.resolve(null)).catch(() => null);
  const key = HOST + 'saved/' + id, hit = store && await store.match(key);
  if (hit) return hit.arrayBuffer();
  const [z, x, y] = id.split('/');
  const res = await get((await tileUrl()).replace('{z}', z).replace('{x}', x).replace('{y}', y));
  if (!res.ok) { if (res.status === 404) { localStorage.removeItem(SRC_KEY); source = null; } return null; }
  const buf = await res.arrayBuffer();
  if (store) store.put(key, new Response(buf.slice(0))).then(() => store.keys()).then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - KEEP)).map(k => store.delete(k)))).catch(() => { });
  return buf;
}
const mem = new Map(); // decoded tiles: id → promise of a tile, or null when it couldn't be loaded
function loadTile(id) {
  let p = mem.get(id);
  if (p) return p;
  p = fetchTile(id).then(buf => buf && decodeTile(buf)).catch(() => null);
  mem.set(id, p);
  p.then(t => { if (!t) mem.delete(id); });
  if (mem.size > 40) mem.delete(mem.keys().next().value);
  return p;
}

// ---------- drawing ----------
const FONT = '-apple-system, "SF Pro Text", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const blank = (ctx, v, { light = false, scale = 1 }) => { ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.fillStyle = (light ? LIGHT : DARK).land; ctx.fillRect(0, 0, v.w, v.h); };

/**
 * Draw the streets for a view. scale = canvas pixels per view pixel. Place names stay above labelsTo (px from the top).
 * Resolves to true when every tile was there, false when some are missing (offline).
 */
export async function drawStreets(ctx, v, { light = false, scale = 1, labelsTo = v.h - 16, still = () => true } = {}) {
  const need = tilesFor(v);
  const got = (await Promise.all(need.map(async t => ({ ...t, tile: await loadTile(`${t.z}/${t.x}/${t.y}`) })))).filter(t => t.tile);
  if (!still()) return false;
  const c = light ? LIGHT : DARK, wide = 2 ** ((Math.min(16.5, v.z) - 13.5) * 0.6);
  ctx.save();
  blank(ctx, v, { light, scale });
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [name, w] of LAYERS) {
    ctx.fillStyle = ctx.strokeStyle = c[name === 'river' ? 'water' : name];
    for (const t of got) {
      const path = t.tile.paths[name]; if (!path) continue;
      const k = t.size / t.tile.extent;
      ctx.setTransform(scale * k, 0, 0, scale * k, scale * t.px, scale * t.py);
      if (!w) ctx.fill(path); else { ctx.lineWidth = Math.max(0.5, w * wide) / k; ctx.stroke(path); }
    }
  }
  // a few place names, biggest places first, never overlapping or cut off
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const boxes = [], seen = new Set(), max = Math.min(6, Math.round(v.w * labelsTo / 22000));
  const places = got.flatMap(t => t.tile.places.map(p => ({ ...p, px: t.px + p.x * t.size / t.tile.extent, py: t.py + p.y * t.size / t.tile.extent }))).sort((a, b) => a.order - b.order);
  for (const p of places) {
    if (boxes.length >= max) break;
    if (!p.name || seen.has(p.name)) continue;
    const hw = ctx.measureText(p.name).width / 2 + 8;
    if (p.px - hw < 0 || p.px + hw > v.w || p.py < 14 || p.py > labelsTo - 14) continue;
    if (boxes.some(q => Math.abs(q.px - p.px) < q.hw + hw + 10 && Math.abs(q.py - p.py) < 30)) continue;
    seen.add(p.name); boxes.push({ ...p, hw });
    ctx.lineWidth = 3; ctx.strokeStyle = c.land; ctx.strokeText(p.name, p.px, p.py);
    ctx.fillStyle = c.label; ctx.fillText(p.name, p.px, p.py);
  }
  ctx.restore();
  return got.length === need.length;
}

/** Draw a route of [lat, lon, mark] points over a view, with a dot where it starts and a bigger one where it ends. */
export function drawRoute(ctx, v, route, { light = false, scale = 1, width = 4.5, outline = true } = {}) {
  const c = light ? LIGHT : DARK, px = route.map(p => [...toPx(v, p[0], p[1]), p[2]]);
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.lineJoin = ctx.lineCap = 'round';
  const parts = pieces(px);
  const stroke = (color, w) => { ctx.strokeStyle = color; for (const s of parts) { ctx.lineWidth = s.dash ? w * 0.7 : w; ctx.setLineDash(s.dash ? [0.1, width * 1.9] : []); ctx.beginPath(); s.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); } };
  if (outline) stroke(c.ring, width + 3.5);
  stroke(c.route, width);
  const dot = (p, r, fill, ring) => { ctx.beginPath(); ctx.arc(p[0], p[1], r + 2, 0, 7); ctx.fillStyle = ring; ctx.fill(); ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
  if (px.length > 1) dot(px[0], width * 0.95, c.route, c.dot);
  if (px.length) dot(px[px.length - 1], width * 1.25, c.dot, c.ring);
  ctx.restore();
}

const sizeTo = (cv, w, h, scale) => { cv.width = Math.round(w * scale); cv.height = Math.round(h * scale); };
const dpr = () => Math.min(3, window.devicePixelRatio || 1);

/** A still map of a finished route in a canvas that already has its size on the page. */
export async function drawRouteMap(cv, route, { light = false, pad = 22 } = {}) {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const scale = dpr(), v = fitView(route, w, h, { t: pad, r: pad, b: pad, l: pad }); if (!v) return;
  sizeTo(cv, w, h, scale);
  const ctx = cv.getContext('2d'), o = { light, scale };
  blank(ctx, v, o); drawRoute(ctx, v, route, { ...o, width: 3.5 });
  const streets = document.createElement('canvas'); sizeTo(streets, w, h, scale);
  await drawStreets(streets.getContext('2d'), v, o);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(streets, 0, 0);
  drawRoute(ctx, v, route, { ...o, width: 3.5 });
}

/**
 * The map on the live screen. The streets are only redrawn when you get close to the edge;
 * in between, each new point just draws the line again, which is easy on the battery.
 */
export function liveMap() {
  const cv = document.createElement('canvas'), base = document.createElement('canvas');
  let v = null, light = false, drawn = '', full = true, busy = false, tried = 0, run = 0;
  const streets = () => {
    const mine = ++run, scale = dpr(); tried = Date.now(); busy = true;
    drawStreets(base.getContext('2d'), v, { light, scale, still: () => mine === run }).then(ok => { if (mine === run) { full = ok; busy = false; drawn = ''; } });
  };
  return {
    /** What to tell the user about the streets, if anything. */
    get note() { return full ? (busy ? 'Loading map…' : '') : 'Map needs internet. Your route is still recording'; },
    /** route: [lat, lon, mark] points so far. here: [lat, lon] right now, or null. Returns false with nothing to show yet. */
    paint(box, route, here, isLight) {
      const w = box.clientWidth, h = box.clientHeight, at = here || route[route.length - 1];
      if (!w || !h || !at) return false;
      if (cv.parentNode !== box) box.prepend(cv);
      const [x, y] = v ? toPx(v, at[0], at[1]) : [-1, -1], m = 18;
      if (!v || v.w !== w || v.h !== h || light !== isLight || x < m || y < m || x > w - m || y > h - m) {
        const old = v && light === isLight ? v : null, scale = dpr(), before = document.createElement('canvas');
        if (old) { before.width = base.width; before.height = base.height; before.getContext('2d').drawImage(base, 0, 0); }
        light = isLight;
        v = fitView([...route, at], w, h, { t: 34, r: 34, b: 34, l: 34 }, { out: route.length > 1 ? 0.35 : 0 });
        sizeTo(cv, w, h, scale); sizeTo(base, w, h, scale);
        const b = base.getContext('2d'); blank(b, v, { light, scale });
        // until the new streets arrive, show the old ones where they belong in the new view
        if (old) b.drawImage(before, (old.x - v.x) * v.s, (old.y - v.y) * v.s, old.w * v.s / old.s, old.h * v.s / old.s);
        drawn = ''; streets();
      } else if (!full && !busy && Date.now() - tried > 20000) streets(); // some tiles were missing: try again
      const key = `${route.length}/${at[0]}/${at[1]}`;
      if (key === drawn) return true;
      drawn = key;
      const ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0);
      drawRoute(ctx, v, [...route, [at[0], at[1], 0]], { light, scale: dpr() });
      return true;
    },
  };
}
