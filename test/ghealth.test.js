import { test } from 'node:test';
import assert from 'node:assert/strict';
import { googleSteps, readDays, problem, SCOPE } from '../lib/ghealth.js';

const T0 = Date.parse('2026-12-31T18:00:00Z'), day = '2026-12-31';
const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const point = (d, n) => { const [year, month, dd] = d.split('-').map(Number); return { civilStartTime: { date: { year, month, day: dd }, time: {} }, ...(n == null ? {} : { steps: { countSum: String(n) } }) }; };
const failed = (code, reason) => reply(code, { error: { code, status: 'X', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] } });

/** A stand-in for Google: hands out tokens and counts, and keeps what it was asked. */
function google({ scope = SCOPE, refresh = 'R1', steps, token } = {}) {
  const g = { asked: [], time: T0, n: 0, steps, token, store: new Map() };
  g.fetch = async (url, init) => {
    const u = String(url), form = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : JSON.parse(init.body);
    g.asked.push({ u, form, auth: init.headers?.Authorization });
    if (u.endsWith('/token')) return g.token?.(form) || reply(200, { access_token: 'A' + ++g.n, expires_in: 3600, scope, ...(form.grant_type === 'authorization_code' && refresh ? { refresh_token: refresh } : {}) });
    if (u.endsWith('/revoke')) return reply(200, {});
    return g.steps?.(init.headers.Authorization) || reply(200, { rollupDataPoints: [point(day, 4200), point('2026-12-30', 8000), point('2026-12-29')] });
  };
  g.make = (secret = 'geheim') => googleSteps({ id: 'client', secret, fetch: g.fetch, now: () => g.time, meta: { get: k => g.store.get(k) || '', set: (k, v) => g.store.set(k, v), del: k => g.store.delete(k) } });
  g.api = g.make();
  g.connect = (api = g.api) => api.route(1, 'POST', day, { ticket: api.ticket('CODE', 'st'), state: 'st', redirect: 'https://x/api/auth/google' });
  return g;
}

