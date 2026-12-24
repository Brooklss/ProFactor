// Push notifications: subscribe this device, send the rest-timer push when the app goes to the background.
import { apiFetch, getAuth, S, setSingle } from './store.js';

let serverKey = null;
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
  syncTz(true);
  return true;
}
export async function disablePush() {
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

// ---- rest timer push: scheduled only while the app is hidden (phone locked or another app open) ----
let restInfo = null, scheduled = false;
const send = (method, body) => {
  const a = getAuth(); if (!a?.token) return;
  fetch('/api/push/rest', { method, keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` }, body: JSON.stringify(body || {}) }).catch(() => { });
};
/** Tell the push layer when the current rest ends (end = ms timestamp, 0 = no rest running). body: () => text. */
export function setRestPush(end, body) {
  restInfo = end ? { end, body } : null;
  if (!end && scheduled) { send('DELETE'); scheduled = false; }
  else if (end && document.hidden) schedule();
}
function schedule() {
  if (!restInfo || S().settings?.notify?.rest === false || Notification?.permission !== 'granted') return;
  const sec = Math.round((restInfo.end - Date.now()) / 1000);
  if (sec < 2) return;
  send('POST', { in: sec, body: restInfo.body() });
  scheduled = true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) schedule();
  else if (scheduled) { send('DELETE'); scheduled = false; }
});
