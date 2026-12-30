// Web Push with no dependencies: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291),
// using only node:crypto. Works with Apple (iOS 16.4+ home-screen apps), Google and Mozilla push services.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const b64u = buf => Buffer.from(buf).toString('base64url');
const unb64u = s => Buffer.from(String(s), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** Load the server's VAPID key pair from dataDir/vapid.json, creating it on first run. */
// The key lives in the database (so it survives hosts that wipe the disk); an older data/vapid.json is moved in.
export function loadVapid(dataDir, store) {
  const file = path.join(dataDir, 'vapid.json');
  let jwk;
  try { jwk = JSON.parse(store?.get() || 'null'); } catch { }
  if (!jwk?.d) try { jwk = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { }
  if (!jwk?.d) {
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    jwk = privateKey.export({ format: 'jwk' });
  }
  if (store) { if (!store.get()) store.set(JSON.stringify(jwk)); }
  else fs.writeFileSync(file, JSON.stringify(jwk), { mode: 0o600 });
  const privateKey = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  const publicRaw = Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]);
  return { privateKey, publicKey: b64u(publicRaw) };
}

function vapidHeader(vapid, endpoint, subject) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: vapid.privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${vapid.publicKey}`;
}

/** Encrypt a payload for one subscription (RFC 8291). `fixed` is only for test vectors. */
export function encrypt(payload, p256dh, auth, fixed = {}) {
  const uaPublic = unb64u(p256dh), authSecret = unb64u(auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (fixed.asPrivate) ecdh.setPrivateKey(unb64u(fixed.asPrivate)); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = fixed.salt ? unb64u(fixed.salt) : crypto.randomBytes(16);
  // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0 || ua_public || as_public, 32)
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

/** What a workout still has to say while the app is hidden, from the phone: [{ in: seconds, title, body, url }], checked and in order.
 *  Older versions of the app send one { in, body } for the end of a rest. */
export function awayCues(b) {
  const list = Array.isArray(b?.cues) ? b.cues : [{ in: b?.in, body: b?.body }], text = (v, n, or) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : or);
  return list.slice(0, 80).map(c => ({ in: Number(c?.in), title: text(c?.title, 60, 'Rest is over 💪'), body: text(c?.body, 120, 'Time for your next set.'), url: c?.url === '/#train' ? '/#train' : '/#lift' }))
    .filter(c => c.in >= 0.5 && c.in <= 4 * 3600).sort((x, y) => x.in - y.in);
}

/** Keeps what is still to come for each user and hands every cue to push(user, cue) on time. A new list replaces the old one. */
export function awayTimers(push) {
  const timers = new Map(), clear = user => { (timers.get(user) || []).forEach(clearTimeout); timers.delete(user); };
  return { clear, set(user, cues) { clear(user); timers.set(user, cues.map(c => setTimeout(() => push(user, c), c.in * 1000))); } };
}

/** Google can say a phone is gone for the first seconds after it signed up. So for a new one, ask again before believing it. */
export async function patiently(send, isNew, waits = [4000, 8000, 15000]) {
  let st = await send();
  for (const ms of waits) {
    if (!isNew || (st !== 404 && st !== 410)) break;
    await new Promise(r => setTimeout(r, ms)); st = await send();
  }
  return st;
}
/** Send one push. Resolves to the HTTP status (201 = queued, 404/410 = subscription is gone). */
export async function sendPush(vapid, sub, data, { subject = 'mailto:noreply@profactor.app', ttl = 86400, urgency = 'normal', topic } = {}) {
  const body = encrypt(JSON.stringify(data), sub.p256dh, sub.auth);
  const headers = {
    Authorization: vapidHeader(vapid, sub.endpoint, subject),
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
    TTL: String(ttl), Urgency: urgency,
  };
  if (topic) headers.Topic = topic.replace(/[^\w-]/g, '').slice(0, 32);
  const res = await fetch(sub.endpoint, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
  return res.status;
}
