// Route maths (no DOM, so it can be tested): turning GPS fixes into a clean path, climb,
// trimming a route for storage, and fitting a route into a map view.
const RAD = Math.PI / 180, EARTH = 6371000;

/** Metres between two [lat, lon] points. */
export function metres(aLat, aLon, bLat, bLon) {
  const dLat = (bLat - aLat) * RAD, dLon = (bLon - aLon) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}

// ---------- recording ----------
// A recorded point is [time, lat, lon, altitude, mark]. mark: 1 = the line starts again here (after a pause),
// 2 = GPS was lost before this point, so the way there is a guess and is drawn dashed.
const LOST_S = 25;
/**
 * Feed one GPS fix into a run. Raw fixes wander a few metres around you, which draws a zigzag and adds distance
 * you never covered, so each fix only pulls the position as far as its accuracy deserves (a Kalman filter).
 * Changes run.flt / run.alt / run.gain, and returns { p, d, dt } when you have really moved on, else null.
 */
export function feed(run, { t, lat, lon, acc, alt = null, altAcc = null }, { walk = false, last = null, restart = false } = {}) {
  acc = Math.max(3, acc || 10);
  const maxV = walk ? 4.5 : 11, drift = walk ? 1.5 : 3; // m/s
  let f = run.flt, mark = 0, count = true;
  if (restart || !last) { f = null; if (last) mark = 1; }
  if (f) {
    const dt = (t - f.t) / 1000;
    if (dt <= 0) return null;
    const d = metres(f.lat, f.lon, lat, lon);
    if (dt > LOST_S) { mark = Math.max(0, d - 2 * acc) / dt > maxV ? 1 : d > 40 ? 2 : 0; count = mark !== 1; f = null; }
    else if (Math.max(0, d - 2 * acc) / Math.max(1, dt) > maxV) {
      // a jump no person can make: ignore it, unless the fixes keep agreeing on the new place
      f.bad = (f.bad || 0) + 1;
      if (f.bad < 6) return null;
      mark = 1; count = false; f = null;
    } else {
      f.v += dt * drift * drift;
      const k = f.v / (f.v + acc * acc);
      f.lat += k * (lat - f.lat); f.lon += k * (lon - f.lon); f.v *= 1 - k; f.t = t; f.bad = 0;
    }
  }
  if (!f) f = run.flt = { lat, lon, v: acc * acc, t, bad: 0 };
  climb(run, t, alt, altAcc, mark === 1);
  const p = [t, +f.lat.toFixed(6), +f.lon.toFixed(6), run.alt ? Math.round(run.alt.v * 10) / 10 : null];
  if (mark) p[4] = mark;
  if (!last || mark === 1) return { p, d: count && last && mark !== 1 ? metres(last[1], last[2], p[1], p[2]) : 0, dt: 0 };
  const d = metres(last[1], last[2], p[1], p[2]);
  if (d < (acc > 40 ? acc : Math.max(4, Math.min(12, acc * 0.4))) && !mark) return null; // standing still
  return { p, d, dt: (t - last[0]) / 1000 };
}

/** Climb: altitude is smoothed over about 20 s, and only a clear rise counts (3 m, or more if altitude is vague), so noise doesn't add up. */
function climb(run, t, alt, altAcc, restart) {
  if (alt == null || !((altAcc == null ? 99 : altAcc) < 25)) return;
  const a = run.alt;
  if (!a) { run.alt = { v: alt, ref: alt, t }; return; }
  a.v += (alt - a.v) * Math.min(1, Math.max(0, t - a.t) / 20000); a.t = t;
  if (restart) { a.v = a.ref = alt; return; }
  const step = Math.max(3, altAcc * 0.6);
  if (a.v - a.ref >= step) { run.gain += a.v - a.ref; a.ref = a.v; }
  else if (a.ref - a.v >= step) a.ref = a.v;
}

// ---------- storage ----------
/** Drop points that don't change the shape (Douglas–Peucker) on [lat, lon, mark], keeping at most max points. */
export function simplify(route, max = 500) {
  if (route.length <= 3) return route;
  const [la0, lo0] = route[0], k = Math.cos(la0 * RAD);
  const xy = route.map(([la, lo]) => [(lo - lo0) * RAD * k * EARTH, (la - la0) * RAD * EARTH]);
  // distance to the piece of line between a and b. A loop starts and ends at the same place, so it can be a single point
  const off = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
  };
  const run = tol => {
    const keep = new Uint8Array(route.length), st = [];
    let from = 0;
    const part = to => { keep[from] = keep[to] = 1; if (to > from) st.push([from, to]); };
    route.forEach((p, i) => { if (i && p[2]) { part(i - 1); from = i; } });
    part(route.length - 1);
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = off(xy[i], xy[a], xy[b]); if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return route.filter((_, i) => keep[i]);
  };
  let tol = 2, out = run(tol);
  while (out.length > max && tol < 200) { tol *= 1.6; out = run(tol); }
  return out;
}

// ---------- map view (web mercator, the whole world is 0..1) ----------
export const TILE = 512;
export const mercX = lon => lon / 360 + 0.5;
export const mercY = lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

/**
 * A view that shows every [lat, lon] in a w×h box, clear of the pad { t, r, b, l }.
 * Returns { x, y, s, w, h, z }: the world position of the top-left corner, pixels per world, size and zoom.
 */
export function fitView(pts, w, h, { t = 24, r = 24, b = 24, l = 24 } = {}, { maxZ = 16, out = 0 } = {}) {
  if (!pts || !pts.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { const x = mercX(p[1]), y = mercY(p[0]); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const iw = Math.max(20, w - l - r), ih = Math.max(20, h - t - b);
  const s = Math.min(iw / (x1 - x0 || 1e-12), ih / (y1 - y0 || 1e-12), TILE * 2 ** maxZ) * 2 ** -out;
  return { x: (x0 + x1) / 2 - (l + iw / 2) / s, y: (y0 + y1) / 2 - (t + ih / 2) / s, s, w, h, z: Math.log2(s / TILE) };
}
/** [lat, lon] to pixels in a view. */
export const toPx = (v, lat, lon) => [(mercX(lon) - v.x) * v.s, (mercY(lat) - v.y) * v.s];

/** The map tiles a view needs: { z, x, y } plus where each goes in pixels. The source has no detail past zoom 14. */
export function tilesFor(v, maxTiles = 16) {
  let z = Math.max(0, Math.min(14, Math.floor(v.z + 0.8)));
  for (; ; z--) {
    const n = 2 ** z, size = v.s / n, out = [];
    const ax = Math.floor(v.x * n), bx = Math.floor((v.x + v.w / v.s) * n), ay = Math.max(0, Math.floor(v.y * n)), by = Math.min(n - 1, Math.floor((v.y + v.h / v.s) * n));
    if (z > 0 && (bx - ax + 1) * (by - ay + 1) > maxTiles) continue;
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) out.push({ z, x: ((x % n) + n) % n, y, px: (x / n - v.x) * v.s, py: (y / n - v.y) * v.s, size });
    return out;
  }
}

/** Split a route into drawn pieces: { pts, dash }. Dashed pieces are where GPS was lost. */
export function pieces(route) {
  const out = []; let cur = null;
  route.forEach((p, i) => {
    if (i && p[2] === 2) { out.push({ pts: [route[i - 1], p], dash: true }); cur = null; }
    if (!cur || p[2] === 1) { cur = { pts: [], dash: false }; out.push(cur); }
    cur.pts.push(p);
  });
  return out.filter(x => x.pts.length > 1);
}
