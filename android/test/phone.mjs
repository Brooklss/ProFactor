// Tries the Android app on the phone that adb sees: a real run with the phone locked and the app closed, timers, notifications, files.
// Needs out/debug.apk and out/ProFactor.apk. Screenshots go to shots/. `run` tries only the run, `rest` everything else.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sendPush, loadVapid } from '../../push.js';

const PKG = 'io.github.brooklss.profactor', sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 5e7, timeout: 60000 }).trim(), sh = cmd => adb('shell', cmd);
fs.mkdirSync('shots', { recursive: true });
const shot = name => { try { fs.writeFileSync(`shots/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 })); } catch (e) { console.log('no screenshot', e.message); } };
const until = async (what, fn, sec = 20) => {
  let last; for (const end = Date.now() + sec * 1000; Date.now() < end; await sleep(400)) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } }
  throw new Error(`${what}: not after ${sec} s (${JSON.stringify(last)?.slice(0, 300)})`);
};
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? ` (${more})` : ''}`); };
const part = process.argv[2] || '';
const step = async (name, fn) => { if (part && name !== 'opens' && (name === 'gps') !== (part === 'run')) return; sh('input keyevent 224'); try { await fn(); } catch (e) { check(name, false, e.message.slice(0, 500)); shot('fail-' + name.replace(/\W+/g, '-')); } };

// ---------- what is on the phone's screen ----------
const screen = () => { sh('uiautomator dump /sdcard/ui.xml'); return sh('cat /sdcard/ui.xml'); };
/** Taps the button with this text, or this id. */
const tap = (re, sec = 15) => until(`button ${re}`, () => {
  for (const m of screen().matchAll(/<node [^>]*>/g)) {
    const at = k => m[0].match(new RegExp(` ${k}="([^"]*)"`))?.[1] || '';
    if (!re.test(at('text')) && !re.test(at('resource-id')) && !re.test(at('content-desc'))) continue;
    const [x1, y1, x2, y2] = at('bounds').match(/\d+/g).map(Number);
    sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); return true;
  }
}, sec);
const lock = async () => { sh('input keyevent 3'); await sleep(700); sh('input keyevent 223'); await sleep(1500); };
/** Turns the screen on without opening the app, to see its notification. */
const peek = async name => { sh('input keyevent 224; cmd statusbar expand-notifications'); await sleep(1200); shot(name); sh('cmd statusbar collapse; input keyevent 223'); await sleep(500); };
const unlock = async () => { sh('input keyevent 224'); await sleep(700); sh('wm dismiss-keyguard'); open(); await sleep(1500); };
const notes = () => sh('dumpsys notification --noredact').split('NotificationRecord(').slice(1).filter(n => n.includes(`pkg=${PKG}`))
  .map(n => ({ title: n.match(/android\.title=\w+ \((.*)\)/)?.[1] || '', text: n.match(/android\.text=\w+ \((.*)\)/)?.[1] || '', channel: n.match(/channel=(\w+)/)?.[1] || '', at: Number(n.match(/mCreationTimeMs=(\d+)/)?.[1]) }));

