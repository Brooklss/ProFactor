// Cardio: GPS runs (pick a run type, one Start button, live distance/time/pace/calories),
// cardio machines with an intensity timer, and a shareable finish card with the route on a street map.
import { S, get, add } from '../store.js';
import { A, mount, sheet, sheetHead, toast, icon, iconPath, seg, confirmBox } from '../ui.js';
import { esc, num, r0, r1, dstr, uid } from '../util.js';
import { sound, holdScreen, screenHeld, startTrack, endTrack, cue } from '../fx.js';
import { whenAway } from '../push.js';
import { inApp, say } from '../native.js';
import { wantsApp, openAndroidApp } from './android.js';
import { currentWeight, kcalDay } from '../calc.js';
import { noteCalories } from './stepcal.js';
import { feed, metres, simplify, fitView } from '../geo.js';
import { gps, startGPS, stopGPS, wakeGPS, checkGPS, gpsState, gpsHelp, phoneKind } from '../gps.js';
import { drawStreets, drawRoute, drawRouteMap, liveMap, MAP_CREDIT } from '../map.js';

// ---------- units + formatting ----------
const KM_MI = 1.609344;
const metric = () => S().profile?.units === 'metric';
const distU = () => (metric() ? 'km' : 'mi');
const unitM = () => (metric() ? 1000 : 1609.344);
const toU = km => (metric() ? km : km / KM_MI);
const kgNow = () => currentWeight() || S().profile?.weightKg || 75;
const pad2 = n => String(n).padStart(2, '0');
export function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
}
/** pace as m:ss per km or mile */
export function fmtPace(sec, km) {
  if (!km || km < 0.01 || !sec) return '–';
  const p = sec / toU(km);
  if (p > 60 * 60) return '–';
  return `${Math.floor(p / 60)}:${pad2(Math.round(p % 60) === 60 ? 59 : Math.round(p % 60))}`;
}
const tempTxt = c => (c == null ? '' : metric() ? `${r0(c)}°C` : `${r0(c * 9 / 5 + 32)}°F`);
const WX = c => c == null ? '' : c === 0 ? 'Clear' : c <= 3 ? 'Partly cloudy' : c <= 48 ? 'Foggy' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Storm';

// ---------- run types ----------
// zone = typical heart-rate zone (for weekly training stats); terrain = extra effort for rough ground
export const RUN_TYPES = [
  { id: 'easy', label: 'Easy run', desc: 'Conversational pace. Most of your running', zone: 2 },
  { id: 'jog', label: 'Jog', desc: 'Relaxed and slower than easy', zone: 2 },
  { id: 'recovery', label: 'Recovery run', desc: 'Very easy, the day after a hard session', zone: 1 },
  { id: 'long', label: 'Long run', desc: 'Your longest run of the week, steady', zone: 2 },
  { id: 'tempo', label: 'Tempo run', desc: 'Comfortably hard for 20–40 minutes', zone: 4 },
  { id: 'intervals', label: 'Intervals', desc: 'Hard repeats with easy jogs. Tap Lap each rep', zone: 4, hiit: true, laps: true },
  { id: 'sprints', label: 'Sprints', desc: 'All-out short efforts. Tap Lap each sprint', zone: 5, hiit: true, laps: true },
  { id: 'fartlek', label: 'Fartlek', desc: 'Speed play: surge whenever you feel like it', zone: 3, hiit: true },
  { id: 'hills', label: 'Hill repeats', desc: 'Hard uphill, easy jog down. Tap Lap each hill', zone: 4, hiit: true, laps: true },
  { id: 'race', label: 'Race / time trial', desc: 'Everything you’ve got over a set distance', zone: 4 },
  { id: 'trail', label: 'Trail run', desc: 'Off-road, hills and rough ground', zone: 3, terrain: 1.1 },
  { id: 'walk', label: 'Walk', desc: 'Everyday walking', zone: 1, walk: true, mod: 'Walk' },
  { id: 'powerwalk', label: 'Power walk', desc: 'Brisk walking with arm drive', zone: 2, walk: true, mod: 'Walk' },
  { id: 'hike', label: 'Hike', desc: 'Trails and climbs', zone: 2, walk: true, mod: 'Hike', terrain: 1.15 },
];
const runType = id => RUN_TYPES.find(t => t.id === id) || RUN_TYPES[0];

// ---------- calories ----------
// ACSM metabolic equations: running VO2 = 0.2·v + 0.9·v·grade + 3.5, walking 0.1·v + 1.8·v·grade + 3.5 (v in m/min)
function segKcal(dM, dtS, dAlt, kg, t) {
  if (dtS <= 0) return 0;
  const v = dM / dtS * 60;
  const g = dM > 5 ? Math.max(-0.05, Math.min(0.25, dAlt / dM)) : 0;
  const walking = t.walk ? v < 150 : v < 110;
  const vo2 = walking ? 0.1 * v + 1.8 * v * g + 3.5 : 0.2 * v + 0.9 * v * g + 3.5;
  return vo2 * kg / 1000 * 5 * dtS / 60 * (t.terrain || 1);
}
/** Heat and cold both cost extra energy (sweating, shivering, heavier clothes). */
export function tempFactor(c) {
  if (c == null) return 1;
  if (c > 24) return 1 + Math.min(0.12, (c - 24) * 0.012);
  if (c < 4) return 1 + Math.min(0.08, (4 - c) * 0.008);
  return 1;
}

