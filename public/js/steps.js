// Steps from an Android phone or a watch. A web page can't read them, so they come from Google Health, where Google keeps each
// day's total (lib/ghealth.js asks for them). They're saved like the ones the iPhone Shortcut sends, so calories follow them.
import { S, put, batch, getAuth, apiFetch, isOnboarded } from './store.js';
import { today, addDays } from './util.js';

/** Where a day's count came from. */
export const stepSource = rec => rec?.source || 'Apple Health';

/**
 * days: the last 30, [['2026-12-31', 8421], …]; have: the records there are. Returns the records to save.
 * A first day with none before it is when counting began, so it's part of a day: shown, but never used for calories (src 'part').
 */
export function newSteps(days, have, { day, source = '', now = Date.now() }) {
  const good = days.filter(([d, n]) => n >= 1 && n <= 150000 && d <= day).sort((a, b) => (a[0] < b[0] ? -1 : 1)), out = [];
  const part = good.length && good[0][0] > addDays(day, -29) ? good[0][0] : '';
  for (const [date, count] of good) {
    const n = Math.round(count), cur = have[date], ours = cur?.src === 'health', over = date < day;
    if (cur?.del || (date === part && cur?.n >= n)) continue;
    if (cur && cur.source !== source && cur.src !== 'part' && date < addDays(day, -3)) continue; // typed in or from another phone, long before
    if (date === part && !ours) { out.push({ date, n, src: 'part', source }); continue; }
    if (ours && cur.n === n && (over ? cur.done : cur.live === n)) continue;
    // `live`, `at` and `done` mean the same as in lib/health.js
    out.push({ ...(ours && cur.live ? { live: cur.live, at: cur.at } : {}), date, n, src: 'health', source, ...(over ? { done: true } : { live: n, at: now }) });
  }
  return out;
}

// ---------- Google Health ----------
const uid = () => getAuth()?.user?.id;
/** The server can do it (its owner set it up). */
export const canGoogle = () => { try { return !!JSON.parse(localStorage.getItem('pf:cfg'))?.googleSteps; } catch { return false; } };
/** This person connected it, here or on another device. */
export const googleOn = () => !!uid() && localStorage.getItem('pf:gsteps') === String(uid());
/** The last answer. error: see problem() in lib/ghealth.js. */
export const google = { user: 0, at: 0, found: 0, error: '' };

const fresh = () => window.dispatchEvent(new Event('pf:steps'));
/** Ask the server and save what it answers, unless someone else signed in meanwhile. */
async function ask(opts) {
  const me = uid(), r = await apiFetch('/api/steps/google?day=' + today(), opts);
  if (uid() !== me) return;
  Object.assign(google, { user: me, at: Date.now(), found: r.days.length, error: r.error || '' });
  if (r.on) localStorage.setItem('pf:gsteps', uid()); else localStorage.removeItem('pf:gsteps');
  const recs = r.on ? newSteps(r.days, S().steps, { day: today(), source: 'Google Health' }) : [];
  if (recs.length) batch(() => recs.forEach(x => put('steps', x.date, x)));
  fresh();
}
let busy = null;
/** Gets the newest counts. The first time it also finds out if they were connected on another device. */
export function pullSteps(now = false) {
  if (!uid() || !canGoogle() || !isOnboarded() || !navigator.onLine) return Promise.resolve();
  if (!now && google.user === uid() && (!googleOn() || Date.now() - google.at < 6e4)) return Promise.resolve();
  return busy ||= ask().catch(() => { if (googleOn()) { Object.assign(google, { at: Date.now(), error: 'busy' }); fresh(); } }).finally(() => { busy = null; });
}
/** Back from Google, which gave the server a code for this ticket. */
export const connectGoogle = (ticket, state) => ask({ method: 'POST', body: { ticket, state, redirect: location.origin + '/api/auth/google' } });
export const stopGoogle = () => ask({ method: 'DELETE' });
