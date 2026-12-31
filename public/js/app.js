// App shell: routing, tab bar, render loop, startup.
import { inApp, app, hear, say, hello } from './native.js'; // first: the others look for what it adds
import { S, subscribe, isOnboarded, getAuth, sync, setSummariesProvider, apiFetch, hasUnsynced, syncStatus } from './store.js';
import { A, mount, icon, topSheet, toast, DESK_MQ } from './ui.js';
import { openSettings } from './views/settings.js';
import { $ } from './util.js';
import { dailySummaries } from './calc.js';
import { renderToday } from './views/today.js';
import { renderDiary } from './views/diary.js';
import { renderTrain } from './views/train.js';
import { renderProgress, progUI } from './views/progress.js';
import { renderFriends, setFriendsConfig, loadChallenges, handleGoogleReturn } from './views/friends.js';
import { renderOnboarding } from './views/onboarding.js';
import { openAdd, setConfig } from './views/add.js';
import { diaryUI } from './views/diary.js';
import { liveBarHTML, openLive } from './views/lift.js';
import { openRunLive } from './views/cardio.js';
import { setPushKey, syncTz, healPush } from './push.js';
import { pullSteps } from './steps.js';

const TABS = [
  { id: 'today', label: 'Today', icon: 'home', render: renderToday },
  { id: 'diary', label: 'Diary', icon: 'book', render: renderDiary },
  { id: 'train', label: 'Train', icon: 'dumbbell', render: renderTrain },
  { id: 'progress', label: 'Progress', icon: 'chart', render: renderProgress },
  { id: 'friends', label: 'Friends', icon: 'users', render: renderFriends },
];
const opened = location.hash;
let tab = (opened.slice(1) || 'today');
if (!TABS.find(t => t.id === tab)) tab = 'today';

export function go(id, sub) {
  tab = id;
  if (id === 'progress' && sub) progUI.sec = sub;
  history.replaceState(null, '', '#' + id);
  render();
  window.scrollTo(0, 0);
  if (id === 'friends' && getAuth()) loadChallenges();
}

// a tapped notification: '/#train', or '/#lift' for the workout in progress
function follow(url) {
  const id = String(url).split('#')[1];
  if (id === 'lift') { if (tab !== 'train') go('train'); if (S().liveLift?.active) openLive(); }
  else if (id === 'run') { if (tab !== 'train') go('train'); openRunLive(); }
  else if (TABS.some(t => t.id === id) && id !== tab) go(id);
}
// the Android app was opened from a notification, or by the browser after signing in with Google
function openLink(url) {
  if (!url.includes('#gauth')) { if (isOnboarded()) follow(url); return; }
  history.replaceState(null, '', url.slice(url.indexOf('#'))); handleGoogleReturn().catch(() => { });
}
hear('link', m => openLink(m.url));
hear('back', () => {
  if (topSheet()) return topSheet().close();
  if (document.body.classList.contains('timer-open')) return document.querySelector('.timer-screen .icon-btn')?.click();
  if (tab !== 'today' && isOnboarded()) return go('today');
  say('leave');
});
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.open && isOnboarded()) follow(e.data.open); });

const view = $('#view');
const nav = $('#tabbar');
let lastScrollKey = '';
function render() {
  applyTheme();
  if (!isOnboarded()) {
    nav.hidden = true; $('#fab').hidden = true; $('#livebar').innerHTML = '';
    mount(view, renderOnboarding);
    return;
  }
  if (!render.fixed) { render.fixed = 1; import('./lift.js').then(m => { m.fixCustomMuscles(); m.fixOldPartials(); }).catch(() => { }); }
  nav.hidden = false; $('#fab').hidden = tab === 'friends' || tab === 'train' || tab === 'today'; // Today has its own log buttons
  const t = TABS.find(x => x.id === tab);
  const y = window.scrollY;
  mount(view, t.render);
  if (lastScrollKey === tab) window.scrollTo(0, y);
  lastScrollKey = tab;
  // the brand, Log food and Settings items only show in the desktop sidebar (hidden by CSS on phones)
  mount(nav, () => `<div class="nav-brand"><img src="/icons/icon.svg" alt=""><b>ProFactor</b></div>
    <button class="nav-log" data-a="${A(() => openAdd({ date: tab === 'diary' ? diaryUI.date : undefined }))}">${icon('plus', 18)}<span>Log food</span></button>
    ${TABS.map(x => `<button class="${x.id === tab ? 'on' : ''}" data-a="${A(() => go(x.id))}">${icon(x.icon, 24)}<span>${x.label}</span></button>`).join('')}
    <button class="nav-foot" data-a="${A(openSettings)}">${icon('gear', 22)}<span>Settings</span></button>`);
  mount($('#livebar'), liveBarHTML);
  netBar();
  $('#fab').style.bottom = $('#livebar').innerHTML ? 'calc(136px + var(--safe-b))' : '';
}
// Re-render on state changes, but not while the user is typing in the main view.
let pending = false;
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const ae = document.activeElement;
    if (ae && view.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && ae.type !== 'checkbox' && ae.type !== 'range') {
      ae.addEventListener('blur', () => scheduleRender(), { once: true });
      return;
    }
    render();
  });
}
subscribe(scheduleRender);
window.addEventListener('pf:render', scheduleRender);
// crossing the desktop breakpoint switches between the phone and desktop layouts
DESK_MQ.addEventListener('change', () => render());

