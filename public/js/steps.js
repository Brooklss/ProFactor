// Steps from an Android phone. The app reads them from Health Connect (Android's Apple Health) or from the phone's own step
// counter each time ProFactor is opened. They're saved like the ones the iPhone Shortcut sends, so calories follow them.
import { inApp, app, ask } from './native.js';
import { S, put, batch, isOnboarded } from './store.js';
import { today, addDays } from './util.js';

/** The installed app can read steps. */
export const canStep = () => inApp && app.version >= 2;
/** connect, counter: 'yes', 'get' (install or update it first) or ''. way: the one in use, 'connect' or 'phone'. on: it's allowed. counts: Health Connect counts by itself here. */
export const phone = { ready: false, connect: '', counter: '', way: '', on: false, counts: false, found: 0, at: 0, error: '' };
/** Where a day's count came from. */
export const stepSource = rec => rec?.source || 'Apple Health';

/**
 * days: [['2026-12-31', 8421], …] from the phone; have: the records there are; since: the day it was connected.
 * Returns the records to save. The day counting began is only part of a day, so it's shown but never used for calories (src 'part').
 */
export function newSteps(days, have, { day, since = '', source = '', now = Date.now() }) {
  const good = days.filter(([d, n]) => n >= 1 && n <= 150000 && d <= day).sort((a, b) => (a[0] < b[0] ? -1 : 1)), out = [];
  const part = good.length && good[0][0] === since ? since : '';
  for (const [date, count] of good) {
    const n = Math.round(count), cur = have[date], ours = cur?.src === 'health', over = date < day;
    if (cur?.del || (date === part && cur?.n >= n)) continue;
    if (cur && !ours && cur.src !== 'part' && date < addDays(day, -3)) continue; // typed in by hand, long before
    if (date === part && !ours) { out.push({ date, n, src: 'part', source }); continue; }
    if (ours && cur.n === n && (over ? cur.done : cur.live === n)) continue;
    // `live`, `at` and `done` mean the same as in lib/health.js
    out.push({ ...(ours && cur.live ? { live: cur.live, at: cur.at } : {}), date, n, src: 'health', source, ...(over ? { done: true } : { live: n, at: now }) });
  }
  return out;
}

const tell = () => window.dispatchEvent(new Event('pf:steps'));
function take(m) {
  Object.assign(phone, { ready: true, connect: m.connect || '', counter: m.counter || '', way: m.way || '', on: !!m.on, counts: !!m.counts, error: m.error || '', found: (m.days || []).length, at: Date.now() });
  if (phone.on && m.days && isOnboarded()) {
    const recs = newSteps(m.days, S().steps, { day: today(), since: m.since, source: phone.way === 'connect' ? 'Health Connect' : 'your phone' });
    if (recs.length) batch(() => recs.forEach(r => put('steps', r.date, r)));
  }
  tell();
  return phone;
}
let busy = null;
/** Gets the newest counts. Does nothing in a browser, or until steps are connected. */
export const pullSteps = () => (!canStep() ? Promise.resolve(phone)
  : busy ||= Promise.race([ask('steps').then(take), new Promise(r => setTimeout(r, 15000, phone))]).finally(() => { busy = null; }));
export const connectSteps = way => ask('stepsOn', { way }).then(take);
export const stopSteps = () => ask('stepsOff').then(take);
