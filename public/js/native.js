// The Android app (the android/ folder) is this website in a window of its own, plus what a web page can't do: GPS and timers
// with the phone locked, a share menu, saving files. `window.pfApp` is its line to us, and only exists there, on our own address.
const port = globalThis.pfApp || null;
export const inApp = !!port;
/** version: the installed app. notify: it may show notifications. push: this phone's address for them. */
export const app = { version: Number(/ProFactorApp\/(\d+)/.exec(navigator.userAgent)?.[1]) || 0, notify: false, push: '' };
/** The newest app there is. Raise it together with versionCode in android/app/build.gradle. */
export const NEWEST = 1;

const ears = {}, waiting = new Map();
let n = 0;
/** Runs fn({ ... }) whenever the app says `name`. */
export const hear = (name, fn) => { ears[name] = fn; };
export const say = (what, data = {}) => { port?.postMessage(JSON.stringify({ do: what, ...data })); };
/** Like say, and resolves to the app's answer. */
export const ask = (what, data = {}) => new Promise(done => { const id = ++n; waiting.set(id, done); say(what, { ...data, id }); });
if (port) port.onmessage = e => {
  let m; try { m = JSON.parse(e.data); } catch { return; }
  if (!m.id) return ears[m.on]?.(m);
  const done = waiting.get(m.id); waiting.delete(m.id); done?.(m);
};
/** Notifications may have been allowed or blocked in the phone's settings meanwhile. Also brings a link the app was opened with. */
export const hello = () => ask('hello').then(m => { app.notify = !!m.notify; app.push = m.push || ''; return m; });

// ---------- what a browser has and an app window doesn't, under the same names ----------
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });
const put = (name, value) => { try { Object.defineProperty(navigator, name, { value, configurable: true }); } catch { } };
if (inApp) {
  put('canShare', d => !(d?.files || []).some(f => !/^(image|text)\//.test(f.type)));
  put('share', async ({ title = '', text = '', url = '', files = [] } = {}) => say('share', {
    title, text: [text, url].filter(Boolean).join('\n'), files: await Promise.all([...files].map(async f => ({ name: f.name, type: f.type, data: await b64(f) }))),
  }));
  put('wakeLock', { request: async () => { const l = { released: false, release: async () => { l.released = true; say('screen', { on: false }); } }; say('screen', { on: true }); return l; } });
  // speech to text goes through the phone's own dialog
  window.SpeechRecognition = class {
    start() {
      ask('listen', { lang: this.lang || '' }).then(m => {
        if (m.text) this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: m.text }], { isFinal: true })] });
        else if (m.error) this.onerror?.({ error: m.error });
        this.onend?.();
      });
    }
    stop() { }
    abort() { this.onresult = this.onerror = this.onend = null; }
  };
  // download links
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[download]'); if (!a?.href.startsWith('blob:')) return;
    e.preventDefault();
    const name = a.download;
    fetch(a.href).then(r => r.blob()).then(async f => ask('save', { name, type: f.type || 'application/octet-stream', data: await b64(f) }))
      .then(m => m.where && window.dispatchEvent(new CustomEvent('pf:toast', { detail: `Saved to ${m.where}` })));
  }, true);
}