test('connecting: the code becomes a lasting permission and the days come along', async () => {
  const g = google(), [status, r] = await g.connect();
  assert.equal(status, 200);
  assert.deepEqual(r, { on: true, days: [['2026-12-30', 8000], [day, 4200]], error: '' });
  assert.deepEqual(g.asked[0].form, { client_id: 'client', client_secret: 'geheim', grant_type: 'authorization_code', code: 'CODE', redirect_uri: 'https://x/api/auth/google' });
  const q = g.asked[1];
  assert.equal(q.u, 'https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp'); assert.equal(q.auth, 'Bearer A1');
  assert.deepEqual([q.form.range.start.date, q.form.range.end.date, q.form.windowSizeDays], [{ year: 2026, month: 12, day: 2 }, { year: 2027, month: 1, day: 1 }, 1]);
});
test('the permission is stored so that nobody can read it without the secret', async () => {
  const g = google(); await g.connect();
  assert.deepEqual([...g.store.keys()], ['gsteps:1']);
  assert.ok(!/R1/.test(g.store.get('gsteps:1')) && !Buffer.from(g.store.get('gsteps:1'), 'base64url').includes('R1'));
  assert.equal((await g.make('another').route(1, 'GET', day, {}))[1].error, 'again');
});
test('after a restart, and after an hour, it gets a new key by itself', async () => {
  const g = google(); await g.connect();
  const api = g.make(); await api.steps(1, day);
  assert.deepEqual(g.asked[2].form, { client_id: 'client', client_secret: 'geheim', grant_type: 'refresh_token', refresh_token: 'R1' });
  g.time += 5 * 6e4; await api.steps(1, day); assert.equal(g.asked.length, 5, 'still good: only the steps are asked');
  g.time += 60 * 6e4; await api.steps(1, day); assert.equal(g.asked.length, 7);
});
test('asking again within seconds doesn’t bother Google', async () => {
  const g = google(); await g.connect(); const n = g.asked.length;
  assert.equal((await g.api.steps(1, day)).days.length, 2); assert.equal(g.asked.length, n);
  await g.api.steps(1, '2027-01-01'); assert.equal(g.asked.length, n + 1, 'a new day does');
});
test('a key that ended early is replaced once, before the person hears about it', async () => {
  const g = google(); await g.connect(); g.time += 6e4;
  g.steps = auth => (auth === 'Bearer A1' ? failed(401, 'ACCESS_TOKEN_EXPIRED') : null);
  assert.equal((await g.api.steps(1, day)).error, ''); assert.equal(g.asked.at(-1).auth, 'Bearer A2');
  g.time += 6e4; g.steps = () => failed(401, 'X');
  const n = g.asked.length; assert.equal((await g.api.steps(1, day)).error, 'again'); assert.equal(g.asked.length, n + 3, 'and it doesn’t go on forever');
});
test('each thing that can go wrong has its own answer', async () => {
  const after = async (o, change) => { const g = google(o); if (change) { await g.connect(); g.time += 2 * 36e5; change(g); return (await g.api.steps(1, day)).error; } return (await g.connect())[1]; };
  assert.deepEqual(await after({ scope: 'openid' }), { on: false, days: [], error: 'scope' });
  assert.deepEqual(await after({ refresh: '' }), { on: false, days: [], error: 'again' });
  assert.deepEqual(await after({ steps: () => failed(400, 'ACCOUNT_NOT_LINKED') }), { on: true, days: [], error: 'profile' });
  assert.deepEqual(await after({ token: () => reply(401, { error: 'invalid_client' }) }), { on: false, days: [], error: 'setup' });
  assert.equal(await after({}, g => { g.token = () => reply(400, { error: 'invalid_grant' }); }), 'again', 'permission taken away');
  assert.equal(await after({}, g => { g.steps = () => failed(403, 'SERVICE_DISABLED'); }), 'setup');
  assert.equal(await after({}, g => { g.steps = () => failed(403, 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'); }), 'scope');
  assert.equal(await after({}, g => { g.steps = () => reply(503, '<html>'); }), 'busy');
  assert.equal(await after({}, g => { g.fetch = 0; g.steps = () => { throw new TypeError('fetch failed'); }; }), 'busy');
  assert.equal(problem(429, { error: { code: 429 } }), 'busy');
});
test('a ticket works once, for ten minutes, and only where it began', async () => {
  const g = google(), post = b => g.api.route(1, 'POST', day, { redirect: 'r', ...b });
  assert.equal((await post({ ticket: 'made up', state: 'st' }))[0], 410);
  assert.equal((await post({ ticket: g.api.ticket('C', 'st'), state: 'other' }))[0], 410);
  const t = g.api.ticket('C', 'st'); assert.equal((await post({ ticket: t, state: 'st' }))[0], 200); assert.equal((await post({ ticket: t, state: 'st' }))[0], 410);
  const old = g.api.ticket('C', 'st'); g.time += 11 * 6e4; assert.equal((await post({ ticket: old, state: 'st' }))[0], 410);
});
test('turning it off forgets the permission here and at Google', async () => {
  const g = google(); await g.connect();
  assert.deepEqual(await g.api.route(1, 'DELETE', '', {}), [200, { on: false, days: [], error: '' }]);
  assert.equal(g.store.size, 0); assert.deepEqual([g.asked.at(-1).u, g.asked.at(-1).form], ['https://oauth2.googleapis.com/revoke', { token: 'R1' }]);
  assert.deepEqual((await g.api.route(1, 'GET', day, {}))[1], { on: false, days: [], error: '' });
});
test('each person has their own, and odd dates are refused', async () => {
  const g = google(); await g.connect();
  assert.equal((await g.api.steps(2, day)).on, false);
  for (const d of ['', 'x', '2026-13-45', '2026-11-01']) assert.equal((await g.api.route(1, 'GET', d, {}))[0], 400, d);
});
test('days without a count are left out', () => {
  assert.deepEqual(readDays({}), []); assert.deepEqual(readDays({ rollupDataPoints: [point('2026-01-02', 5), point('2026-01-01'), { steps: { countSum: '3' } }] }), [['2026-01-02', 5]]);
});
