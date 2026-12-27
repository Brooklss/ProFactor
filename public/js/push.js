// Push notifications: subscribe this device, and send a workout's alerts when the app goes to the background.
import { apiFetch, getAuth, S, setSingle } from './store.js';

let serverKey = null;
const ON_KEY = 'pf:push'; // when this phone last signed up
export const setPushKey = k => { serverKey = k || null; };
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** 'ok' | 'denied' | 'off' | 'install' (iOS needs the home-screen app) | 'unsupported' | 'signin' */
export async function pushStatus() {
  if (!getAuth()) return 'signin';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS && !standalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'ok' : 'off';
}

const keyBytes = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };

/** Must be called from a tap (iOS only shows the permission prompt for a user gesture). */
export async function enablePush() {
  if (!serverKey) { const c = await fetch('/api/config').then(r => r.json()).catch(() => ({})); serverKey = c.pushKey; }
  if (!serverKey) throw new Error('Push is not available on this server');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked. Allow them in iPhone Settings › Notifications › ProFactor.' : 'Permission was not given');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey), want = keyBytes(serverKey);
    if (cur.length !== want.length || cur.some((b, i) => b !== want[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(serverKey) });
  await apiFetch('/api/push/subscribe', { method: 'POST', body: sub.toJSON() });
  try { localStorage.setItem(ON_KEY, String(Date.now())); } catch { }
  syncTz(true);
  return true;
}
export async function disablePush() {
  localStorage.removeItem(ON_KEY);
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await apiFetch('/api/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => { }); await sub.unsubscribe(); }
}
export const testPush = () => apiFetch('/api/push/test', { method: 'POST', body: {} });

/** Keep the server's copy of this device's time zone right, so reminders arrive at local time. */
export function syncTz(force) {
  const st = S().settings || {};
  const tz = new Date().getTimezoneOffset();
  if (force || (st.notify && st.tz !== tz)) setSingle('settings', { ...st, tz });
}

/** iPhone sometimes drops a subscription, and then nothing arrives any more. Once a day, and whenever it is gone, sign this
 *  phone up again. Only if notifications were turned on here. */
export async function healPush() {
  try {
    if (!getAuth() || !serverKey || !allowed()) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(), last = Number(localStorage.getItem(ON_KEY)) || 0;
    if (sub ? Date.now() - last > 864e5 : last) await enablePush();
  } catch { }
}
const allowed = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission === 'granted';

// ---- workout notifications: sent only while the app is hidden (phone locked or another app open) ----
// iPhone freezes a hidden app, so on the way out everything still to come is handed to the server, which sends it on time.
const plans = [];
let scheduled = false;
const send = (method, body) => {
  const a = getAuth(); if (!a?.token) return;
  fetch('/api/push/rest', { method, keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` }, body: JSON.stringify(body || {}) }).catch(() => { });
};
/** plan: () => what is still to come, as [{ at: ms timestamp, title, body, url }]. Asked for when the app is left. */
export const whenAway = plan => { plans.push(plan); };
function schedule() {
  if (S().settings?.notify?.rest === false || !allowed()) return;
  const t = Date.now(), cues = plans.flatMap(p => { try { return p() || []; } catch { return []; } }).filter(c => c.at - t > 1500).sort((a, b) => a.at - b.at).slice(0, 80);
  if (!cues.length) return;
  send('POST', { cues: cues.map(({ at, title, body, url }) => ({ in: Math.round((at - t) / 100) / 10, title, body, url })) });
  scheduled = true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) schedule();
  else if (scheduled) { send('DELETE'); scheduled = false; }
});
