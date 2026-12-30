// Where the phone is: starts GPS, starts it again when it goes quiet, and knows what is wrong and how to fix it.
// The route itself is worked out in geo.js. In the Android app the phone's GPS comes straight from the app, also when it is locked.
import { inApp, say, hear } from './native.js';

/** Fixes this good (metres) are always used. When there are none for a while, worse ones are better than an empty run. */
const GOOD = 40, POOR = 100, POOR_AFTER = 12000;
/** Phones that only share an approximate location are off by a kilometre or more, for good. */
const VAGUE = 500, VAGUE_AFTER = 8000;

export const usable = (acc, sinceGood) => acc <= GOOD || (acc <= POOR && sinceGood > POOR_AFTER);

/**
 * Turns the time on a fix into this phone's time, or null for an old fix the phone had lying around. Some phones stamp satellite
 * fixes with a clock that is minutes, or 19 years, off. Such fixes all looked older than the run and none were counted.
 * The same delay fix after fix is a wrong clock. One late fix is an old one, and many at once are what piled up while the phone slept.
 */
export function fixClock() {
  const fine = off => off >= -1500 && off <= 5000;
  let lag = null, same = null, last = 0;
  return (stamp, now) => {
    if (!(stamp > 0)) return now;
    const off = now - stamp;
    if (!same || Math.abs(off - same.off) > 2000) same = { off, n: 1, from: now };
    else if (stamp !== last) { same.n++; same.off = Math.min(same.off, off); }
    last = stamp;
    if (fine(off)) { if (lag === null) lag = 0; return Math.min(stamp, now); }
    if (lag === null ? same.n > 2 : same.n > 3 && now - same.from > 4000) lag = same.off;
    return lag !== null ? Math.min(stamp + lag, now) : off < 0 ? now : null;
  };
}

/** problem: '' | 'searching' | 'blocked' | 'vague' | 'off' (location is turned off) | 'none' (this device or page can't use GPS) */
export const gps = { on: false, fix: null, problem: '', more: false }; // more: another fix follows straight away
let watch = null, tell = () => { }, clock = fixClock(), began = 0, heard = 0, goodAt = 0, sharpAt = 0, ever = false, asked = false;