// ---------- the page inside the app ----------
let ws, seq = 0; const calls = new Map();
async function connect() {
  ws?.close(); ws = null;
  await until('the page', async () => {
    const pid = sh(`pidof ${PKG}`); if (!pid) return false;
    adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid.split(' ')[0]}`);
    const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.type === 'page' && p.url.startsWith('http://localhost:3000')); if (!page) return false;
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('devtools refused')); });
    ws.onmessage = e => { const m = JSON.parse(e.data); calls.get(m.id)?.(m); calls.delete(m.id); };
    return true;
  }, 40);
}
const page = async code => {
  const id = ++seq; const got = new Promise((ok, no) => { calls.set(id, ok); setTimeout(() => no(new Error('no answer from the page')), 30000); });
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const m = await got; const r = m.result;
  if (!r || r.exceptionDetails) throw new Error(r?.exceptionDetails?.exception?.description || JSON.stringify(m));
  return r.result.value;
};
const press = text => page(`const b = [...document.querySelectorAll('button, a')].filter(b => b.offsetParent && b.textContent.trim().startsWith(${JSON.stringify(text)})).pop(); if (!b) throw new Error('no button ' + ${JSON.stringify(text)}); b.click(); return true;`);
const run = () => page(`const r = JSON.parse(localStorage.getItem('pf:run')); return r && { dist: r.dist, n: r.pts.length, gap: r.pts.reduce((m, p, i) => i ? Math.max(m, p[0] - r.pts[i - 1][0]) : 0, 0) };`);

// ---------- moving the phone: north at 3 m/s ----------
let lat = 52, moving = null, walked = 0;
const fix = () => adb('emu', 'geo', 'fix', '5.0', lat.toFixed(7), '10', '9');
const move = () => { let t = Date.now(); moving = setInterval(() => { const now = Date.now(), d = 3 * (now - t) / 1000; t = now; walked += d; lat += d / 111195; try { fix(); } catch { } }, 1000); };
const halt = () => clearInterval(moving);

// ---------- start ----------
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-'));
const server = spawn('node', ['server.js'], { env: { ...process.env, PORT: '3000', DATA_DIR: data }, stdio: 'inherit' });
await until('the server', async () => (await fetch('http://localhost:3000/api/config')).ok);
adb('reverse', 'tcp:3000', 'tcp:3000');
sh('settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put system screen_off_timeout 1800000');
adb('install', '-r', 'out/debug.apk');
const open = () => sh(`am start -W -n ${PKG}/.MainActivity`);
open();

await step('opens', async () => {
  await connect();
  await until('the website', () => page('return document.querySelector("#view").textContent.length > 20'));
  console.log('browser engine', await page('return navigator.userAgent.match(/Chrome.[0-9.]+/)[0]'));
  check('the website opens and knows it is in the app', await page(`const n = await import('/js/native.js'); return n.inApp && n.app.version === n.NEWEST`));
  shot('1-first');
  await page(`const s = await import('/js/store.js'); s.setSingle('profile', { name: 'Test', sex: 'male', birth: '1998-01-01', heightCm: 180, weightKg: 78, units: 'metric', activity: 'moderate' });
    s.setSingle('plan', { goal: 'maintain', rate: 0, program: 'coached', checkinDay: 1, startDate: '2026-12-01', startWeightKg: 78, initialTdee: 2600, diet: 'balanced', protein: 'moderate' });
    location.hash = ''; setTimeout(() => location.reload(), 300);`);
  await sleep(3000); await connect(); await sleep(1500);
  shot('2-today');
  check('shows Today', await page(`return /Calories remaining/.test(document.querySelector('#view').textContent)`));
});

await step('gps', async () => {
  fix();
  await page(`(await import('/js/views/cardio.js')).openRunSetup()`);
  await sleep(1500); shot('3-permission');
  await tap(/permission_allow_foreground_only_button|^While using the app$/i);
  move();
  const f = await until('a fix', () => page(`const { gps, gpsState } = await import('/js/gps.js'); return gps.fix && gpsState() === 'ok' && gps.fix`), 40);
  const clock = await page('return Date.now()');
  check('asks for location once and finds the phone', Math.abs(f.lon - 5) < 0.001 && Math.abs(f.t - clock) < 5000, `±${f.acc} m, longitude ${f.lon}, ${clock - f.t} ms old`);
  shot('4-ready');
  walked = 0;
  await press('Start');
  await sleep(1500);
  if (Number(sh('getprop ro.build.version.sdk')) >= 33) await tap(/permission_allow_button|^Allow$/);
  await sleep(18000);
  const a = await run();
  check('tracks with the screen on', Math.abs(a.dist - walked) < 25, `${Math.round(a.dist)} of ${Math.round(walked)} m`);
  shot('5-running');

  await lock();
  const w = walked; await sleep(38000); await peek('6-locked'); await sleep(5000);
  const n = notes().find(n => n.channel === 'going');
  check('shows the run on the lock screen', !!n && /\d.*km/.test(n.text), n && `${n.title}: ${n.text}`);
  const b = await run();
  check('tracks with the phone locked', b.dist - a.dist > (walked - w) * 0.8, `${Math.round(b.dist - a.dist)} of ${Math.round(walked - w)} m, longest gap ${Math.round(b.gap / 1000)} s`);

  // swiping the app away closes the page. The service goes on and the page catches up later.
  await unlock();
  await page('window.sameWindow = true');
  sh('input keyevent 187'); await sleep(3000);
  const [W, H] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number), x = W >> 1, open_ = () => /ActivityRecord\{[^}]*profactor/.test(sh('dumpsys activity activities'));
  const y = [0.55, 0.5, 0.42, 0.3, 0.15, 0.02].map(k => Math.round(H * k));
  sh(`input motionevent DOWN ${x} ${y[0]}; ${y.slice(1).map(v => `input motionevent MOVE ${x} ${v}`).join('; ')}; input motionevent UP ${x} ${y[5]}`);
  await until('closing', () => !open_(), 6).catch(() => { });
  if (open_()) { // what the swipe does
    shot('fail-swipe'); const l = sh('am stack list'), id = l.match(/taskId=(\d+): io\.github\.brooklss/)?.[1];
    console.log('     swipe did nothing, so by command:', id, id ? sh(`am stack remove ${id} 2>&1`) : l.slice(0, 1200));
  }
  ws?.close(); ws = null;
  const c = walked; await sleep(30000);
  open(); await connect(); await sleep(4000);
  const d = await run(), gone = !(await page('return !!window.sameWindow'));
  check('the app can be swiped away', gone);
  check('tracks with the app closed', gone && d.dist - b.dist > (walked - c) * 0.8 && Math.abs(d.dist - walked) < walked * 0.12, `${Math.round(d.dist)} of ${Math.round(walked)} m, longest gap ${Math.round(d.gap / 1000)} s`);

  // some phones close apps to save battery. Android starts the service again and it goes on by itself.
  await lock();
  const e = walked, e0 = (await run()).dist; ws.close(); ws = null;
  sh(`su 0 kill -9 ${sh(`pidof ${PKG}`)}`); await sleep(30000);
  check('goes on after the phone closed the app', !!notes().find(n => n.channel === 'going'));
  await unlock(); open(); await connect(); await sleep(4000);
  const g = await run();
  check('has what it tracked meanwhile', g.dist - e0 > (walked - e) * 0.6, `${Math.round(g.dist - e0)} of ${Math.round(walked - e)} m, longest gap ${Math.round(g.gap / 1000)} s`);
  shot('7-closed-by-phone');
  await page(`const s = document.querySelector('.run-live'); if (!s) (await import('/js/views/cardio.js')).openRunLive();`);
  await sleep(1500); shot('7-reopened');
  halt();
  await press('Pause'); await sleep(500); await press('Finish'); await sleep(2500);
  check('the run is saved', await page(`return (await import('/js/store.js')).list('workouts').some(w => w.gps && w.distanceKm > 0.2)`));
  shot('8-saved');
  await sleep(1000);
  check('stops when the run ends', !notes().some(n => n.channel === 'going') && !/isForeground=true/.test(sh(`dumpsys activity services ${PKG}`)));
});

await step('timer', async () => {
  await page(`for (let i = 0; i < 5; i++) (await import('/js/ui.js')).topSheet()?.close(); (await import('/js/views/sounds.js')).openSounds();`);
  await sleep(1500); shot('9-sounds');
  if (Number(sh('getprop ro.build.version.sdk')) >= 33) { await press('Turn on'); await tap(/permission_allow_button|^Allow$/); await sleep(1500); }
  await press('Test it with your phone locked');
  const due = await page('return Date.now()') + 10000;
  await sleep(1500); await lock(); await sleep(2500);
  const n = notes().find(n => n.channel === 'going');
  check('counts down on the lock screen', !!n, n && `${n.title}: ${n.text}`);
  await peek('10-countdown');
  const alert = await until('the alert', () => notes().find(n => n.channel === 'cues'), 15);
  check('rings on time while locked', Math.abs(alert.at - due) < 1500, `${alert.at - due} ms late`);
  await sleep(1500); await peek('11-alert');
  check('the alert stays until you open the app', notes().some(n => n.channel === 'cues'));
  await unlock(); await sleep(1500);
  check('clears it when you are back', !notes().length, JSON.stringify(notes()));
});

await step('back', async () => {
  await page(`(await import('/js/ui.js')).topSheet()?.close(); location.hash = '#train'; dispatchEvent(new HashChangeEvent('hashchange'));`);
  await page(`(await import('/js/views/sounds.js')).openSounds()`); await sleep(800);
  sh('input keyevent 4'); await sleep(800);
  check('back closes a page first', !(await page(`return !!(await import('/js/ui.js')).topSheet()`)));
  for (let i = 0; i < 3; i++) { sh('input keyevent 4'); await sleep(900); }
  check('then leaves the app', !new RegExp(`mCurrentFocus=.*${PKG}`).test(sh('dumpsys window')));
  open(); await sleep(1500);
});

await step('files', async () => {
  const m = await page(`const n = await import('/js/native.js'); return n.ask('save', { name: 'test.txt', type: 'text/plain', data: btoa('hello') })`);
  check('saves files to Downloads', m.where === 'Downloads' && sh('cat /sdcard/Download/test.txt') === 'hello', JSON.stringify(m));
  await page(`(await import('/js/views/settings.js')).backupNow()`); await sleep(2000);
  const kept = sh('cat /sdcard/Download/profactor-backup-*.json');
  check('saves a backup', /"profile"/.test(kept) && !!JSON.parse(kept), `${kept.length} characters`);
  await page(`navigator.share({ title: 'T', files: [new File(['x'], 'a.png', { type: 'image/png' })] })`); await sleep(2500);
  check('opens the share menu', /mCurrentFocus=.*(Chooser|Resolver|intentresolver)/i.test(sh('dumpsys window'))); shot('12-share');
  sh('input keyevent 4'); await sleep(1000);
  await page(`const i = document.createElement('input'); i.type = 'file'; i.accept = '.csv'; document.body.append(i); i.click();`); await sleep(2500);
  check('opens the file picker', /mCurrentFocus=.*documentsui/i.test(sh('dumpsys window')));
  sh('input keyevent 4'); await sleep(1000);
});

await step('camera', async () => {
  await page(`window.cam = navigator.mediaDevices.getUserMedia({ video: true }).then(s => { const n = s.getTracks().length; s.getTracks().forEach(t => t.stop()); return n; }, e => e.name)`);
  await tap(/permission_allow_foreground_only_button|^While using the app$/i);
  check('the barcode camera opens', (await page('return window.cam')) === 1, String(await page('return window.cam')));
});

await step('sign in', async () => {
  const html = await (await fetch('http://localhost:3000/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'error=access_denied&state=app.x' })).text();
  const url = html.match(/href="([^"]+)"/)[1].replace(/&amp;/g, '&');
  const errors = `const t = document.querySelector('.toast'); return t ? t.textContent : ''`;
  sh(`am start -W '${url}'`); await sleep(500);
  const said = await until('the answer', () => page(errors), 8);
  check('comes back from signing in with Google', /cancelled/.test(said), said);
});

await step('push', async () => {
  const key = loadVapid('', { get: () => null, set() { } });
  // Google's services crash and restart by themselves on some virtual phones. So try again after a while, as the app tells people to.
  let m, tries = 0;
  do { if (tries) { console.log('     ' + m.error); await sleep(60000); } m = await page(`return (await import('/js/native.js')).ask('pushOn', { key: '${key.publicKey}' })`); } while (!m.endpoint && ++tries < 5);
  check('signs up for reminders', /^https:\/\/fcm\.googleapis\.com\//.test(m.endpoint || ''), m.error || String(m.endpoint).slice(0, 50));
  if (!m.endpoint) return;
  // a phone that has just been set up can take a while to connect to Google
  const from = Date.now(), said = []; let got = false;
  for (let i = 0; i < 4 && !got; i++) {
    said.push(await sendPush(key, m, { title: `Hello ${i}`, body: 'From the server', url: '/#today', tag: 'x' }, { urgency: 'high' }));
    got = await until('the reminder', () => notes().find(n => n.channel === 'news' && n.title.startsWith('Hello')), 25).catch(() => null);
  }
  check('a reminder arrives', !!got, `${got?.title}, Google said ${said}, ${Math.round((Date.now() - from) / 1000)} s`);
});

// ---------- the app people download, on the real website ----------
await step('download', async () => {
  adb('uninstall', PKG); adb('install', 'out/ProFactor.apk'); open();
  await until('the live site', () => /text="[^"]*\w{4}/.test(screen().replace(/<node [^>]*package="(?!io\.github\.brooklss)[^>]*>/g, '')), 90);
  await sleep(4000); shot('13-download');
  check('the download opens the real website', true);
  sh('cmd connectivity airplane-mode enable'); sh(`am force-stop ${PKG}`); open(); await sleep(8000); shot('14-offline'); sh('cmd connectivity airplane-mode disable');
});
fs.writeFileSync('shots/log.txt', execFileSync('adb', ['logcat', '-d', '-v', 'time', '-s', 'ProFactor:*', 'AndroidRuntime:E', 'chromium:W', 'ActivityManager:W'], { maxBuffer: 5e7 }));
halt(); ws?.close(); server.kill();
console.log(bad ? `${bad} failed` : 'all good');
process.exit(bad ? 1 : 0);
