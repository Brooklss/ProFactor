// Getting the Android app: shown in Android browsers only.
import { A, sheet, sheetHead } from '../ui.js';
import { getAuth } from '../store.js';
import { inApp, app, NEWEST } from '../native.js';
import { phoneKind } from '../gps.js';

export const wantsApp = () => !inApp && phoneKind(navigator.userAgent, navigator.maxTouchPoints) === 'android';
/** This is an Android phone, in a browser or in the app. */
export const onAndroid = () => inApp || wantsApp();
export const oldApp = () => inApp && app.version < NEWEST;

export function openAndroidApp() {
  sheet(sh => `${sheetHead(oldApp() ? 'Update the app' : 'ProFactor for Android', sh)}<div class="pad">
    <p class="muted" style="margin-top:0">${oldApp() ? 'The new version gets your steps from this phone. Install it over this one. Your data stays.' : 'The same ProFactor. It also gets your steps from this phone, and runs, rests and interval timers keep going while it’s locked.'}</p>
    ${inApp || getAuth() ? '' : '<div class="card pad"><b>Sign up first</b><p class="muted small" style="margin:4px 0 0">What you logged here is only in this browser. With an account it moves to the app when you sign in there.</p></div>'}
    <button class="btn block big mt" data-a="${A(() => { location.href = '/android'; })}">Download</button>
    <ol class="steps mt"><li>Open the downloaded file, <b>ProFactor.apk</b>.</li><li>Android asks if your browser may install apps. Tap <b>Settings</b>, allow it, and go back.</li><li>Tap <b>Install</b>. If Play Protect stops you because it doesn’t know the app, tap <b>More details</b>, then <b>Install anyway</b>.</li></ol>
    <p class="muted small">It isn’t in the Play Store, so Android warns you about it. The code is open: <a class="link" href="https://github.com/Brooklss/ProFactor/tree/master/android" target="_blank" rel="noopener">see it on GitHub</a>.</p></div>`);
}
