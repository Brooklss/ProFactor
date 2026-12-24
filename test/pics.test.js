import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

globalThis.window = globalThis; globalThis.addEventListener ??= () => {}; globalThis.dispatchEvent ??= () => {}; globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document ??= { addEventListener() {}, documentElement: { dataset: {}, style: {} }, querySelector: () => null };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.CustomEvent ??= Event;
// the photo library as it is online: [name, id, number of photos]
const DB = JSON.parse(readFileSync(new URL('./photo-library.json', import.meta.url), 'utf8'));
globalThis.fetch = async () => ({ ok: true, json: async () => DB.map(([name, id, n]) => ({ id, name, category: 'strength', images: Array.from({ length: n }, (_, i) => `${id}/${i}.jpg`) })) });
const { LIBRARY, exPic, loadExtLibrary, exerciseMap } = await import('../public/js/lift.js');
const { CHOSEN, COMMONS, sources, libPhoto, isLibPhoto } = await import('../public/js/pics.js');
const count = new Map(DB.map(([, id, n]) => [id, n]));
const okPic = u => { // does this address point to a picture that exists?
  const m = /free-exercise-db@main\/exercises\/([^/]+)\/(\d)\.jpg$/.exec(u);
  if (m) return +m[2] < (count.get(m[1]) || 0);
  if (u.startsWith('/ex/')) return existsSync(new URL('../public' + u.replace(/\?.*/, ''), import.meta.url));
  return /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/[^ ]+$/.test(u);
};

test('built-in exercises have a picture before the big library has loaded', () => {
  for (const e of LIBRARY) { const p = exPic(e.name); assert.ok(p && [p.thumb, ...p.imgs].every(okPic), e.name); }
});
test('every exercise has a picture that exists, and only movements without a right photo use a drawing', async () => {
  await loadExtLibrary();
  const all = [...exerciseMap().values()], drawn = [];
  assert.ok(all.length > 900, `${all.length} exercises`);
  for (const e of all) {
    const p = exPic(e.name);
    assert.ok(p?.imgs.length, `${e.name}: no picture`);
    for (const u of [p.thumb, ...p.imgs]) assert.ok(okPic(u), `${e.name}: ${u}`);
    if (p.kind === 'art') drawn.push(e.name);
  }
  assert.deepEqual(drawn.sort(), ['Assault Bike', 'Assisted Pull Up (Machine)', 'Belt Squat (Machine)', 'Copenhagen Plank', 'Cossack Squat', 'Dragon Flag', 'Frog Pump', 'Hip Thrust (Machine)', 'Hollow Body Hold', 'L-Sit', 'Lateral Raise (Machine)', 'Ski Erg', 'Tibialis Raise'].sort());
});
test('chosen pictures belong to exercises in the app', () => {
  for (const c of CHOSEN) assert.ok(exerciseMap().has(c.name.toLowerCase()), c.name);
});
test('your own names find the same photo in any word order', () => {
  assert.equal(exPic('dumbbell bench press').thumb, exPic('Bench Press (Dumbbell)').thumb);
  assert.equal(exPic('Press Z').note, 'Shown with a kettlebell');
  assert.equal(exPic('Something I made up'), null);
});
test('a library photo has several places to load from, whichever host it was saved with', () => {
  const u = libPhoto('Pushups', 0), s = sources(u, true);
  assert.equal(new Set(s.map(x => new URL(x).hostname)).size, 4);
  assert.deepEqual(sources('https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/Pushups/0.jpg', true), s);
  assert.deepEqual(sources('https://example.com/a.jpg', true), ['https://example.com/a.jpg']);
  assert.ok(isLibPhoto(u) && !isLibPhoto('data:image/jpeg;base64,x'));
});
test('every Wikimedia photo is credited', () => {
  const md = readFileSync(new URL('../public/ex/CREDITS.md', import.meta.url), 'utf8');
  for (const [file, , by, lic] of Object.values(COMMONS)) assert.ok(md.includes(`https://commons.wikimedia.org/wiki/File:${file.slice(5)}`) && md.includes(by) && lic, file);
});
test('hand-set thumbnail crops belong to real photos and keep the person in view', async () => {
  const { aimStyle, picImg } = await import('../public/js/pics.js');
  const src = readFileSync(new URL('../public/js/pics.js', import.meta.url), 'utf8').split('const AIM = `')[1].split('`')[0].trim().split('\n');
  assert.ok(src.length > 30);
  for (const l of src) {
    const [at, x, y, z] = l.split(' '), [id, n] = at.split('/');
    assert.ok(+n < (count.get(id) || 0), l);
    assert.ok(+x >= 0 && +x <= 100 && +y >= 0 && +y <= 100 && +z >= 1 && +z <= 2.5, l);
    assert.match(picImg(libPhoto(id, n), { small: true }), /style="object-position:/, l);
  }
  for (const [k, c] of Object.entries(COMMONS)) if (c[4]) assert.match(aimStyle(c[4]), /^object-position:[\d.]+% [\d.]+%/, k);
  assert.equal(aimStyle('50 50 1'), 'object-position:50% 50%');
});
