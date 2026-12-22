import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('every app script is on the service worker’s offline list', () => {
  const pub = new URL('../public/', import.meta.url), sw = readFileSync(new URL('sw.js', pub), 'utf8');
  const files = ['js/', 'js/views/'].flatMap(d => readdirSync(new URL(d, pub)).filter(f => f.endsWith('.js')).map(f => `/${d}${f}`));
  assert.deepEqual(files.filter(f => !sw.includes(`'${f}'`)), []);
});
