// Steps from an Android phone or a watch, through Google Health (the app and service that used to be called Fitbit).
// A website can't read an Android phone's steps, but Google keeps each day's total in the person's own Google account.
// They allow it once; after that the app asks for the last days each time it's opened. Only step totals are read.
// The person who runs the server turns this on: see "Android steps" in the README.
import crypto from 'node:crypto';

const DAYS = 30, WAIT = 45e3;
export const SCOPE = 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly';
const fail = why => Object.assign(new Error('Google Health: ' + why), { why });
const plus = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
const civil = day => { const [year, month, d] = day.split('-').map(Number); return { date: { year, month, day: d }, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } }; };

/**
 * What went wrong, for the person:
 * again = allow it once more, scope = steps weren't ticked, profile = no Google Health account yet,
 * setup = the server's owner has something to do, busy = try later.
 */
export function problem(status, body) {
  const e = body?.error, text = JSON.stringify(body || '');
  if (typeof e === 'string') return e === 'invalid_grant' ? 'again' : status >= 500 || status === 429 ? 'busy' : 'setup'; // from the sign-in side
  if (/ACCOUNT_NOT_LINKED/.test(text)) return 'profile';
  if (/SERVICE_DISABLED|accessNotConfigured/.test(text)) return 'setup';
  if (/SCOPE_INSUFFICIENT|insufficient.{0,20}scope/i.test(text)) return 'scope';
  if (status === 401) return 'again';
  if (status === 403) return 'profile'; // an old Fitbit account that was never moved to Google
  return 'busy';
}

/** The daily totals in Google's answer: [['2026-12-31', 8421], …], oldest first. */
export const readDays = body => (body?.rollupDataPoints || []).map(p => {
  const d = p.civilStartTime?.date;
  return d ? [`${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`, Number(p.steps?.countSum) || 0] : null;
}).filter(x => x && x[1] > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** meta: { get(key), set(key, text), del(key) }, where each person's access is kept (encrypted). */
export function googleSteps({ id, secret, meta, fetch = globalThis.fetch, now = Date.now }) {
  const key = crypto.scryptSync(secret, 'profactor google health', 32);
  const lock = text => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv), b = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString('base64url'); };
  const unlock = text => { const b = Buffer.from(text, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
  const access = new Map(), last = new Map(), tickets = new Map(); // user → { token, exp }, user → { day, at, answer }, ticket → { code, state, exp }

  async function call(url, init) {
    let r, body = null;
    try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(12e3) }); } catch { throw fail('busy'); }
    try { body = await r.json(); } catch { }
    if (!r.ok) throw fail(problem(r.status, body));
    return body || {};
  }
  const token = params => call('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }) });
  async function open(user) {
    const a = access.get(user);
    if (a && a.exp > now() + 60e3) return a.token;
    let refresh; try { refresh = unlock(meta.get('gsteps:' + user)); } catch { throw fail('again'); } // the owner changed the secret
    const t = await token({ grant_type: 'refresh_token', refresh_token: refresh });
    access.set(user, { token: t.access_token, exp: now() + (t.expires_in || 3600) * 1e3 });
    return t.access_token;
  }

  const api = {
    /** What Google gave when the person said yes. The browser gets a ticket for it and brings that back, signed in. */
    ticket(code, state) {
      for (const [k, v] of tickets) if (v.exp < now()) tickets.delete(k);
      const t = crypto.randomBytes(24).toString('hex');
      tickets.set(t, { code, state, exp: now() + 6e5 });
      return t;
    },
    /** /api/steps/google: GET the days, POST a ticket to connect, DELETE to stop. Returns [status, answer]. */
    async route(user, method, day, body) {
      if (method === 'DELETE') { await api.off(user); return [200, { on: false, days: [], error: '' }]; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(Math.abs(Date.parse(day) - now()) < 3 * 864e5)) return [400, { error: 'Your phone’s date looks wrong' }];
      if (method === 'POST') {
        const t = tickets.get(body.ticket);
        tickets.delete(body.ticket);
        if (!t || t.exp < now() || t.state !== body.state) return [410, { error: 'That took too long. Tap Connect again.' }];
        try { await api.connect(user, t.code, String(body.redirect || '')); }
        catch (e) { if (!e.why) throw e; return [200, { on: api.connected(user), days: [], error: e.why }]; }
      }
      return [200, await api.steps(user, day)];
    },
    connected: user => !!meta.get('gsteps:' + user),
    /** The person said yes: `code` is what Google gave for it, `redirect` the address it was sent to. */
    async connect(user, code, redirect) {
      const t = await token({ grant_type: 'authorization_code', code, redirect_uri: redirect });
      if (!String(t.scope || '').split(' ').includes(SCOPE)) throw fail('scope');
      if (!t.refresh_token) throw fail('again');
      meta.set('gsteps:' + user, lock(t.refresh_token));
      access.set(user, { token: t.access_token, exp: now() + (t.expires_in || 3600) * 1e3 }); last.delete(user);
    },
    /** { on, days, error } for the 30 days up to `day`, the person's own date. */
    async steps(user, day) {
      if (!api.connected(user)) return { on: false, days: [], error: '' };
      const l = last.get(user);
      if (l && l.day === day && now() - l.at < WAIT) return l.answer;
      const ask = async () => readDays(await call('https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp', {
        method: 'POST', headers: { Authorization: 'Bearer ' + await open(user), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ range: { start: civil(plus(day, 1 - DAYS)), end: civil(plus(day, 1)) }, windowSizeDays: 1 }),
      }));
      try {
        // a token can end early: get a new one once before asking the person
        const days = await ask().catch(e => { if (e.why !== 'again' || !access.delete(user)) throw e; return ask(); });
        const answer = { on: true, days, error: '' };
        last.set(user, { day, at: now(), answer });
        return answer;
      } catch (e) { if (!e.why) throw e; return { on: true, days: [], error: e.why }; }
    },
    /** Forgets the access here and at Google. */
    async off(user) {
      let refresh = ''; try { refresh = unlock(meta.get('gsteps:' + user)); } catch { }
      meta.del('gsteps:' + user); access.delete(user); last.delete(user);
      if (refresh) await call('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refresh }) }).catch(() => { });
    },
  };
  return api;
}