// ---------- weather (Open-Meteo: free, no account; location rounded to ~1 km) ----------
async function fetchWeather(lat, lon) {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m`;
    const j = await (await fetch(u)).json();
    const c = j.current; if (!c) return null;
    return { c: c.temperature_2m, feels: c.apparent_temperature, hum: c.relative_humidity_2m, code: c.weather_code, wind: c.wind_speed_10m };
  } catch { return null; }
}

// ---------- screen stays on during a session ----------
const keepAwake = () => holdScreen('cardio', true), letSleep = () => holdScreen('cardio', false);
let leftAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { leftAt = Date.now(); saveRun(true); return; }
  if (R || M) keepAwake();
  wakeGPS(); // also when it was blocked: they may be back from the settings
  const away = (Date.now() - leftAt) / 1000;
  refreshRun();
  if (!inApp && activeRun() && !R.paused && leftAt && away > 30) toast(`GPS was off for ${fmtTime(away)} while you were away. That part is a straight line.`, null, { ms: 7000 });
});

// =====================================================================
// GPS RUN
// =====================================================================
const RUN_KEY = 'pf:run';
let R = (() => { try { return JSON.parse(localStorage.getItem(RUN_KEY)); } catch { return null; } })();
const G = { weather: null, wxBusy: false };
let runSheet = null, runTick = null, lastSave = 0;
// iPhone and Android stop GPS for a web app you leave, so say so before too much of the run is missed
whenAway(() => (!inApp && activeRun() && !R.paused ? [{ at: Date.now() + 20000, title: 'Your run isn’t being tracked', body: 'GPS stops while ProFactor isn’t on screen. Open it to carry on.', url: '/#train' }] : []));
const saveRun = (force) => { if (!R || gps.more) return; if (force || Date.now() - lastSave > 4000) { lastSave = Date.now(); try { localStorage.setItem(RUN_KEY, JSON.stringify(R)); } catch { } } };
export const activeRun = () => (R && !R.done ? R : null);
const movingSec = (now = Date.now()) => R ? Math.max(0, (now - R.start - R.pausedMs - (R.paused ? now - R.pausedAt : 0)) / 1000) : 0;

/** The Android app keeps GPS going while the phone is locked, and shows this on the lock screen. */
let toldApp = '';
function keepTracking() {
  if (!inApp) return;
  const title = activeRun() ? runType(R.type).label : '', text = title && `${R.paused ? 'Paused · ' : ''}${num(toU(R.dist / 1000), 2)} ${distU()}`;
  if (title + text !== toldApp) { toldApp = title + text; say('track', { on: !!title, title, text }); }
}
/** What the app recorded while this page wasn't there is still to be added to the run. */
const recordedSince = () => (activeRun() ? R.flt?.t || R.start : 0);
/** use: good enough for the route. Without a fix, only something about GPS changed. */
function onFix(fix, use) {
  if (fix && !G.weather && !G.wxBusy) { G.wxBusy = true; fetchWeather(fix.lat, fix.lon).then(w => { G.weather = w; G.wxBusy = false; if (R && !R.weather) R.weather = w; refreshRun(); }); }
  if (!fix || !use || !R || R.done || R.paused || fix.t < R.start) { refreshRun(); return; }
  const t = fix.t, t0 = runType(R.type), last = R.pts[R.pts.length - 1];
  const step = feed(R, fix, { walk: !!t0.walk, last, restart: !!R.brk });
  R.brk = false;
  if (!step) { refreshRun(); return; } // standing still, or a GPS jump
  const { p, d, dt } = step;
  R.pts.push(p);
  if (d && dt) {
    R.dist += d;
    R.kcal += segKcal(d, dt, p[3] != null && last[3] != null ? p[3] - last[3] : 0, kgNow(), t0);
  }
  // splits every km / mile
  while (R.dist >= (R.splits.length + 1) * unitM()) {
    const now = movingSec(t);
    const prev = R.splits[R.splits.length - 1] || 0;
    R.splits.push(Math.round(now));
    if (Date.now() - t < 15000) { buzz(); sound('split'); } // not for what was recorded while the app was closed
  }
  saveRun(); refreshRun();
}
const buzz = () => { try { if (S().settings.haptics !== false) navigator.vibrate?.(60); } catch { } };

/** Ask for the run type, warm up GPS, then one Start button. */
export function openRunSetup() {
  if (activeRun()) return openRunLive();
  startGPS(onFix, recordedSince());
  const st = { type: localStorage.getItem('pf:runType') || 'easy' };
  const s = sheet(sh => {
    return `${sheetHead('Outdoor run', sh)}<div class="pad">
      <div class="row between" style="margin-bottom:10px"><span class="gps wait">Finding GPS…</span><span class="muted small gps-wx"></span></div>
      <div class="gps-help"></div>
      <div class="section-label">What kind of run?</div>
      <div class="run-types">${RUN_TYPES.map(t => `<button class="run-type ${t.id === st.type ? 'on' : ''}" data-a="${A(() => { st.type = t.id; sh.update(); })}"><b>${t.label}</b><span>${t.desc}</span></button>`).join('')}</div>
      <div class="run-go-dock"><button class="run-go" data-a="${A(() => { localStorage.setItem('pf:runType', st.type); sh.close(); beginRun(st.type); })}"><span>Start</span></button></div>
      <p class="muted tiny center">${inApp ? 'You can lock your phone or use other apps while you run.' : `Don’t lock your phone or switch apps while you run, because GPS stops when you do. The screen stays on by itself. For your pocket, tap Pocket after you start.${wantsApp() ? ` <button class="link" data-a="${A(openAndroidApp)}">The Android app</button> tracks with your phone locked.` : ''}`}</p></div>`;
  }, { full: true, onClose: () => { if (!activeRun()) setTimeout(() => { if (!activeRun()) stopGPS(); }, 300); } });
  runSheet = s; s.afterRender = () => paintSetup(s.body);
  clearInterval(runTick); runTick = setInterval(() => { if (s.closed) { clearInterval(runTick); return; } if (!activeRun()) { checkGPS(); paintSetup(s.body); } }, 1000);
}
/** Only the GPS line changes while you choose. Redrawing the whole page took the Start button away from under your finger. */
function paintSetup(root) {
  const sign = root.querySelector('.gps'), f = gps.fix, state = gpsState(), h = gpsNote(); if (!sign) return;
  sign.className = 'gps ' + GPS_CLS[state];
  sign.textContent = state === 'bad' ? h.title : state === 'ok' ? `GPS ready · ±${r0(f.acc)} m` : `Finding GPS${f ? ` · ±${r0(f.acc)} m` : '…'}`;
  root.querySelector('.gps-wx').textContent = G.weather ? `${tempTxt(G.weather.c)} · ${WX(G.weather.code)}` : '';
  paintHelp(root);
}
const GPS_CLS = { ok: 'ok', weak: 'wait', bad: 'bad' };
/** What is wrong and what to do about it: GPS first, then a screen that won't stay on. */
function gpsNote() {
  const h = gpsHelp(gps.problem, navigator.userAgent, navigator.maxTouchPoints);
  if (h || inApp || !activeRun() || R.paused || Date.now() - screenAt < 4000 || screenHeld()) return h;
  const kind = phoneKind(navigator.userAgent, navigator.maxTouchPoints);
  return kind === 'computer' ? null : { title: 'Your screen may turn off', steps: kind === 'iphone'
    ? ['GPS stops when it does. Open iPhone Settings › Display & Brightness › Auto-Lock and choose Never while you run.', 'Turn off Low Power Mode too.']
    : ['GPS stops when it does. In your phone’s settings, open Display › Screen timeout and choose the longest time.', 'Turn off Battery Saver too.'] };
}
let screenAt = 0; // when we last began holding the screen on
function paintHelp(root) {
  const box = root.querySelector('.gps-help'), h = gpsNote(), key = h?.title || ''; if (!box || box.dataset.k === key) return;
  box.dataset.k = key;
  mount(box, () => (h ? `<div class="card gps-card"><b>${esc(h.title)}</b>${h.steps.length > 1 ? `<ol>${h.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p>${esc(h.steps[0])}</p>`}
    ${h.fix ? `<button class="btn sm" data-a="${A(() => say('settings', { page: h.fix }))}">${h.label}</button>` : ''}
    ${gps.problem === 'blocked' && !inApp ? `<button class="btn sm" data-a="${A(() => { gps.problem = ''; wakeGPS(); refreshRun(); })}">Try again</button>` : ''}</div>` : ''));
}

function beginRun(type) {
  R = { id: 'run' + Date.now().toString(36), type, start: Date.now(), pts: [], dist: 0, gain: 0, kcal: 0, splits: [], laps: [], paused: false, pausedAt: 0, pausedMs: 0, weather: G.weather || null, brk: false };
  saveRun(true); startGPS(onFix); keepTracking(); keepAwake(); buzz();
  sound('start');
  openRunLive();
}

let caughtUp = false; // the app handed over a stretch it recorded without us
function refreshRun() { if (gps.more) { caughtUp = true; return; } if (caughtUp) { caughtUp = false; saveRun(true); } keepTracking(); if (runSheet && !runSheet.closed && !document.hidden) (activeRun() ? paintRun : paintSetup)(runSheet.body); }
function currentPace() {
  if (!R || R.pts.length < 2) return null;
  const now = R.pts[R.pts.length - 1][0];
  let d = 0, i = R.pts.length - 1;
  while (i > 0 && now - R.pts[i - 1][0] <= 30000 && !R.pts[i][4]) { d += metres(R.pts[i - 1][1], R.pts[i - 1][2], R.pts[i][1], R.pts[i][2]); i--; }
  const dt = (now - R.pts[i][0]) / 1000;
  return dt >= 8 && d > 10 ? dt / (d / 1000) : null; // sec per km
}
function liveKcal() { return R.kcal * tempFactor(R.weather?.c); }
function paintRun(root) {
  if (!root || !R) return;
  const sec = movingSec(), km = R.dist / 1000, cp = currentPace();
  const set = (sel, v) => { const el = root.querySelector(sel); if (el && el.textContent !== v) el.textContent = v; };
  set('.rn-time', fmtTime(sec));
  set('.rn-dist', num(toU(km), 2));
  set('.rn-cur', cp ? fmtPace(cp, 1) : '–');
  set('.rn-avg', fmtPace(sec, km));
  set('.rn-kcal', num(liveKcal()));
  set('.rn-gain', R.alt ? num(metric() ? R.gain : R.gain * 3.281) : '–');
  const f = gps.fix, gEl = root.querySelector('.rn-gps'), state = gpsState();
  if (gEl) { gEl.className = 'rn-gps gps ' + GPS_CLS[state]; gEl.textContent = { ok: 'GPS', weak: f ? 'Weak GPS' : 'Finding GPS', bad: 'GPS off' }[state]; }
  paintHelp(root); paintPocket();
  const sig = `${R.splits.length}/${R.laps.length}`;
  if (root.dataset.sig && root.dataset.sig !== sig && runSheet && !runSheet.closed) { root.dataset.sig = sig; runSheet.update(); return; }
  root.dataset.sig = sig;
  const map = root.querySelector('.rn-map');
  if (map) {
    live = live || liveMap();
    // the dot is the smoothed position, so it sits on the line instead of jumping around it
    const at = R.paused ? null : R.flt && R.pts.length ? [R.flt.lat, R.flt.lon] : f ? [f.lat, f.lon] : null;
    map.classList.toggle('on', live.paint(map, R.pts.map(p => [p[1], p[2], p[4] || 0]), at, isLight()));
    set('.rn-empty span', state === 'bad' ? 'No GPS, so no route' : 'Finding you on the map…');
    set('.map-note', live.note);
  }
}
let live = null; // the live map, kept while the run screen redraws around it
const isLight = () => document.documentElement.dataset.theme === 'light';
const creditHTML = `<a class="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${MAP_CREDIT}</a>`;

export function openRunLive() {
  if (!R || (runSheet && !runSheet.closed)) return;
  startGPS(onFix, recordedSince()); keepAwake(); screenAt = Date.now();
  const t = runType(R.type);
  const s = runSheet = sheet(sh => {
    const sec = movingSec();
    const lapRows = R.laps.map((l, i) => { const p = R.laps[i - 1] || { t: 0, d: 0 }; return `<div class="row between recov-row"><span>Lap ${i + 1}</span><span class="muted small">${num(toU((l.d - p.d) / 1000), 2)} ${distU()} · ${fmtTime(l.t - p.t)} · ${fmtPace(l.t - p.t, (l.d - p.d) / 1000)}/${distU()}</span></div>`; }).join('');
    const splitRows = R.splits.map((x, i) => `<div class="row between recov-row"><span>${distU() === 'km' ? 'Km' : 'Mile'} ${i + 1}</span><b>${fmtTime(x - (R.splits[i - 1] || 0))}</b></div>`).join('');
    return `<div class="run-live">
      <div class="row between run-top"><button class="icon-btn" aria-label="Minimize" data-a="${A(() => sh.close())}">${icon('chevD', 22)}</button>
        <span class="pill">${esc(t.label)}</span><span class="rn-gps gps wait">GPS</span></div>
      <div class="rn-hero"><div class="rn-dist">${num(toU(R.dist / 1000), 2)}</div><div class="muted">${metric() ? 'kilometers' : 'miles'}</div></div>
      <div class="gps-help"></div>
      <div class="rn-grid">
        <div><b class="rn-time">${fmtTime(sec)}</b><span>Time</span></div>
        <div><b class="rn-avg">${fmtPace(sec, R.dist / 1000)}</b><span>Avg pace /${distU()}</span></div>
        <div><b class="rn-cur">–</b><span>Current pace</span></div>
        <div><b class="rn-kcal">${num(liveKcal())}</b><span>Calories</span></div>
        <div><b class="rn-gain">0</b><span>Climb ${metric() ? 'm' : 'ft'}</span></div>
        <div><b>${R.weather ? tempTxt(R.weather.c) : '–'}</b><span>${R.weather ? esc(WX(R.weather.code)) : 'Temp'}</span></div>
      </div>
      <div class="rn-map card"><div class="rn-empty">${icon('walk', 22)}<span>Finding you on the map…</span></div><span class="map-note"></span>${creditHTML}</div>
      ${lapRows ? `<div class="card">${lapRows}</div>` : ''}
      ${splitRows ? `<div class="card">${splitRows}</div>` : ''}
      ${R.paused ? `<div class="center muted small" style="margin:8px 0">Paused</div>` : ''}
      <div class="run-ctrl">
        ${R.paused
        ? `<button class="run-btn ghost" data-a="${A(() => finishRun(sh))}">${icon('check', 22)}<span>Finish</span></button>
           <button class="run-btn go" data-a="${A(() => { R.pausedMs += Date.now() - R.pausedAt; R.paused = false; R.brk = true; saveRun(true); buzz(); sound('resume'); sh.update(); })}">${icon('play', 26)}<span>Resume</span></button>`
        : `${inApp ? '' : `<button class="run-btn ghost" data-a="${A(openPocket)}">${icon('lock', 22)}<span>Pocket</span></button>`}
           ${t.laps ? `<button class="run-btn ghost" data-a="${A(() => { R.laps.push({ t: Math.round(movingSec()), d: R.dist }); saveRun(true); buzz(); sound('lap'); sh.update(); })}">${icon('timer', 22)}<span>Lap</span></button>` : ''}
           <button class="run-btn" data-a="${A(() => { R.paused = true; R.pausedAt = Date.now(); saveRun(true); buzz(); sound('pause'); sh.update(); })}">${icon('pause', 26)}<span>Pause</span></button>`}
      </div></div>`;
  }, { full: true, onClose: () => { runSheet = null; window.dispatchEvent(new Event('pf:render')); } });
  s.afterRender = () => paintRun(s.body);
  paintRun(s.body);
  clearInterval(runTick);
  let n = 0;
  runTick = setInterval(() => { if (s.closed) { clearInterval(runTick); return; } checkGPS(); if (++n % 10 === 0 && !screenHeld()) keepAwake(); if (!document.hidden) paintRun(s.body); keepTracking(); saveRun(); }, 1000);
}

/** For a pocket: GPS needs the app on screen, so the screen stays on but black, and touches do nothing until you hold the button. */
let pocket = null;
function openPocket() {
  if (pocket) return;
  const el = pocket = document.createElement('div');
  el.className = 'pocket';
  el.innerHTML = '<div class="pk-now"><b class="pk-dist"></b><span class="pk-time"></span></div><button class="pk-hold"><i></i><span>Hold to unlock</span></button>';
  const btn = el.querySelector('.pk-hold'); let hold = null;
  const free = () => { clearTimeout(hold); btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', () => { btn.classList.add('on'); clearTimeout(hold); hold = setTimeout(() => { buzz(); closePocket(); }, 1200); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, free));
  el.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  el.addEventListener('contextmenu', e => e.preventDefault());
  document.body.append(el); buzz(); paintPocket();
}
function closePocket() { pocket?.remove(); pocket = null; }
function paintPocket() {
  if (!pocket) return;
  if (!activeRun()) return closePocket();
  pocket.querySelector('.pk-dist').textContent = `${num(toU(R.dist / 1000), 2)} ${distU()}`;
  pocket.querySelector('.pk-time').textContent = gpsState() === 'bad' ? 'GPS off. Unlock to see why' : fmtTime(movingSec());
}

async function finishRun(sh) {
  const km = R.dist / 1000;
  if (km < 0.05 && !(await confirmBox('Hardly any distance was recorded. Save it anyway?', { ok: 'Save' }))) {
    if (await confirmBox('Discard this run?', { ok: 'Discard', danger: true })) { endRun(); sh.close(); }
    return;
  }
  const t = runType(R.type);
  const sec = movingSec(), minutes = r1(sec / 60);
  const route = simplify(R.pts.map(p => [+p[1].toFixed(5), +p[2].toFixed(5), p[4] || 0]));
  const kcal = r0(liveKcal());
  const rec = {
    id: uid(), date: dstr(new Date(R.start)), kday: kcalDay(dstr(new Date(R.start))), name: t.label, kind: t.hiit ? 'hiit' : 'cardio', minutes, modality: t.mod || 'Run',
    distance: Math.round(toU(km) * 100) / 100, distanceKm: Math.round(km * 1000) / 1000, kcal, rpe: null, avgHr: null,
    zoneMin: { [t.zone]: minutes }, runType: t.id,
    gps: { route, splits: R.splits, laps: R.laps, gain: R.alt ? Math.round(R.gain) : null, weather: R.weather, start: R.start, end: Date.now(), sec: Math.round(sec), unit: distU() },
  };
  noteCalories(() => add('workouts', rec)); const id = rec.id;
  endRun(); sh.close();
  sound('finish');
  setTimeout(() => openCardioShare(id, { fresh: true }), 250);
}
function endRun() { R = null; live = null; localStorage.removeItem(RUN_KEY); keepTracking(); stopGPS(); letSleep(); clearInterval(runTick); window.dispatchEvent(new Event('pf:render')); }
// the app was closed or reloaded in the middle of a run: carry on recording without waiting for a tap
if (activeRun()) { startGPS(onFix, recordedSince()); keepTracking(); if (!R.paused) keepAwake(); } else if (inApp) say('track', { on: false });

// =====================================================================
// CARDIO MACHINES
// =====================================================================
// MET values (Compendium of Physical Activities) for easy / moderate / hard
export const MACHINES = [
  { id: 'treadmill', label: 'Treadmill run', desc: 'Running indoors', met: [7, 9.8, 12.3], dist: true, glyph: 'M6 19h14l-2-5H8M9 14l3-6 3 3 3-1M14 5.5a1.5 1.5 0 100-.1' },
  { id: 'incline', label: 'Incline walk', desc: 'Treadmill uphill walking (12-3-30)', met: [4.5, 6.3, 8.5], dist: true, glyph: 'M4 19l16-6M9 12l2-4 3 2 2 3M13 5.5a1.5 1.5 0 100-.1' },
  { id: 'elliptical', label: 'Elliptical', desc: 'Low impact, full body', met: [4.6, 5.5, 7.5], glyph: 'M5 17c3-6 11-6 14 0M8 6v8M16 6v8M8 6h-2M16 6h2' },
  { id: 'bike', label: 'Stationary bike', desc: 'Upright exercise bike', met: [4.8, 6.8, 8.8], dist: true, glyph: 'M7 18a3 3 0 100-.1M17 18a3 3 0 100-.1M7 18l4-7h5l1 7M11 11l-2-4h3' },
  { id: 'spin', label: 'Spin bike', desc: 'Indoor cycling class style', met: [6.8, 8.5, 11], glyph: 'M12 18a4 4 0 100-.1M6 20h12M12 18l-3-9h6M9 9h-2M15 9l2-3' },
  { id: 'recumbent', label: 'Recumbent bike', desc: 'Seated with back support', met: [3.5, 5.5, 7.5], glyph: 'M17 17a3 3 0 100-.1M7 17h7l2-5M7 17V9l4 2' },
  { id: 'rower', label: 'Rowing machine', desc: 'Legs, back and arms', met: [4.8, 7, 9.5], dist: true, glyph: 'M3 18h18M6 18l2-4h6l3-4M17 10l3-2M10 9.5a1.5 1.5 0 100-.1' },
  { id: 'stairs', label: 'Stair climber', desc: 'StairMaster / step mill', met: [6, 8.8, 10.5], glyph: 'M4 20h4v-4h4v-4h4V8h4' },
  { id: 'airbike', label: 'Air bike', desc: 'Assault / echo bike', met: [7, 9.5, 13], glyph: 'M8 17a4 4 0 100-.1M8 17l6-8M14 9l3 8M12 6l4 3' },
  { id: 'ski', label: 'Ski erg', desc: 'Standing double-pole pulls', met: [6, 8.5, 11], glyph: 'M9 4v16M15 4v16M7 4h4M13 4h4M6 20h12' },
  { id: 'arc', label: 'Arc trainer', desc: 'Stride + climb, low impact', met: [5, 7, 9], glyph: 'M4 17a10 10 0 0116 0M9 8v6M15 8v6' },
  { id: 'jacobs', label: 'Jacob’s ladder', desc: 'Climbing a moving ladder', met: [7, 9.5, 12], glyph: 'M8 3l-3 18M16 3l3 18M7 8h10M6 13h12M5.5 18h13' },
  { id: 'climber', label: 'Vertical climber', desc: 'Climbing motion, arms + legs', met: [7, 9.5, 12], glyph: 'M12 3v18M8 7h8M8 12h8M8 17h8' },
];
const LEVELS = ['Easy', 'Moderate', 'Hard'];
const LEVEL_COLORS = ['var(--ok)', 'var(--gold)', 'var(--danger)'];
const LEVEL_HEX = ['#30d158', '#ffd60a', '#ff453a'];
const machine = id => MACHINES.find(m => m.id === id) || MACHINES[0];
const glyph = (m, size = 26) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${m.glyph}"/></svg>`;

const MACH_KEY = 'pf:machine';
let M = (() => { try { return JSON.parse(localStorage.getItem(MACH_KEY)); } catch { return null; } })();
let machSheet = null, machTick = null;
/** Every five minutes on a machine: a chime, whether or not its screen is open. */
let machOn = false;
setInterval(() => {
  const on = !!M && !!M.started && !M.paused;
  if (on !== machOn) { // with the phone locked it comes from a five-minute track that repeats
    machOn = on;
    if (on) startTrack('mach', [{ at: 298, name: 'mark' }], 300, { from: machSec() % 300, loop: true, title: machine(M.id).label, text: 'A sound every 5 minutes' }); else endTrack('mach');
  }
  if (!on) return;
  const sec = machSec(), n = Math.floor(sec / 300);
  if (n <= (M.said || 0)) return;
  M.said = n; saveMach();
  if (sec - n * 300 < 10) cue('mach', 'mark');
}, 1000);
whenAway(() => {
  if (!M || !M.started || M.paused) return [];
  const sec = machSec(), n = Math.floor(sec / 300);
  return Array.from({ length: 12 }, (_, i) => ({ at: Date.now() + ((n + 1 + i) * 300 - sec) * 1000, title: `${(n + 1 + i) * 5} minutes`, body: machine(M.id).label, url: '/#train', now: machine(M.id).label, next: 'Rings every 5 minutes' }));
});
const saveMach = () => { if (M) localStorage.setItem(MACH_KEY, JSON.stringify(M)); else localStorage.removeItem(MACH_KEY); };
export const activeMachine = () => M;
function machAccrue(now = Date.now()) { if (!M || !M.started || M.paused) return; const dt = (now - M.lastT) / 1000; if (dt > 0) M.lvlSec[M.level] += dt; M.lastT = now; }
const machSec = () => { machAccrue(); return M ? M.lvlSec.reduce((a, b) => a + b, 0) : 0; };
const machKcal = (m, lvlSec) => m.met.reduce((a, met, i) => a + met * 3.5 * kgNow() / 200 * lvlSec[i] / 60, 0);

export function openMachines() {
  if (M) return openMachineLive();
  sheet(sh => `${sheetHead('Cardio machines', sh)}<div class="pad">
    <div class="mach-grid">${MACHINES.map(m => `<button class="mach" data-a="${A(() => { sh.close(); M = { id: m.id, started: 0, paused: false, level: 1, lvlSec: [0, 0, 0], lastT: 0 }; saveMach(); openMachineLive(); })}">
      <span class="mach-ic">${glyph(m)}</span><b>${m.label}</b><span>${m.desc}</span></button>`).join('')}</div></div>`, { full: true });
}
function openMachineLive() {
  if (!M) return;
  const m = machine(M.id);
  const s = machSheet = sheet(sh => {
    const sec = machSec();
    return `<div class="run-live">
      <div class="row between run-top"><button class="icon-btn" aria-label="Minimize" data-a="${A(() => sh.close())}">${icon('chevD', 22)}</button>
        <span class="pill">${esc(m.label)}</span><span class="mach-ic sm">${glyph(m, 20)}</span></div>
      <div class="rn-hero"><div class="rn-dist mc-time">${fmtTime(sec)}</div><div class="muted">${M.started ? (M.paused ? 'Paused' : 'Time') : 'Ready'}</div></div>
      <div class="rn-grid two"><div><b class="mc-kcal">${num(machKcal(m, M.lvlSec))}</b><span>Calories</span></div><div><b>${LEVELS[M.level]}</b><span>Intensity</span></div></div>
      <div class="section-label">How hard are you going?</div>
      <div class="lvl-row">${LEVELS.map((l, i) => `<button class="lvl ${i === M.level ? 'on' : ''}" style="--lc:${LEVEL_COLORS[i]}" data-a="${A(() => { machAccrue(); M.level = i; saveMach(); buzz(); sh.update(); })}"><b>${l}</b><span>${['Could chat easily', 'Talking is hard', 'Can’t talk'][i]}</span></button>`).join('')}</div>
      ${sec > 0 ? `<div class="mix-bar">${M.lvlSec.map((v, i) => v ? `<i style="flex:${v};background:${LEVEL_COLORS[i]}"></i>` : '').join('')}</div>` : ''}
      <div class="run-ctrl">
        ${!M.started ? `<button class="run-go" data-a="${A(() => { M.started = Date.now(); M.lastT = Date.now(); saveMach(); keepAwake(); buzz(); sound('start'); sh.update(); })}"><span>Start</span></button>
          <button class="link small muted" style="margin-top:10px" data-a="${A(() => { M = null; saveMach(); sh.close(); openMachines(); })}">Pick another machine</button>`
        : M.paused ? `<button class="run-btn ghost" data-a="${A(() => finishMachine(sh))}">${icon('check', 22)}<span>Finish</span></button>
          <button class="run-btn go" data-a="${A(() => { M.paused = false; M.lastT = Date.now(); saveMach(); buzz(); sound('resume'); sh.update(); })}">${icon('play', 26)}<span>Resume</span></button>`
        : `<button class="run-btn" data-a="${A(() => { machAccrue(); M.paused = true; saveMach(); buzz(); sound('pause'); sh.update(); })}">${icon('pause', 26)}<span>Pause</span></button>`}
      </div></div>`;
  }, { full: true, onClose: () => { machSheet = null; window.dispatchEvent(new Event('pf:render')); } });
  clearInterval(machTick);
  machTick = setInterval(() => {
    if (s.closed) { clearInterval(machTick); return; }
    const t = s.body.querySelector('.mc-time'), k = s.body.querySelector('.mc-kcal');
    if (t) t.textContent = fmtTime(machSec()); if (k) k.textContent = num(machKcal(m, M.lvlSec)); saveMach();
  }, 1000);
}
function finishMachine(parent) {
  machAccrue();
  const m = machine(M.id), sec = M.lvlSec.reduce((a, b) => a + b, 0);
  const st = { dist: '', kcal: '', hr: '' };
  const est = r0(machKcal(m, M.lvlSec));
  sheet(sh => `${sheetHead('Finish ' + m.label, sh)}<div class="pad">
    <div class="card center"><div class="vo2-big">${fmtTime(sec)}</div><div class="muted small">~${num(est)} kcal estimated from time, intensity and your weight</div></div>
    <p class="muted small">Optional: copy numbers from the machine's screen.</p>
    ${m.dist ? `<label class="field"><span>Distance (${distU()})</span><input class="input" type="number" inputmode="decimal" step="any" data-in="${A(el => { st.dist = el.value; })}"></label>` : ''}
    <label class="field"><span>Calories shown on the machine</span><input class="input" type="number" inputmode="numeric" placeholder="${est}" data-in="${A(el => { st.kcal = el.value; })}"></label>
    <label class="field"><span>Average heart rate</span><input class="input" type="number" inputmode="numeric" data-in="${A(el => { st.hr = el.value; })}"></label>
    <button class="btn block big mt" data-a="${A(() => {
      const minutes = r1(sec / 60);
      const zoneMin = {}; M.lvlSec.forEach((v, i) => { if (v) zoneMin[i + 2] = r1(v / 60); });
      const distKm = Number(st.dist) ? (metric() ? Number(st.dist) : Number(st.dist) * KM_MI) : null;
      const id = uid();
      noteCalories(() => add('workouts', {
        id, date: dstr(new Date(M.started)), kday: kcalDay(dstr(new Date(M.started))), name: m.label, kind: M.lvlSec[2] / Math.max(1, sec) > 0.4 ? 'hiit' : 'cardio', minutes, modality: m.label,
        distance: Number(st.dist) || null, distanceKm: distKm, kcal: Number(st.kcal) || est, avgHr: Number(st.hr) || null, rpe: null, zoneMin,
        machine: { id: m.id, lvlSec: M.lvlSec.map(Math.round), start: M.started, end: Date.now(), estKcal: est },
      }));
      M = null; saveMach(); letSleep(); clearInterval(machTick); sh.close(); parent.close();
      setTimeout(() => openCardioShare(id, { fresh: true }), 250);
    })}">Save session</button>
    <button class="btn block ghost mt" data-a="${A(async () => { if (await confirmBox('Discard this session?', { ok: 'Discard', danger: true })) { M = null; saveMach(); letSleep(); clearInterval(machTick); sh.close(); parent.close(); } })}">Discard</button></div>`);
}

// =====================================================================
// START CARD + SHARE CARD
// =====================================================================
export function cardioStartHTML() {
  const r = activeRun(), m = activeMachine();
  if (r) return `<button class="next-card live" data-a="${A(openRunLive)}"><span class="next-ic">${icon('walk', 22)}</span><span class="grow"><b>${esc(runType(r.type).label)} in progress</b><span class="small muted">${num(toU(r.dist / 1000), 2)} ${distU()} · ${fmtTime(movingSec())}</span></span><span class="pill solid">Resume</span></button>`;
  if (m) return `<button class="next-card live" data-a="${A(openMachineLive)}"><span class="next-ic">${glyph(machine(m.id), 22)}</span><span class="grow"><b>${esc(machine(m.id).label)}</b><span class="small muted">${m.started ? fmtTime(machSec()) : 'Ready to start'}</span></span><span class="pill solid">Resume</span></button>`;
  return `<div class="cardio-start">
    <button class="cs-btn" data-a="${A(openRunSetup)}"><span class="cs-ic">${icon('walk', 24)}</span><b>Outdoor run</b><span>Run, walk or hike with a live map</span></button>
    <button class="cs-btn" data-a="${A(openMachines)}"><span class="cs-ic">${glyph(MACHINES[0], 24)}</span><b>Cardio machine</b><span>Treadmill, bike, rower…</span></button></div>`;
}

const STYLES = [{ v: 'dark', label: 'Dark' }, { v: 'light', label: 'Light' }, { v: 'clear', label: 'For photos' }];
/** Finish screen: the share card preview plus Share / Save. */
export function openCardioShare(id, { fresh = false } = {}) {
  const w = get('workouts', id); if (!w) return;
  const st = { style: localStorage.getItem('pf:cardStyle') || 'dark', url: '', blob: null, node: null, busy: true, note: '' };
  let turn = 0;
  const place = (sh, node) => {
    st.node = node; node.className = 'share-img'; node.setAttribute('role', 'img'); node.setAttribute('aria-label', shareAlt(w));
    const box = sh.body.querySelector('.share-prev'); if (box) { box.textContent = ''; box.append(node); }
  };
  const draw = async sh => {
    const mine = ++turn, stale = () => mine !== turn || sh.closed, mapped = hasRoute(w) && st.style !== 'clear', o = {};
    st.busy = true; st.note = '';
    if (mapped) { const quick = await cardCanvas(w, st.style, { streets: false }); if (stale()) return; place(sh, quick); } // the route right away, streets when they arrive
    const cv = await cardCanvas(w, st.style, o);
    if (stale()) return;
    place(sh, cv);
    const blob = await new Promise(res => cv.toBlob(res, 'image/png')); // the slow part: the picture to share
    if (stale()) return;
    const url = URL.createObjectURL(blob), img = new Image(); img.src = url;
    try { await img.decode(); } catch { }
    if (stale()) { URL.revokeObjectURL(url); return; }
    if (st.url) URL.revokeObjectURL(st.url);
    st.url = url; st.blob = blob; st.busy = false;
    if (mapped && !o.full) st.note = 'Part of the map didn’t load. Open this again when you’re online.';
    place(sh, img); // a real picture, so it can also be saved with a long press
    sh.update();
  };
  const s = sheet(sh => {
    const g = w.gps, km = w.distanceKm, temp = g?.weather?.c;
    return `${sheetHead(fresh ? 'Nice work!' : w.name, sh)}<div class="pad">
      <div class="share-prev ${st.style === 'clear' ? 'checker' : ''}"></div>
      ${st.note ? `<p class="muted small center">${st.note}</p>` : ''}
      ${seg(STYLES, st.style, v => { st.style = v; localStorage.setItem('pf:cardStyle', v); draw(sh); sh.update(); }, 'mini')}
      <div class="row gap mt"><button class="btn grow" ${st.busy ? 'disabled' : ''} data-a="${A(() => shareBlob(st.blob, w))}">${icon('upload', 18)} ${st.busy ? 'Getting it ready…' : 'Share'}</button></div>
      ${hasRoute(w) ? `<p class="muted tiny center">${st.style === 'clear' ? 'No streets on this one, just your route.' : 'The map shows where you started and finished. “For photos” leaves the streets out.'}</p>` : ''}
      ${g ? `<div class="grid3 mt"><div class="stat"><div class="stat-l">Avg pace</div><div class="stat-v">${fmtPace(g.sec, km)}<span class="muted small"> /${distU()}</span></div></div>
        <div class="stat"><div class="stat-l">Calories</div><div class="stat-v">${num(w.kcal)}</div></div>
        <div class="stat"><div class="stat-l">${temp != null ? esc(WX(g.weather.code)) : 'Weather'}</div><div class="stat-v">${temp != null ? tempTxt(temp) : '–'}</div></div></div>` : ''}
      ${g?.splits?.length ? `<div class="section-label">Splits</div><div class="card">${g.splits.map((x, i) => `<div class="row between recov-row"><span>${g.unit === 'km' ? 'Km' : 'Mile'} ${i + 1}</span><b>${fmtTime(x - (g.splits[i - 1] || 0))}</b></div>`).join('')}</div>` : ''}
      ${g?.laps?.length ? `<div class="section-label">Laps</div><div class="card">${g.laps.map((l, i) => { const p = g.laps[i - 1] || { t: 0, d: 0 }; return `<div class="row between recov-row"><span>Lap ${i + 1}</span><span class="muted small">${num(toU((l.d - p.d) / 1000), 2)} ${distU()} · ${fmtTime(l.t - p.t)}</span></div>`; }).join('')}</div>` : ''}
      </div>`;
  }, { full: true, onClose: () => { if (st.url) URL.revokeObjectURL(st.url); } });
  s.afterRender = () => { if (st.node) place(s, st.node); };
  draw(s);
}
const hasRoute = w => w.gps?.route?.length > 1;
/** "1h 30m", or "24m 10s" under an hour */
const longTime = sec => { const m = Math.floor(sec / 60), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m ${Math.round(sec % 60)}s`; };
const climbTxt = g => (g.gain == null ? '–' : metric() ? `${num(g.gain)} m` : `${num(g.gain * 3.281)} ft`);
const shareAlt = w => (w.gps ? `${w.name}: ${num(toU(w.distanceKm || 0), 2)} ${distU()} in ${longTime(w.gps.sec)}, elevation gain ${climbTxt(w.gps)}` : `${w.name} share card`);
/** A small map of a finished route for the history list. It is drawn once the list is on the page. */
export function routeThumbHTML(w) {
  if (!hasRoute(w)) return '';
  setTimeout(() => document.querySelectorAll('canvas[data-route]:not(.drawn)').forEach(cv => {
    const r = get('workouts', cv.dataset.route)?.gps?.route; if (!r) return;
    cv.classList.add('drawn'); drawRouteMap(cv, r, { light: isLight() });
  }), 0);
  return `<button class="route-thumb" aria-label="Open the route map" data-a="${A(() => openCardioShare(w.id))}"><canvas data-route="${w.id}"></canvas><span class="map-credit">${MAP_CREDIT}</span></button>`;
}
async function shareBlob(blob, w) {
  if (!blob) return;
  const file = new File([blob], `profactor-${w.date}-${(w.name || 'cardio').toLowerCase().replace(/\W+/g, '-')}.png`, { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: w.name }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('Image saved');
  } catch (e) { if (e?.name !== 'AbortError') toast('Could not share'); }
}

/** The finish card of a cardio session as a 1080×1350 (Instagram portrait) canvas. */
export async function cardCanvas(w, style = 'dark', opts = {}) {
  if (hasRoute(w)) return routeCard(w, style, opts);
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const clear = style === 'clear', light = style === 'light';
  const fg = light ? '#0b0b0c' : '#ffffff', mute = light ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.62)';
  const F = (wt, px) => `${wt} ${px}px -apple-system, "SF Pro Display", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  // background
  if (!clear) {
    if (light) { x.fillStyle = '#f4f4f6'; x.fillRect(0, 0, W, H); }
    else {
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#16161a'); g.addColorStop(1, '#050506'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      const r = x.createRadialGradient(W * 0.78, H * 0.28, 0, W * 0.78, H * 0.28, 720); r.addColorStop(0, 'rgba(48,209,88,.20)'); r.addColorStop(1, 'rgba(48,209,88,0)'); x.fillStyle = r; x.fillRect(0, 0, W, H);
      const r2 = x.createRadialGradient(W * 0.1, H * 0.9, 0, W * 0.1, H * 0.9, 640); r2.addColorStop(0, 'rgba(10,132,255,.16)'); r2.addColorStop(1, 'rgba(10,132,255,0)'); x.fillStyle = r2; x.fillRect(0, 0, W, H);
    }
  }
  if (clear) { x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 18; }
  const g = w.gps, mc = w.machine, M0 = mc ? machine(mc.id) : null;
  const km = w.distanceKm ?? (w.distance ? (metric() ? w.distance : w.distance * KM_MI) : 0);
  const sec = g?.sec || Math.round((w.minutes || 0) * 60);
  // header
  x.fillStyle = mute; x.font = F(700, 30); x.textBaseline = 'alphabetic';
  const when = new Date(g?.start || mc?.start || Date.parse(w.date + 'T12:00:00'));
  const head = `${when.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase()} · ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  x.fillText(head.split('').join(String.fromCharCode(8202)), 80, 118);
  x.fillStyle = fg; x.font = F(800, 92); x.fillText(w.name || 'Cardio', 76, 216);
  // centrepiece: intensity ring
  const top = 270, boxH = 610;
  const cx = W / 2, cy = top + boxH / 2, rad = 230, lw = 44;
  const lv = mc?.lvlSec || [0, sec, 0], tot = lv.reduce((a, b) => a + b, 0) || 1;
  x.lineWidth = lw; x.lineCap = 'round';
  x.strokeStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.08)'; x.beginPath(); x.arc(cx, cy, rad, 0, Math.PI * 2); x.stroke();
  let a0 = -Math.PI / 2;
  lv.forEach((v, i) => { if (!v) return; const a1 = a0 + v / tot * Math.PI * 2; x.strokeStyle = LEVEL_HEX[i]; x.beginPath(); x.arc(cx, cy, rad, a0 + 0.04, Math.max(a0 + 0.05, a1 - 0.04)); x.stroke(); a0 = a1; });
  x.textAlign = 'center'; x.fillStyle = fg; x.font = F(800, 120); x.fillText(fmtTime(sec), cx, cy + 30);
  x.fillStyle = mute; x.font = F(700, 30); x.fillText(M0 ? M0.label.toUpperCase() : 'CARDIO', cx, cy + 86);
  if (mc) { x.font = F(600, 26); const legend = LEVELS.map((l, i) => lv[i] ? `${l} ${Math.round(lv[i] / 60)}m` : '').filter(Boolean).join('   '); x.fillText(legend, cx, cy + 128); }
  x.textAlign = 'left';
  // stats
  const temp = g?.weather?.c;
  const cells = g ? [
    [num(toU(km), 2), metric() ? 'KILOMETERS' : 'MILES'],
    [fmtTime(sec), 'TIME'],
    [fmtPace(sec, km), `PACE /${distU().toUpperCase()}`],
    [num(w.kcal), 'CALORIES'],
    [`${num(metric() ? g.gain || 0 : (g.gain || 0) * 3.281)} ${metric() ? 'm' : 'ft'}`, 'CLIMB'],
    [temp != null ? tempTxt(temp) : '–', temp != null ? WX(g.weather.code).toUpperCase() : 'TEMP'],
  ] : [
    [fmtTime(sec), 'TIME'], [num(w.kcal), 'CALORIES'],
    [km ? num(toU(km), 2) : (w.avgHr ? `${w.avgHr}` : LEVELS[(mc?.lvlSec || []).indexOf(Math.max(...(mc?.lvlSec || [0])))] || '–'), km ? distU().toUpperCase() : w.avgHr ? 'AVG BPM' : 'MOSTLY'],
  ];
  const cols = 3, cw = (W - 160) / cols, rowY = cells.length > 3 ? [1000, 1150] : [1060];
  cells.forEach(([v, l], i) => {
    const cx = 80 + (i % cols) * cw, cy = rowY[Math.floor(i / cols)];
    x.fillStyle = fg; x.font = F(800, v.length > 6 ? 58 : 68); x.fillText(v, cx, cy);
    x.fillStyle = mute; x.font = F(700, 24); x.fillText(l, cx, cy + 40);
  });
  if (!clear) { x.fillStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.1)'; x.fillRect(80, 920, W - 160, 2); }
  // footer wordmark
  x.fillStyle = fg; x.font = F(900, 34); x.fillText('ProFactor', 80, H - 64);
  x.fillStyle = mute; x.font = F(600, 26); x.textAlign = 'right';
  x.fillText(g ? `${g.splits?.length ? `${g.splits.length} split${g.splits.length === 1 ? '' : 's'} · ` : ''}${w.kind === 'hiit' ? 'HIIT' : 'Cardio'}` : 'Cardio machine', W - 80, H - 66); x.textAlign = 'left';
  return cv;
}

/** The finish card for GPS cardio: your route over the street map, fading into distance, time and climb. */
async function routeCard(w, style, opts) {
  const W = 1080, H = 1350, scale = 3, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), clear = style === 'clear', light = style === 'light', g = w.gps;
  const fg = light ? '#000' : '#fff', mute = light ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.66)', back = light ? '255,255,255' : '0,0,0';
  const F = (wt, px) => `${wt} ${px}px -apple-system, "SF Pro Display", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  // the route stays in the top part, clear of the text
  const v = fitView(g.route, W / scale, H / scale, { t: 34, r: 34, b: 176, l: 34 });
  if (!clear) {
    x.fillStyle = light ? '#e9e9ed' : '#0f0f11'; x.fillRect(0, 0, W, H);
    if (opts.streets !== false) opts.full = await drawStreets(x, v, { light, scale, labelsTo: 262 });
    x.setTransform(1, 0, 0, 1, 0, 0);
    const f = x.createLinearGradient(0, 560, 0, H);
    f.addColorStop(0, `rgba(${back},0)`); f.addColorStop(0.36, `rgba(${back},.72)`); f.addColorStop(0.62, `rgba(${back},.93)`); f.addColorStop(1, `rgba(${back},1)`);
    x.fillStyle = f; x.fillRect(0, 560, W, H - 560);
  } else { x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 18; }
  drawRoute(x, v, g.route, { light, scale, width: 4.2, outline: !clear });
  // name and date
  const start = new Date(g.start || Date.parse(w.date + 'T12:00:00')), hr = start.getHours();
  const part = hr < 5 ? 'Night' : hr < 12 ? 'Morning' : hr < 17 ? 'Afternoon' : hr < 21 ? 'Evening' : 'Night';
  const own = !RUN_TYPES.some(t => t.label === w.name), title = own ? w.name : `${part} ${w.name.charAt(0).toLowerCase()}${w.name.slice(1)}`;
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.save(); x.translate(74, 850); x.scale(2.6, 2.6); x.strokeStyle = fg; x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(iconPath('walk'))); x.restore();
  x.fillStyle = fg; x.textAlign = 'right'; x.font = F(900, 40); x.fillText('ProFactor', W - 80, 900); x.textAlign = 'left';
  let size = 76; x.font = F(800, size); while (x.measureText(title).width > W - 160 && size > 40) x.font = F(800, size -= 4);
  x.fillText(title, 77, 1004);
  x.fillStyle = mute; x.font = F(600, 30);
  x.fillText(`${start.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} · ${start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`, 80, 1056);
  // summary
  [['Distance', `${num(toU(w.distanceKm || 0), 2)} ${distU()}`], ['Time', longTime(g.sec)], ['Elev gain', climbTxt(g)]].forEach(([l, val], i) => {
    const cx = [80, 432, 760][i];
    x.fillStyle = mute; x.font = F(600, 32); x.fillText(l, cx, 1160);
    x.fillStyle = fg; x.font = F(800, val.length > 8 ? 56 : 66); x.fillText(val, cx, 1232);
  });
  if (!clear) { x.fillStyle = mute; x.font = F(500, 19); x.fillText(MAP_CREDIT, 80, H - 40); }
  return cv;
}