const listen = () => navigator.geolocation.watchPosition(got, refused, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
const drop = () => { if (watch != null && !inApp) navigator.geolocation.clearWatch(watch); watch = null; };

/** onChange(fix | null, use): use says whether the fix is good enough for the route.
 *  since: in the Android app, also get what was recorded after this time (ms) while this page wasn't there. quiet: don't ask for permission. */
export function startGPS(onChange, since = 0, quiet = false) {
  if (onChange) tell = onChange;
  gps.on = true;
  if (watch != null) return;
  if (inApp) { began = heard = Date.now(); goodAt = sharpAt = since || began; watch = 'app'; say('gps', { on: true, since, quiet }); return; }
  if (!('geolocation' in navigator) || !window.isSecureContext) { gps.problem = 'none'; tell(null); return; }
  if (gps.problem === 'blocked') gps.problem = '';
  began = heard = goodAt = sharpAt = Date.now(); asked = false;
  watch = listen();
}
export function stopGPS() { drop(); if (inApp && gps.on) say('gps', { on: false }); gps.on = false; gps.fix = null; gps.problem = ''; clock = fixClock(); }
/** Phones leave GPS asleep after the app was in the background, and permission may have been given meanwhile. */
export function wakeGPS() { if (gps.on) { drop(); startGPS(null, gps.fix?.t || 0, true); } }

function got(pos) {
  const c = pos.coords, now = Date.now(), t = clock(pos.timestamp, now);
  if (t == null) return;
  asked = false;
  take({ t, at: now, lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, altAcc: c.altitudeAccuracy });
}
function take(fix) {
  if (gps.fix && fix.t < gps.fix.t) return;
  heard = Date.now(); ever = true;
  const use = usable(fix.acc, fix.t - goodAt);
  if (fix.acc <= GOOD) goodAt = fix.t;
  if (fix.acc < VAGUE) sharpAt = fix.t;
  gps.problem = fix.t - sharpAt > VAGUE_AFTER ? 'vague' : '';
  gps.fix = fix;
  tell(fix, use);
}
// each fix from the Android app: [time, lat, lon, accuracy, altitude, altitude accuracy]
const fromApp = ([t, lat, lon, acc, alt, altAcc]) => take({ t, at: t, lat, lon, acc, alt, altAcc });
hear('fixes', m => { if (gps.on) m.list.forEach((f, i) => { gps.more = i < m.list.length - 1; fromApp(f); }); });
hear('gps', m => { if (gps.on) { gps.problem = m.problem; tell(null); } });
function refused(e) {
  if (e.code !== 1) return checkGPS(); // no signal right now: it keeps trying by itself
  drop();
  const blocked = () => { if (watch == null && gps.on) { gps.problem = 'blocked'; tell(null); } };
  if (asked) return blocked();
  // an iPhone home-screen app is sometimes refused although location is allowed, and then a second way of asking works
  asked = true;
  navigator.geolocation.getCurrentPosition(() => { if (gps.on && watch == null) { startGPS(); asked = true; } }, blocked, { timeout: 15000, maximumAge: 60000 });
}

/** Call now and then while GPS matters. Asks again if nothing arrived for a while: phones sometimes just stop sending. */
export function checkGPS(now = Date.now()) {
  if (!gps.on || watch == null || document.hidden) return;
  const quiet = now - heard;
  if (quiet > 15000 && !gps.problem) { gps.problem = 'searching'; tell(null); }
  // a permission question may still be on the screen before the first fix, so wait longer then
  if (now - Math.max(heard, began) > (inApp ? 90000 : ever ? 20000 : 60000)) {
    began = now;
    if (inApp) return say('gps', { on: true, since: gps.fix?.t || 0, quiet: true });
    const old = watch; watch = listen(); navigator.geolocation.clearWatch(old);
  }
}
/** 'ok' | 'weak' | 'bad': for the little GPS sign. */
export const gpsState = (now = Date.now()) => (['blocked', 'vague', 'off', 'none'].includes(gps.problem) ? 'bad' : gps.fix && gps.fix.acc <= GOOD && now - gps.fix.at < 15000 ? 'ok' : 'weak');

// ---------- what to do about it ----------
/** ua: the browser's user agent, touch: how many fingers its screen takes. */
export function phoneKind(ua, touch = 0) {
  if (/iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iphone';
  return /Android/.test(ua) ? 'android' : 'computer';
}
/** Links tapped in these open in the app's own little browser, which has no location. */
const INSIDE = /FBAN|FBAV|Instagram|Snapchat|TikTok|musical_ly|BytedanceWebview|Line\/|MicroMessenger|; wv\)/;

/** { title, steps } for a problem, or null if there is nothing to do. */
export function gpsHelp(problem, ua, touch = 0) {
  const kind = phoneKind(ua, touch), own = /ProFactorApp/.test(ua), inside = !own && INSIDE.test(ua);
  if (problem === 'off') return { title: 'Location is turned off', steps: ['Turn on Location on your phone, then come back.'], fix: 'location', label: 'Turn it on' };
  if (own && problem === 'blocked') return { title: 'Location is blocked', steps: ['Tap Open settings › Permissions › Location.', 'Choose Allow only while using the app, with Use precise location on.'], fix: 'app', label: 'Open settings' };
  if (own && problem === 'vague') return { title: 'Precise location is off', steps: ['Your phone only shares roughly where you are, which can’t draw a route.', 'Tap Open settings › Permissions › Location and turn on Use precise location.'], fix: 'app', label: 'Open settings' };
  if (problem === 'searching') return { title: 'Looking for GPS', steps: ['Go outside, or stand near a window.', 'Check that Location is turned on in your phone’s settings.'] };
  if ((problem === 'blocked' || problem === 'none') && inside) return { title: 'GPS doesn’t work in here', steps: [`ProFactor is open inside another app. Open it in ${kind === 'iphone' ? 'Safari' : 'Chrome'} instead.`] };
  if (problem === 'none') return { title: 'No GPS here', steps: ['This browser can’t use your location. Open ProFactor on your phone.'] };
  if (problem === 'blocked') return {
    title: 'Location is blocked',
    steps: kind === 'iphone' ? ['Open iPhone Settings › Privacy & Security › Location Services, and turn it on.', 'Tap Safari Websites there. Choose While Using the App and turn on Precise Location.', 'Close ProFactor fully, open it again and tap Allow.']
      : kind === 'android' ? ['Turn on Location on your phone.', 'Hold the ProFactor icon › App info › Permissions › Location. Choose Allow, with Use precise location on.', 'In Chrome: tap the sign left of the address › Permissions › Location.']
        : ['Allow location for this page, next to the address.'],
  };
  if (problem === 'vague') return kind === 'computer' ? { title: 'This device has no GPS', steps: ['Use your phone to track a route.'] } : {
    title: 'Precise location is off', steps: [
      'Your phone only shares roughly where you are, which can’t draw a route.',
      kind === 'iphone' ? 'Open iPhone Settings › Privacy & Security › Location Services › Safari Websites and turn on Precise Location.' : 'Hold the ProFactor or Chrome icon › App info › Permissions › Location and turn on Use precise location.'],
  };
  return null;
}
