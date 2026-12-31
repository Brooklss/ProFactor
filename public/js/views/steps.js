// Android: getting steps from this phone. What the page can do is in js/steps.js, the reading itself in the app (Steps.kt).
import { S, get } from '../store.js';
import { A, sheet, sheetHead, icon, toast } from '../ui.js';
import { say } from '../native.js';
import { phone, pullSteps, connectSteps, stopSteps, stepSource } from '../steps.js';
import { num, today, addDays, ago } from '../util.js';
import { lastHealthSteps } from '../calc.js';
import { openStepCals, stepCalsLabel } from './stepcal.js';

const store = id => () => say('open', { url: 'https://play.google.com/store/apps/details?id=' + id });
/** Short state for the Settings row. */
export const phoneStepsLabel = () => (phone.on ? 'On' : phone.way ? '<span class="warn-text">Not allowed</span>' : '');

export function openPhoneSteps() {
  let asking = false;
  const sh = sheet(s => {
    const connect = way => async () => {
      if (asking) return;
      asking = true;
      const was = phone.on;
      await connectSteps(way).finally(() => { asking = false; });
      if (phone.on && !was) toast('Your steps are connected');
    };
    const big = (label, fn) => `<button class="btn block big mt" data-a="${A(fn)}">${label}</button>`;
    const ghost = (label, fn) => `<button class="btn ghost block mt" data-a="${A(fn)}">${label}</button>`;
    const card = (title, text, more = '') => `<div class="card"><b>${title}</b><p class="muted small" style="margin:4px 0 0">${text}</p>${more}</div>`;
    const day = d => { const r = get('steps', d); return r ? num(r.n) : '–'; };
    const row = (l, v) => `<div class="row between recov-row"><span>${l}</span><b>${v}</b></div>`;
    const { way, on } = phone, both = phone.connect === 'yes';

    let body = '';
    if (!phone.ready) body = '<p class="muted">Loading…</p>';
    else if (on) {
      const none = !phone.found && !phone.error;
      body = `<div class="card">
          ${row('Comes from', way === 'connect' ? 'Health Connect' : 'This phone')}
          ${row('Today', day(today()))}
          ${row('Yesterday', day(addDays(today(), -1)))}
          ${lastHealthSteps() ? `<button class="row between recov-row press" style="width:100%;text-align:left" data-a="${A(() => openStepCals(s))}"><span>Calories follow steps</span><b>${stepCalsLabel()} ${icon('chevR', 13)}</b></button>` : ''}
          <div class="row between" style="margin-top:10px"><span class="muted small">Checked ${ago(phone.at)}</span><button class="link" data-a="${A(async () => { await pullSteps(); toast(phone.error ? 'That didn’t work. Try again in a minute.' : 'Up to date'); })}">Check now</button></div></div>
        ${phone.error ? card('Your phone didn’t answer', 'ProFactor tries again each time you open it.') : ''}
        ${none && way === 'phone' ? card('No steps yet', 'Counting has started. Walk a little, then open ProFactor again.') : ''}
        ${none && way === 'connect' ? (phone.counts ? card('No steps yet', 'Your phone counts from now on. The first steps show up after a few minutes of walking.')
          : card('Health Connect is empty', `No app has put steps in it yet. In your watch’s or step counter’s app, such as Samsung Health or Fitbit, turn on sharing with Health Connect.${phone.counter === 'yes' ? ' No such app? Let this phone count.' : ''}`,
            phone.counter === 'yes' ? ghost('Count with this phone', connect('phone')) : '')) : ''}
        ${way === 'phone' && both ? card('Do you wear a watch?', 'Health Connect also has the steps from watches and other apps.', ghost('Use Health Connect', connect('connect'))) : ''}
        <p class="muted small">New steps come in each time you open ProFactor. There’s nothing to run.</p>
        <button class="btn ghost block mt" data-a="${A(async () => { await stopSteps(); toast('Steps are off. The days you have stay.'); })}">Turn off</button>`;
    } else if (way) {
      body = `${card('ProFactor may not read your steps', way === 'connect' ? 'Turn on <b>Steps</b> for ProFactor in Health Connect, then come back here.' : 'In your phone’s settings, open <b>Permissions › Physical activity</b> and allow it, then come back here.')}
        ${big('Open settings', () => say('settings', { page: 'steps' }))}
        ${ghost('Cancel', async () => { await stopSteps(); })}`;
    } else {
      const watch = both ? '' : phone.connect === 'get' ? card('Do you wear a watch?', 'Then get Health Connect, a free app from Google. Turn on sharing with it in your watch’s app, and come back here.', ghost('Get Health Connect', store('com.google.android.apps.healthdata'))) : '';
      body = `<p class="muted" style="margin-top:0">ProFactor gets your steps each time you open it. Walk more than usual and you can eat more that day.</p>
        ${both ? `${big('Connect', connect('connect'))}<p class="muted small mt">Android asks if ProFactor may read your steps from Health Connect. That’s where your phone, your watch and apps like Samsung Health and Fitbit keep them. The last 30 days come along.</p>`
          : phone.counter === 'yes' ? `${big('Count with this phone', connect('phone'))}<p class="muted small mt">Your phone counts from now on, also while ProFactor is closed.</p>${watch}`
            : phone.counter === 'get' ? `${card('Update Google Play services', 'It counts the steps on this phone, and yours is too old.')}${big('Update', store('com.google.android.gms'))}${watch}`
              : watch || card('Not on this phone', 'It has no step counter and no Health Connect. You can still type your steps in.')}`;
    }
    return `${sheetHead('Steps from your phone', s)}<div class="pad">${body}</div>`;
  }, { onClose: () => window.removeEventListener('pf:steps', fresh) });
  const fresh = () => sh.update();
  window.addEventListener('pf:steps', fresh);
  pullSteps();
  return sh;
}
