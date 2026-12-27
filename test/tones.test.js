// The workout sounds: every one is used, they can be told apart, and none is too quiet or distorts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SOUNDS, lengthOf } from '../public/js/tones.js';
import { samples, wav, track, SMALL } from '../public/js/synth.js';
import { restCues, phaseCues } from '../public/js/cues.js';

const names = Object.keys(SOUNDS), small = SMALL;
/** Tune and rhythm, whatever the instrument: steps in semitones from one note to the next, and when each comes in. */
const tune = name => SOUNDS[name].notes.map(([f, start, len, , to]) => [Math.round(12 * Math.log2(f / 440)), Math.round(start * 20), Math.round((to ? 12 * Math.log2(to / f) : 0)), Math.round(len * 5)]);

test('nothing distorts, and the ones you listen for are loud', () => {
  for (const n of names) {
    const x = samples(n), peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak <= 1, `${n} peaks at ${peak.toFixed(2)}`);
    if (!small.includes(n)) assert.ok(peak >= 0.9, `${n} only reaches ${peak.toFixed(2)}`);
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
  for (const m of code.matchAll(/\b(?:sound\(|cue\('\w+', )'(\w+)'/g)) assert.ok(SOUNDS[m[1]], `there is no sound called ${m[1]}`);
  const list = files.find(([f]) => f === 'sounds.js')[1];
  for (const n of names) if (SOUNDS[n].name) assert.ok(list.includes(`'${n}'`), `${n} can't be tried in the Sounds list`);
  assert.doesNotMatch(files.map(f => f[1]).join('\n'), /speechSynthesis|SpeechSynthesisUtterance/);
});

// ---------- the track that plays with the phone locked ----------
const join = parts => Buffer.concat(parts.map(p => Buffer.from(p.buffer, p.byteOffset, p.length)));
const loudIn = (body, rate, from, to) => body.subarray(Math.round(from * rate), Math.round(to * rate)).some(x => Math.abs(x - 128) > 40);
test('sounds are proper WAV files', () => {
  for (const n of ['', ...names]) {
    const f = join(wav(n));
    assert.equal(f.toString('latin1', 0, 4) + f.toString('latin1', 8, 16), 'RIFFWAVEfmt ');
    assert.equal(f.readUInt32LE(4), f.length - 8); assert.equal(f.readUInt32LE(40), f.length - 44);
    assert.equal(f.readUInt16LE(34), 16);
  }
  assert.ok(join(wav('')).subarray(44).every(x => x === 0));
});
test('a rest as one track: silent, then each sound at its second', () => {
  const f = join(track(restCues(90), 91.3)), rate = f.readUInt32LE(24), body = f.subarray(44);
  assert.equal(body.length, Math.round(91.3 * rate)); assert.equal(f.readUInt32LE(40), body.length); assert.equal(f.readUInt16LE(34), 8);
  for (const at of [80, 87, 88, 89, 90]) { assert.ok(loudIn(body, rate, at, at + 0.1), `nothing at ${at} s`); assert.ok(!loudIn(body, rate, at - 0.4, at - 0.01), `sound just before ${at} s`); }
  assert.ok(!loudIn(body, rate, 0, 79.9));
});
test('an hour of intervals stays small enough, and is right to the end', () => {
  const phases = [{ sec: 600, kind: 'warm' }, ...Array.from({ length: 8 }, (_, i) => ({ sec: i % 2 ? 180 : 240, kind: i % 2 ? 'rec' : 'work' })), { sec: 1320, kind: 'cool' }], total = phases.reduce((a, p) => a + p.sec, 0);
  const f = join(track(phaseCues(phases), total + 1.7)), rate = f.readUInt32LE(24), body = f.subarray(44);
  assert.equal(total, 3600); assert.ok(f.length < 30e6);
  let t = 0; for (const p of phases) { assert.ok(loudIn(body, rate, t, t + 0.1), `no sound at the change at ${t} s`); t += p.sec; }
  assert.ok(loudIn(body, rate, 3600, 3600.2));
});