window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h !== tab && TABS.find(t => t.id === h)) go(h); });
$('#fab').addEventListener('click', () => openAdd({ date: tab === 'diary' ? diaryUI.date : undefined }));

function applyTheme() {
  const th = S().settings?.theme || 'dark';
  const dark = th === 'dark' || (th === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#ffffff');
  if (inApp && app.dark !== dark) { app.dark = dark; say('theme', { dark }); }
}

// live ticking for fasting timer on Today
setInterval(() => {
  const el = document.getElementById('fast-tick');
  const f = S().fastActive;
  if (el && f) { const s = Math.floor((Date.now() - f.start) / 1000); el.textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
}, 1000);

// day rollover + periodic sync
let lastDay = new Date().toDateString();
setInterval(() => { if (new Date().toDateString() !== lastDay) { lastDay = new Date().toDateString(); render(); } }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync().finally(pullSteps); render(); if (inApp) hello(); } });
setInterval(() => { if (document.visibilityState === 'visible') sync().finally(pullSteps); }, 5 * 60000);

setSummariesProvider(() => dailySummaries(120));

// ---- offline mode: everything is saved on the phone; sync catches up when the connection returns ----
function netBar() {
  const el = $('#netbar'); if (!el) return;
  const off = !navigator.onLine;
  el.hidden = !off;
  if (off) el.innerHTML = `${icon('sync', 14)}<span><b>Offline</b> · everything still works and is saved on this phone${getAuth() ? '. It will sync when you’re back online.' : '.'}</span>`;
}
window.addEventListener('offline', () => { netBar(); render(); });
window.addEventListener('online', async () => {
  netBar();
  const pending = hasUnsynced();
  if (getAuth()) await sync();
  try { const cfg = await apiFetch('/api/config'); localStorage.setItem('pf:cfg', JSON.stringify(cfg)); setConfig(cfg); setFriendsConfig(cfg); setPushKey(cfg.pushKey); } catch { }
  if (pending && syncStatus.state === 'ok') toast('Back online · your changes are synced');
  render();
});

async function start() {
  try { const c = JSON.parse(localStorage.getItem('pf:cfg') || 'null'); if (c) { setConfig(c); setFriendsConfig(c); setPushKey(c.pushKey); } } catch { }
  render();
  if (opened === '#lift' && isOnboarded()) follow(opened);
  try {
    const cfg = await apiFetch('/api/config');
    localStorage.setItem('pf:cfg', JSON.stringify(cfg));
    setConfig(cfg); setFriendsConfig(cfg); setPushKey(cfg.pushKey);
  } catch { /* offline: use the saved config */ }
  await handleGoogleReturn().catch(() => { });
  if (inApp) {
    const m = await hello(); if (m.link) openLink(m.link);
    if (m.died) toast('Your phone closed ProFactor during your run. Set its battery use to Unrestricted.', () => say('settings', { page: 'app' }), { label: 'Settings', ms: 12000 });
  }
  if (getAuth()) { syncTz(); healPush(); sync().finally(pullSteps); }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker?.register('/sw.js').then(r => { document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); }); }).catch(() => { });
    // a new version finished downloading: offer to switch now (never mid-workout)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      if (S().liveLift?.active || document.body.classList.contains('timer-open')) return;
      toast('ProFactor was updated', () => location.reload(), { label: 'Refresh', ms: 12000 });
    });
  }
}
start();
