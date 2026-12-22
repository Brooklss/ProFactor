import test from 'node:test';
import assert from 'node:assert/strict';
import { feed, metres, simplify, fitView, toPx, tilesFor, pieces } from '../public/js/geo.js';
import { decodeTile } from '../public/js/map.js';

const LAT = 51.5, LON = -0.12, M = 111194.9, K = Math.cos(LAT * Math.PI / 180);
const at = (e, n) => ({ lat: LAT + n / M, lon: LON + e / (M * K) }); // metres east and north
/** Feed fixes [seconds, east, north, extra] and add up the distance, the way the app does. */
function record(fixes, { walk = true, acc = 5, run = { gain: 0 }, pts = [] } = {}) {
  let dist = 0;
  for (const [t, e, n, x = {}] of fixes) {
    const s = feed(run, { t: 1e12 + t * 1000, ...at(e, n), acc, ...x }, { walk, last: pts[pts.length - 1], restart: x.restart });
    if (s) { dist += s.d; pts.push(s.p); }
  }
  return { dist, pts, run };
}
const walkEast = (from, to, t0, x) => Array.from({ length: Math.round((to - from) / 1.4) }, (_, i) => [t0 + i, from + i * 1.4, 0, x]);

test('a loop that ends exactly where it began keeps its shape', () => {
  const loop = Array.from({ length: 201 }, (_, i) => { const a = i / 200 * 2 * Math.PI; return [+(LAT + 0.005 * Math.sin(a)).toFixed(5), +(LON + 0.008 * Math.cos(a)).toFixed(5), 0]; });
  assert.deepEqual(loop[0], loop[200]);
  const s = simplify(loop);
  assert.ok(s.length > 30, `${s.length} points`);
  assert.ok(simplify(Array.from({ length: 9000 }, (_, i) => [LAT + i * 1e-5, LON + Math.sin(i / 3) * 4e-4, 0]), 500).length <= 500);
});

test('simplify keeps both ends of a pause', () => {
  const r = [...Array(20)].map((_, i) => [LAT, LON + i * 1e-4, i === 10 ? 1 : 0]);
  const s = simplify(r);
  assert.deepEqual(s.map(p => p[1]), [r[0], r[9], r[10], r[19]].map(p => p[1]));
  assert.equal(s[2][2], 1);
});

test('a straight walk measures right, and standing still adds nothing', () => {
  const { dist } = record(walkEast(0, 700, 0));
  assert.ok(Math.abs(dist - 700) < 15, `${dist}`);
  const wobble = Array.from({ length: 600 }, (_, i) => [i, 3 * Math.sin(i / 2), 3 * Math.cos(i / 3)]);
  assert.ok(record(wobble, { acc: 10 }).dist < 5);
});

test('GPS noise does not stretch the distance', () => {
  let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  const { dist } = record(walkEast(0, 1400, 0).map(([t, e, n]) => [t, e + rnd() * 14, n + rnd() * 14]), { acc: 10 });
  assert.ok(dist > 1350 && dist < 1500, `${dist}`);
});

test('one wild jump is ignored', () => {
  const f = walkEast(0, 280, 0); f[100] = [100, 900, 900];
  const { dist, pts } = record(f);
  assert.ok(Math.abs(dist - 280) < 15, `${dist}`);
  assert.ok(pts.every(p => metres(p[1], p[2], at(0, 0).lat, at(0, 0).lon) < 300));
});

test('a pause breaks the line and the way between is not counted', () => {
  const { dist, pts } = record([...walkEast(0, 140, 0), [500, 640, 0, { restart: true }], ...walkEast(642, 780, 501)]);
  assert.ok(Math.abs(dist - 280) < 20, `${dist}`);
  assert.equal(pts.filter(p => p[4] === 1).length, 1);
});

test('a locked phone leaves a dashed gap that still counts the distance', () => {
  const { dist, pts } = record([...walkEast(0, 140, 0), ...walkEast(420, 560, 300)]);
  assert.ok(Math.abs(dist - 560) < 20, `${dist}`);
  assert.equal(pts.filter(p => p[4] === 2).length, 1);
  const parts = pieces(pts.map(p => [p[1], p[2], p[4] || 0]));
  assert.deepEqual(parts.map(p => p.dash), [false, true, false]);
});

