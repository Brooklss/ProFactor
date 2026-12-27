import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextSet, shownSet, restCues, countCues, phaseCues, phasePushes } from '../public/js/cues.js';
import { awayCues, awayTimers } from '../push.js';
import { WORKOUTS } from '../public/js/vo2.js';

const ex = (n, done, total, o = {}) => ({ n, ...o, sets: Array.from({ length: total }, (_, i) => ({ done: i < done })) });
const up = (list, from) => { const x = nextSet(list, from); return x && `${x.e.n} ${x.e.sets.indexOf(x.st) + 1}`; };

test('next set: same exercise, then the one after it, then anything skipped', () => {
  assert.equal(up([ex('A', 1, 3), ex('B', 0, 3)], 0), 'A 2');
  assert.equal(up([ex('A', 3, 3), ex('B', 0, 3)], 0), 'B 1');
  assert.equal(up([ex('A', 1, 3), ex('B', 3, 3), ex('C', 0, 2)], 1), 'C 1');
  assert.equal(up([ex('A', 1, 3), ex('B', 3, 3)], 1), 'A 2');
  assert.equal(up([ex('A', 3, 3)], 0), null);
  assert.equal(up([], -1), null);
});
test('next set: a superset goes round, and an exercise stopped for pain is left out', () => {
  const s = { sup: 'a' };
  assert.equal(up([ex('A', 1, 3, s), ex('B', 0, 3, s)], 0), 'B 1');
  assert.equal(up([ex('A', 1, 3, s), ex('B', 1, 3, s)], 1), 'A 2');
  assert.equal(up([ex('A', 2, 2, s), ex('B', 2, 3, s), ex('C', 0, 1)], 1), 'B 3');
  assert.equal(up([ex('A', 1, 3, { stopped: true }), ex('B', 0, 3)], 0), 'B 1');
});
test('the next set as written in a notification', () => {
  assert.equal(shownSet('Squat (Barbell)', { label: '2', w: '100', r: 5, type: 'wr', unit: 'metric' }), 'Squat (Barbell): set 2, 100 kg × 5');
  assert.equal(shownSet('Curl', { label: 'D', w: '', r: '', type: 'wr', unit: 'metric' }), 'Curl: drop set');
  assert.equal(shownSet('Plank', undefined), 'Next: Plank');
});

const line = l => l.map(c => `${c.at} ${c.name}`).join(', ');
test('sounds of a rest and a timed set', () => {
  assert.equal(line(restCues(90)), '80 soon, 87 tick, 88 tick, 89 tick, 90 rest');
  assert.equal(line(restCues(20)), '17 tick, 18 tick, 19 tick, 20 rest'); // too short for a warning
  assert.equal(line(restCues(5, 90)), '2 tick, 3 tick, 4 tick, 5 rest'); // reopened with 5 seconds left
  assert.equal(line(restCues(2.5, 90)), '0.5 tick, 1.5 tick, 2.5 rest');
  assert.equal(line(countCues(40, 5)), '2 tick, 3 tick, 4 tick, 5 go, 25 half, 35 soon, 42 tick, 43 tick, 44 tick, 45 time');
  assert.equal(line(countCues(20)), '0 go, 17 tick, 18 tick, 19 tick, 20 time');
});
test('every workout: a sound and a notification at each change, in order', () => {
  for (const w of Object.values(WORKOUTS)) {
    const cues = phaseCues(w.phases), total = w.phases.reduce((a, p) => a + p.sec, 0);
    assert.equal(cues.filter(c => c.name === 'go' || c.name === 'easy').length, w.phases.length);
    assert.deepEqual(cues[cues.length - 1], { at: total, name: 'finish' });
    for (let i = 1; i < cues.length; i++) assert.ok(cues[i].at >= cues[i - 1].at, `${w.name}: ${cues[i].name} comes too early`);
    const push = phasePushes(w.phases, 0, w.phases[0].sec * 1000, w.name, s => `${s}s`);
    assert.equal(push.length, w.phases.length);
    assert.deepEqual(push.map(p => p.at / 1000), cues.filter(c => ['go', 'easy', 'finish'].includes(c.name)).slice(1).map(c => c.at));
    assert.match(push[push.length - 1].title, /is done$/);
  }
});
test('what the phone asks the server to send is checked', () => {
  const rest = { title: 'Rest is over 💪', url: '/#lift' };
  assert.deepEqual(awayCues({ in: 90, body: 'Squat: set 2' }), [{ in: 90, body: 'Squat: set 2', ...rest }]); // older app
  assert.deepEqual(awayCues({ cues: [{ in: 60, title: 'B', body: 'b', url: '/#train' }, { in: 30, title: 'A', body: 'a', url: 'https://example.com' }] }).map(c => [c.in, c.title, c.url]), [[30, 'A', '/#lift'], [60, 'B', '/#train']]);
  assert.deepEqual(awayCues({ cues: [{ in: -1 }, { in: 'x' }, { in: 1e9 }, null] }), []);
  assert.deepEqual(awayCues({}), []); assert.deepEqual(awayCues(null), []);
  assert.equal(awayCues({ cues: Array.from({ length: 500 }, (_, i) => ({ in: i + 1 })) }).length, 80);
  assert.equal(awayCues({ cues: [{ in: 5, title: 'x'.repeat(500), body: { a: 1 } }] })[0].title.length, 60);
});
test('each notification goes out on time, and none after coming back to the app', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [], away = awayTimers((user, c) => sent.push(`${user} ${c.title}`));
  away.set(1, awayCues({ cues: [{ in: 240, title: 'Ease off' }, { in: 60, title: 'Go' }, { in: 420, title: 'Go again' }] })); away.set(2, awayCues({ in: 90 }));
  t.mock.timers.tick(59900); assert.deepEqual(sent, []);
  t.mock.timers.tick(200); assert.deepEqual(sent, ['1 Go']);
  t.mock.timers.tick(30000); assert.deepEqual(sent, ['1 Go', '2 Rest is over 💪']);
  away.set(1, awayCues({ cues: [{ in: 10, title: 'New' }] })); // left again: the old list is gone
  t.mock.timers.tick(400000); assert.deepEqual(sent.slice(2), ['1 New']);
  away.set(1, awayCues({ in: 5 })); away.clear(1); away.clear(3);
  t.mock.timers.tick(400000); assert.equal(sent.length, 3);
});
