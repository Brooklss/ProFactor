// The workout sounds: every one is used, they can be told apart, and none is too quiet or distorts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SOUNDS, VOICES, lengthOf } from '../public/js/tones.js';

const names = Object.keys(SOUNDS), small = ['set', 'undo', 'add'];
const RATE = 22050;
const WAVE = { sine: Math.sin, triangle: x => 2 / Math.PI * Math.asin(Math.sin(x)), square: x => Math.sign(Math.sin(x)) };
/** The same maths the phone does, as samples. */
function render(name) {
  const { on, notes } = SOUNDS[name], { parts, hold = 0 } = VOICES[on], out = new Float32Array(Math.ceil((lengthOf(name) / 1000 + 0.05) * RATE));
  for (const [freq, start, len, vol, to] of notes) for (const [type, up, loud, long] of parts) {
    const d = len * long, n = Math.floor(d * RATE), at = Math.floor(start * RATE), v = vol * loud, h = hold ? Math.max(0.012, d * hold) : 0.012;
    for (let i = 0, ph = 0; i < n; i++) {
      const t = i / RATE;
      ph += 2 * Math.PI * freq * up * (to ? (to / freq) ** (t / d) : 1) / RATE;
      out[at + i] += WAVE[type](ph) * (t < 0.012 ? 0.0001 * (v / 0.0001) ** (t / 0.012) : t < h ? v : v * (0.0001 / v) ** ((t - h) / (d - h)));
    }
  }
  return out;
}
/** Tune and rhythm, whatever the instrument: steps in semitones from one note to the next, and when each comes in. */
const tune = name => SOUNDS[name].notes.map(([f, start, len, , to]) => [Math.round(12 * Math.log2(f / 440)), Math.round(start * 20), Math.round((to ? 12 * Math.log2(to / f) : 0)), Math.round(len * 5)]);

test('nothing distorts, and the ones you listen for are loud', () => {
  for (const n of names) {
    const x = render(n), peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak <= 1, `${n} peaks at ${peak.toFixed(2)}`);
    if (!small.includes(n)) assert.ok(peak >= 0.4, `${n} only reaches ${peak.toFixed(2)}`);
    assert.ok(lengthOf(n) <= 1700, `${n} takes ${lengthOf(n)} ms`);
    for (const [f] of SOUNDS[n].notes) assert.ok(f >= 500 && f <= 3500, `${n}: ${f} Hz is hard to hear on a phone`);
  }
});
test('no two sounds are alike', () => {
  const list = names.filter(n => n !== 'undo' && n !== 'add');
  for (const a of list) for (const b of list) if (a < b) {
    const x = tune(a), y = tune(b), same = x.length === y.length && x.every((p, i) => Math.abs(p[0] - y[i][0]) <= 2 && Math.abs(p[1] - y[i][1]) <= 1 && p[2] === y[i][2]);
    const long = Math.abs(lengthOf(a) - lengthOf(b)) >= 250 || SOUNDS[a].on !== SOUNDS[b].on;
    assert.ok(!same || (long && x.length === 1), `${a} and ${b} sound the same`);
  }
});
test('every sound is used, exists, and nothing talks', () => {
  const dir = new URL('../public/js/', import.meta.url), read = d => readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? read(new URL(f.name + '/', d)) : [[f.name, readFileSync(new URL(f.name, d), 'utf8')]]));
  const files = read(dir), code = files.filter(([f]) => f !== 'tones.js' && f !== 'sounds.js').map(([, t]) => t).join('\n');
  for (const n of names) assert.ok(code.includes(`'${n}'`), `${n} is never played`);
  for (const m of code.matchAll(/\bsound\('(\w+)'/g)) assert.ok(SOUNDS[m[1]], `there is no sound called ${m[1]}`);
  const list = files.find(([f]) => f === 'sounds.js')[1];
  for (const n of names) if (SOUNDS[n].name) assert.ok(list.includes(`'${n}'`), `${n} can't be tried in the Sounds list`);
  assert.doesNotMatch(files.map(f => f[1]).join('\n'), /speechSynthesis|SpeechSynthesisUtterance/);
});
