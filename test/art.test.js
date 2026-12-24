import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, querySelector: () => null };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { ART, artFor, artKey } = await import('../public/js/art.js');
const { LIBRARY, exPic } = await import('../public/js/lift.js');
const dir = new URL('../public/ex/', import.meta.url);

test('every drawing in the list has its files, and no file is left over', () => {
  const want = new Set(ART.flatMap(a => { const f = artFor(a.name); return [f.thumb, ...f.imgs].map(u => u.replace('/ex/', '').replace(/\?.*/, '')); }));
  const have = [...readdirSync(dir).filter(f => f.endsWith('.svg')), ...readdirSync(new URL('t/', dir)).map(f => 't/' + f)];
  assert.deepEqual([...want].filter(f => !have.includes(f)), []);
  assert.deepEqual(have.filter(f => !want.has(f)), []);
});
test('drawings are small, plain pictures that line up frame to frame', () => {
  for (const a of ART) {
    const svgs = artFor(a.name).imgs.map(u => readFileSync(new URL(u.replace('/ex/', '').replace(/\?.*/, ''), dir), 'utf8'));
    for (const s of svgs) { assert.ok(s.length < 90000 && /^<svg [^>]*viewBox="0 0 \d+ \d+"><path [^>]* d="m[^"]+"\/><\/svg>$/.test(s), a.name); }
    assert.equal(new Set(svgs.map(s => s.match(/viewBox="([^"]+)"/)[1])).size, 1, a.name);
    assert.ok(statSync(new URL(`t/${a.file}.webp`, dir)).size > 400, a.name);
  }
});
test('names find their drawing in any word order, and never someone else’s', () => {
  assert.equal(new Set(ART.map(a => artKey(a.name))).size, ART.length);
  assert.equal(artFor('dumbbell bench press').imgs[0], artFor('Bench Press (Dumbbell)').imgs[0]);
  assert.equal(artFor('Bench'), null); assert.equal(artFor(''), null);
});
test('built-in exercises: a drawing, else a matching photo, else none', () => {
  const kinds = { art: [], photo: [], none: [] };
  for (const e of LIBRARY) kinds[exPic(e.name)?.kind || 'none'].push(e.name);
  assert.ok(kinds.art.length >= 146, `${kinds.art.length} drawings`);
  // photos that showed another movement or other equipment must not come back
  for (const n of ['Thruster (Barbell)', 'Z Press']) assert.ok(kinds.none.includes(n), n);
  for (const n of ['Assault Bike', 'Burpee', 'Hip Thrust (Machine)', 'Assisted Pull Up (Machine)', 'Lateral Raise (Machine)']) assert.ok(kinds.art.includes(n), n);
  assert.ok(kinds.none.length <= 16, kinds.none.join(', '));
});
