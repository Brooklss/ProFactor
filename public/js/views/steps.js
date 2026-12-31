// The screen for steps from an Android phone or a watch, through Google Health (js/steps.js).
import { get, getAuth } from '../store.js';
import { A, sheet, sheetHead, icon, toast } from '../ui.js';
import { inApp, say } from '../native.js';
import { google, googleOn, canGoogle, pullSteps, stopGoogle } from '../steps.js';
import { num, today, addDays, ago } from '../util.js';
import { lastHealthSteps } from '../calc.js';
import { openStepCals, stepCalsLabel } from './stepcal.js';
import { startGoogle } from './friends.js';
import { onAndroid } from './android.js';

/** On this device, steps come from Google Health and not from Apple Health. */
export const viaGoogle = () => googleOn() || (canGoogle() && onAndroid());
/** Short state for the Settings row. */
export const phoneStepsLabel = () => (!googleOn() ? '' : google.error && google.error !== 'busy' ? '<span class="warn-text">Needs a look</span>' : 'On');

const visit = url => () => { if (inApp) say('open', { url }); else window.open(url, '_blank', 'noopener'); };
const getApp = visit('https://play.google.com/store/apps/details?id=com.fitbit.FitbitMobile');
const PROBLEM = {
  again: ['Connect once more', 'Google stopped sharing your steps. That happens after a new Google password, or when the permission is taken away.'],
  scope: ['Steps weren’t allowed', 'Google asks what ProFactor may see. Keep the box about activity and fitness ticked.'],
  profile: ['Set up Google Health first', 'This Google account has no Google Health profile yet. Open the Google Health app, sign in with the same account, then come back and tap Check now.'],
  setup: ['Not ready yet', 'The person who runs ProFactor still has to finish a setting at Google.'],
  busy: ['Google didn’t answer', 'ProFactor tries again each time you open it.'],
};

export function openPhoneSteps() {
  const sh = sheet(s => {
    const card = (title, text, more = '') => `<div class="card"><b>${title}</b><p class="muted small" style="margin:4px 0 0">${text}</p>${more}</div>`;
    const btn = (label, fn, cls = '') => `<button class="btn ${cls} block mt" data-a="${A(fn)}">${label}</button>`;
    const day = d => { const r = get('steps', d); return r ? num(r.n) : '–'; };
    const row = (l, v) => `<div class="row between recov-row"><span>${l}</span><b>${v}</b></div>`;
    const connect = label => btn(label, () => startGoogle('steps'), 'big');
    const err = PROBLEM[google.error], redo = google.error === 'again' || google.error === 'scope';

    let body;
    if (!getAuth()) body = '<p class="muted">Sign in first, under Settings › Account & sync. Your steps are saved in your account, so they show up on all your devices.</p>';
    else if (googleOn()) {
      body = `${err ? card(...err, redo ? connect('Connect') : google.error === 'profile' ? btn('Get Google Health', getApp, 'ghost') : '') : ''}
        <div class="card">
          ${row('Comes from', 'Google Health')}
          ${row('Today', day(today()))}
          ${row('Yesterday', day(addDays(today(), -1)))}
          ${lastHealthSteps() ? `<button class="row between recov-row press" style="width:100%;text-align:left" data-a="${A(() => openStepCals(s))}"><span>Calories follow steps</span><b>${stepCalsLabel()} ${icon('chevR', 13)}</b></button>` : ''}
          <div class="row between" style="margin-top:10px"><span class="muted small">${google.at ? `Checked ${ago(google.at)}` : ''}</span><button class="link" data-a="${A(async () => { await pullSteps(true); toast(google.error ? 'That didn’t work' : 'Up to date'); })}">Check now</button></div></div>
        ${google.at && !google.found && !err ? card('No steps yet', 'Google Health has none for the last 30 days. No watch? In Google Health, tap <b>Connections</b> and add your phone, so it counts them.', btn('Get Google Health', getApp, 'ghost')) : ''}
        <p class="muted small">New steps come in each time you open ProFactor. Google Health sends them on about once an hour. To hurry it, open Google Health first.</p>
        ${btn('Turn off', async () => { try { await stopGoogle(); toast('Steps are off. The days you have stay.'); } catch (e) { toast(e.message); } }, 'ghost')}`;
    } else {
      body = `<p class="muted" style="margin-top:0">They come from Google Health, Google’s free health app that used to be called Fitbit. Walk more than usual and you can eat more that day.</p>
        ${err ? card(...err) : ''}
        <ol class="steps"><li>Get <button class="link" data-a="${A(getApp)}">Google Health</button> and sign in with your own Google account.</li>
          <li>No watch? In Google Health, tap <b>Connections</b> and add your phone, so it counts your steps.</li>
          <li>Tap Connect below and choose the same account. Google warns that it hasn’t checked ProFactor. Tap <b>Advanced</b>, then <b>Go to ProFactor</b>.</li></ol>
        ${card('What ProFactor sees', `Your step total for each day, starting 30 days back, and nothing else. Google calls it “activity and fitness data”. It’s saved in your account and used for your calories. Friends only see it in challenges you join. You can turn it off any time. <button class="link" data-a="${A(visit(location.origin + '/privacy'))}">Privacy</button>`)}
        ${connect('Connect Google Health')}`;
    }
    return `${sheetHead('Steps from your phone', s)}<div class="pad">${body}</div>`;
  }, { onClose: () => window.removeEventListener('pf:steps', fresh) });
  const fresh = () => sh.update();
  window.addEventListener('pf:steps', fresh);
  if (googleOn()) pullSteps();
  return sh;
}
