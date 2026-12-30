import test from 'node:test';
import assert from 'node:assert/strict';
import { feed } from '../public/js/geo.js';
import { fixClock, usable, gpsHelp, phoneKind } from '../public/js/gps.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const NOW = 1.8e12;
/** Runs fixes made every second through a phone clock that is `off` ms away from the GPS clock. */
const times = (off, delays) => { const c = fixClock(); return delays.map((d, i) => { const made = NOW + i * 1000; const t = c(made + off, made + d); return t == null ? null : t - made; }); };

test('normal fixes keep their own time', () => assert.deepEqual(times(0, [120, 300, 80, 900]), [0, 0, 0, 0]));

test('a phone whose clock is wrong still records, with even seconds between fixes', () => {
  for (const off of [-619315200000, -180000, 3600000]) { // 1024 weeks behind, 3 minutes behind, an hour ahead
    const t = times(off, Array(10).fill(150)).slice(3);
    assert.ok(t.every(x => x !== null && x >= 0 && x < 1500), `${off}: ${t}`);
    assert.ok(new Set(t).size === 1, `${off}: ${t}`);
  }
});

test('an old fix the phone had lying around is not where the run starts', () => {
  const c = fixClock();
  assert.equal(c(NOW - 600000, NOW), null);
  assert.equal(c(NOW + 900, NOW + 1000), NOW + 900);
});

test('a wrong satellite clock is noticed even after fixes with the right time', () => {
  const c = fixClock(); for (let i = 0; i < 3; i++) c(NOW + i * 1000, NOW + i * 1000 + 100);
  const t = Array.from({ length: 12 }, (_, i) => c(NOW + (i + 3) * 1000 - 180000, NOW + (i + 3) * 1000 + 100) - NOW - (i + 3) * 1000);
  assert.ok(t.slice(5).every(x => x >= 0 && x <= 100), `${t}`);
  assert.equal(c(NOW + 20000, NOW + 20100), NOW + 20000);
});

test('fixes that arrive late after the phone slept keep the time they were made', () => {
  const c = fixClock(); for (let i = 0; i < 5; i++) c(NOW + i * 1000, NOW + i * 1000 + 100);
  for (let i = 5; i < 60; i++) assert.equal(c(NOW + i * 1000, NOW + 90000), NOW + i * 1000);
});

test('weaker GPS is used only when there is nothing better', () => {
  assert.ok(usable(12, 0) && usable(40, 0));
  assert.ok(!usable(65, 3000) && usable(65, 20000));
  assert.ok(!usable(1500, 6e5));
});

/** A run with correlated GPS error, the way phones really drift. */
function run(acc, speed, sec) {
  let seed = 7, ex = 0, ny = 0, dist = 0; const pts = [], r = { gain: 0 };
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  for (let i = 0; i < sec; i++) {
    ex = ex * 0.96 + rnd() * acc * 0.45; ny = ny * 0.96 + rnd() * acc * 0.45;
    const s = feed(r, { t: NOW + i * 1000, lat: 51.5 + ny / 111195, lon: (i * speed + ex) / (111195 * Math.cos(51.5 * Math.PI / 180)), acc }, { last: pts[pts.length - 1] });
    if (s) { dist += s.d; pts.push(s.p); }
  }
  return dist;
}
test('a run with only weak GPS gets a fair distance, and standing still next to a wall adds little', () => {
  const real = 2.8 * 1200, d = run(65, 2.8, 1200);
  assert.ok(d > real * 0.9 && d < real * 1.15, `${d} of ${real}`);
  assert.ok(run(65, 0, 600) < 100, `${run(65, 0, 600)}`);
  assert.ok(Math.abs(run(8, 2.8, 1200) - real) < real * 0.03, `${run(8, 2.8, 1200)}`);
});

test('every problem comes with the right steps for the phone', () => {
  assert.equal(phoneKind(IPHONE), 'iphone'); assert.equal(phoneKind(MAC, 5), 'iphone'); assert.equal(phoneKind(MAC, 0), 'computer'); assert.equal(phoneKind(ANDROID, 5), 'android');
  assert.match(gpsHelp('blocked', IPHONE).steps.join(), /Safari Websites/);
  assert.match(gpsHelp('blocked', ANDROID).steps.join(), /App info/);
  assert.match(gpsHelp('vague', IPHONE).steps.join(), /Precise Location/);
  assert.match(gpsHelp('vague', MAC).title, /no GPS/);
  assert.match(gpsHelp('blocked', IPHONE + ' Instagram 350.0').steps[0], /Safari/);
  assert.equal(gpsHelp('', IPHONE), null);
});

test('the Android app points to its own settings, never to Chrome', () => {
  const app = ANDROID.replace('Chrome/143', 'Version/4.0 Chrome/143').replace('Pixel 9)', 'Pixel 9; wv)') + ' ProFactorApp/1';
  for (const [problem, fix] of [['blocked', 'app'], ['vague', 'app'], ['off', 'location']]) {
    const h = gpsHelp(problem, app, 5);
    assert.equal(h.fix, fix); assert.ok(h.label && h.steps.length); assert.ok(!/Chrome|inside another app/.test(h.title + h.steps.join()));
  }
  assert.match(gpsHelp('blocked', app.replace(' ProFactorApp/1', ''), 5).title, /doesn’t work in here/);
});
