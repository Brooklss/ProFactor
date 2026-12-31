// Offline support and fast starts: every app file is cached and served from the cache right away,
// while a fresh copy is fetched in the background.
const CACHE = 'profactor-v49';
const EXT = 'pf-exercises-2'; // exercise library + photos, kept across app updates
const MAPS = 'pf-map'; // map tiles saved by js/map.js, kept too
const SHELL = ['/', '/index.html', '/css/app.css', '/manifest.webmanifest',
  '/js/app.js', '/js/util.js', '/js/store.js', '/js/calc.js', '/js/foods.js', '/js/charts.js', '/js/ui.js', '/js/vo2.js', '/js/lift.js', '/js/art.js', '/js/pics.js', '/js/estimate.js', '/js/intensity.js', '/js/goals.js', '/js/blocks.js', '/js/views/intensity.js', '/js/views/goal.js', '/js/views/focus.js', '/js/injury.js', '/js/geo.js', '/js/gps.js', '/js/native.js', '/js/steps.js', '/js/views/steps.js', '/js/views/android.js', '/js/map.js',
  '/js/views/today.js', '/js/views/diary.js', '/js/views/add.js', '/js/views/logs.js', '/js/views/train.js', '/js/views/lift.js', '/js/views/progress.js',
  '/js/views/period.js', '/js/xlsx.js', '/js/export.js', '/js/fx.js', '/js/cues.js', '/js/tones.js', '/js/synth.js', '/js/aliases.js', '/js/views/sounds.js', '/js/push.js', '/js/gym.js', '/js/voice.js', '/js/views/tools.js', '/js/views/photos.js', '/js/views/tips.js', '/js/views/quick.js', '/js/views/body.js', '/js/views/injury.js', '/js/views/records.js', '/js/views/cardio.js', '/js/views/recap.js', '/js/views/import.js', '/js/views/friends.js', '/js/views/settings.js', '/js/views/health.js', '/js/views/stepcal.js', '/js/views/onboarding.js', '/js/views/achievements.js', '/js/views/streaks.js', '/js/views/week.js', '/js/ranks.js',
  '/icons/icon.svg', '/icons/apple-touch-icon.png', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', e => {
  // cache each file on its own so one missing file can't break the install
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== EXT && k !== MAPS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isPicture = url => (url.origin === location.origin && url.pathname.startsWith('/ex/')) || url.hostname === 'wsrv.nl' || (/^(upload|thumb)\.wikimedia\.org$/.test(url.hostname) && url.pathname.includes('/commons/'))
  || (/^(cdn\.jsdelivr\.net|yuhonas\.github\.io|raw\.githubusercontent\.com)$/.test(url.hostname) && url.pathname.includes('/free-exercise-db'));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // exercise drawings, library and photos: cache first, so they work offline once seen. Asked for in a way that shows
  // whether it worked: a refused photo must never be saved, or it would stay blank for good
  if (req.method === 'GET' && isPicture(url)) {
    e.respondWith(caches.open(EXT).then(c => c.match(req.url, { ignoreVary: true }).then(hit => hit || fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' })).then(res => {
      if (res.ok) c.put(req.url, res.clone());
      return res;
    }))));
    return;
  }
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/privacy') return;
  const key = req.mode === 'navigate' ? '/index.html' : req;
  // Open instantly from the saved copy and refresh it in the background (stale-while-revalidate).
  // New versions arrive with a new sw.js, which re-downloads every file; the app then offers a refresh.
  const net = fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return res;
  });
  e.waitUntil(net.then(() => { }, () => { }));
  e.respondWith(caches.match(key, { ignoreSearch: true }).then(hit => hit || net.catch(() => caches.match('/index.html'))));
});

// Push notifications (rest timer, friends, reminders)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'ProFactor', {
    body: d.body || '', tag: d.tag || 'pf', renotify: true, silent: false, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/#today' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/#today';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => new URL(w.url).origin === location.origin);
    // the open app goes there itself: loading it again would end a running timer
    if (c) { c.postMessage({ open: url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