test('climb counts real hills, not altitude noise, and stays unknown without altitude', () => {
  const alt = h => ({ alt: h, altAcc: 5 });
  const hill = walkEast(0, 1400, 0).map(([t, e, n], i) => [t, e, n, alt(100 + 25 * (1 - Math.cos(i / 1000 * 2 * Math.PI)))]);
  assert.ok(Math.abs(record(hill).run.gain - 50) < 5);
  assert.equal(record(walkEast(0, 1400, 0).map(([t, e, n], i) => [t, e, n, alt(100 + 2 * Math.sin(i / 4))])).run.gain, 0);
  assert.equal(record(walkEast(0, 140, 0)).run.alt, undefined);
});

test('a view shows the whole route inside its margins, and its tiles cover the view', () => {
  const r = [[51.49, -0.15], [51.52, -0.10], [51.50, -0.12]], pad = { t: 34, r: 30, b: 176, l: 30 };
  const v = fitView(r, 360, 450, pad);
  for (const [la, lo] of r) { const [x, y] = toPx(v, la, lo); assert.ok(x > 29.9 && x < 330.1 && y > 33.9 && y < 274.1, `${x},${y}`); }
  const t = tilesFor(v);
  assert.ok(t.length && t.length <= 16);
  assert.ok(Math.min(...t.map(a => a.px)) <= 0 && Math.min(...t.map(a => a.py)) <= 0);
  assert.ok(Math.max(...t.map(a => a.px + a.size)) >= 360 && Math.max(...t.map(a => a.py + a.size)) >= 450);
  assert.ok(fitView([[51.5, -0.12]], 360, 450).z <= 16);
  assert.ok(tilesFor(fitView([[60, -120], [-40, 150]], 360, 450)).length >= 1);
});

test('map tiles are read into streets, water and names', () => {
  // a tiny hand-made tile, protobuf by hand
  const v = n => { const o = []; while (n > 127) { o.push(n % 128 + 128); n = Math.floor(n / 128); } o.push(n); return o; };
  const num = (f, n) => [...v(f * 8), ...v(n)], bytes = (f, b) => [...v(f * 8 + 2), ...v(b.length), ...b], str = (f, s) => bytes(f, [...new TextEncoder().encode(s)]);
  const zz = n => (n < 0 ? -n * 2 - 1 : n * 2);
  const feat = (type, tags, geo) => bytes(2, [...bytes(2, tags.flatMap(v)), ...num(3, type), ...bytes(4, geo.flatMap(v))]);
  const layer = (name, feats, keys, vals) => bytes(3, [...num(15, 2), ...str(1, name), ...feats.flat(), ...keys.flatMap(k => str(3, k)), ...vals.flatMap(x => bytes(4, typeof x === 'number' ? num(5, x) : str(1, x))), ...num(5, 4096)]);
  const line = [9, zz(10), zz(20), (2 << 3) | 2, zz(300), zz(0), zz(0), zz(-50)];
  const tile = [
    ...layer('transportation', [feat(2, [0, 0], line), feat(2, [0, 1, 1, 2], line)], ['class', 'brunnel'], ['minor', 'rail', 'tunnel']),
    ...layer('water', [feat(3, [], [9, zz(0), zz(0), (2 << 3) | 2, zz(5), zz(0), zz(0), zz(5), 15])], [], []),
    ...layer('place', [feat(1, [0, 0, 1, 1, 2, 2], [9, zz(2048), zz(1024)])], ['class', 'name:en', 'rank'], ['suburb', 'Testville', 7]),
    ...layer('building', [feat(3, [], line)], [], []),
  ];
  const t = decodeTile(new Uint8Array(tile).buffer, () => { const c = []; return { c, moveTo: (x, y) => c.push(['M', x, y]), lineTo: (x, y) => c.push(['L', x, y]), closePath: () => c.push(['Z']) }; });
  assert.deepEqual(Object.keys(t.paths), ['small', 'water']);
  assert.deepEqual(t.paths.small.c, [['M', 10, 20], ['L', 310, 20], ['L', 310, -30]]);
  assert.deepEqual(t.paths.water.c.at(-1), ['Z']);
  assert.deepEqual(t.places, [{ x: 2048, y: 1024, name: 'Testville', order: 307 }]);
});
