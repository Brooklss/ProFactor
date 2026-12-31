// Apple Health (Android phones have their own screen, see steps.js): a web app can't read HealthKit, so an iOS Shortcut does it once a day and posts the data
// to the server, which merges it into this account; it arrives here with the next sync.
// This screen holds the Shortcut's key, the address to post to, and the build steps.
import { S, list, getAuth, apiFetch, sync } from '../store.js';
import { A, sheet, sheetHead, toast, icon, confirmBox } from '../ui.js';
import { lastHealthSteps } from '../calc.js';
import { openStepCals, stepCalsLabel } from './stepcal.js';
import { onAndroid, openAndroidApp } from './android.js';
import { canStep } from '../steps.js';
import { openPhoneSteps } from './steps.js';
import { phoneKind } from '../gps.js';
import { esc, num, today, addDays, prettyDate, ago, kgTo, wUnit } from '../util.js';

const hs = { key: null, last: null, at: 0, err: '' };
const origin = () => location.origin;
const IMPORT = () => `${origin()}/api/health/import`;
const TODAY = () => `${origin()}/api/health/today?date=yesterday`;

/** Health values for one day: { active, resting, dietary, rhr, hrv, sleep } (only those sent). */
export function healthOn(date) { const h = S().health?.[date]; return h && !h.del ? h : null; }
/** Most recent day with any of these Health values in the last `days` days. */
function latestHealth(days = 3) {
  for (let i = 0; i < days; i++) { const d = addDays(today(), -i); const h = healthOn(d); if (h) return { ...h, date: d }; }
  return null;
}
export const usesHealth = () => list('health').length > 0 || list('workouts').some(w => w.src === 'health') || list('steps').some(s => s.src === 'health');

async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`); }
  catch { toast('Long-press it to copy'); }
}
async function load(sh, rotate = false) {
  try {
    const r = await apiFetch('/api/health/key', { method: rotate ? 'POST' : 'GET' });
    Object.assign(hs, { key: r.key, last: r.last, at: Date.now(), err: '' });
  } catch (e) { hs.err = e.message; }
  sh.update();
}

/** Small "Apple Health" card for Today: last night's sleep, resting HR, HRV, active energy. */
export function healthCardHTML() {
  const h = latestHealth(2);
  if (!h) return '';
  const it = (label, v) => v != null ? `<div><div class="stat-l">${label}</div><div class="stat-v">${v}</div></div>` : '';
  const cells = [
    it('Sleep', h.sleep != null ? `${num(h.sleep, 1)}<small> h</small>` : null),
    it('Resting HR', h.rhr != null ? `${num(h.rhr)}<small> bpm</small>` : null),
    it('HRV', h.hrv != null ? `${num(h.hrv)}<small> ms</small>` : null),
    it('Active', h.active != null ? `${num(h.active)}<small> kcal</small>` : null),
  ].filter(Boolean);
  if (!cells.length) return '';
  return `<div class="card press" data-a="${A(() => openHealth())}"><div class="card-head"><h3>${icon('heart', 16)} Apple Health</h3><span class="muted small">${prettyDate(h.date)}</span></div>
    <div class="stat-grid ${cells.length >= 4 ? 'four' : cells.length === 3 ? 'three' : ''}" style="margin:0">${cells.join('')}</div></div>`;
}

const TYPES = [
  ['Steps', 'steps', 'Group By: Day'],
  ['Active Energy', 'activeEnergy', 'Group By: Day'],
  ['Resting Energy', 'restingEnergy', 'Group By: Day'],
  ['Weight', 'weight', 'Sort: Oldest First · add <code>unit</code>'],
  ['Body Fat Percentage', 'bodyFat', 'Sort: Oldest First'],
  ['Water', 'water', 'Group By: Day · add <code>unit</code>'],
  ['Resting Heart Rate', 'restingHR', 'Sort: Oldest First'],
  ['Heart Rate Variability', 'hrv', 'Sort: Oldest First'],
  ['VO2 Max (Cardio Fitness)', 'vo2max', 'Sort: Oldest First'],
  ['Sleep Analysis', 'sleep', '<code>date</code> = End Date, <code>value</code> = Duration; filter Value is not In Bed / Awake'],
  ['Dietary Energy', 'dietaryEnergy', 'Group By: Day · skip if ProFactor writes your food to Health (part 3)'],
];

export function openHealth() {
  if (onAndroid()) return canStep() ? openPhoneSteps() : openAndroidApp();
  const a = getAuth();
  const sh = sheet(s => {
    if (!a) return `${sheetHead('Apple Health', s)}<div class="pad"><p class="muted">Sign in first (Settings › Account & sync). The Shortcut sends your Health data to your account, and it syncs to this phone from there.</p></div>`;
    const k = hs.key;
    const L = hs.last;
    const saved = L?.saved && Object.keys(L.saved).length ? Object.entries(L.saved).map(([m, n]) => `${esc(m)} ${n}`).join(' · ') : '';
    const h = latestHealth(3), steps = S().steps?.[today()];
    const u = S().profile?.units || 'imperial';
    const wt = list('weights').filter(w => w.src === 'health').sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    const lastWo = list('workouts').filter(w => w.src === 'health').sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    const step = (title, body) => `<li><div class="hk-t">${title}</div>${body ? `<div class="small muted">${body}</div>` : ''}</li>`;
    return `${sheetHead('Apple Health', s)}<div class="pad">
      <p class="muted small" style="margin-top:0">A web app can’t read Apple Health directly, so an iPhone <b>Shortcut</b> reads it once a day and sends it to ProFactor. Your steps, weight, body fat, water, workouts, VO2 max, sleep, resting heart rate and HRV then show up here after the next sync.${phoneKind(navigator.userAgent, navigator.maxTouchPoints) ? '' : ' On Android, the ProFactor app gets your steps by itself.'}</p>

      <div class="card"><div class="label">${icon('key', 15)} Your Health key</div>
        ${hs.err ? `<p class="small warn-text">${esc(hs.err)}</p>` : ''}
        <div class="recovery-code mono" style="font-size:13px;letter-spacing:0;word-break:break-all;text-align:center">${k ? esc(k) : 'Loading…'}</div>
        <div class="row gap mt"><button class="btn ghost grow" ${k ? '' : 'disabled'} data-a="${A(() => copy(k, 'Key'))}">${icon('copy', 16)} Copy key</button>
          <button class="btn ghost grow" ${k ? '' : 'disabled'} data-a="${A(async () => { if (await confirmBox('Make a new Health key? The old one stops working, so paste the new key into your Shortcuts.', { ok: 'New key' })) { await load(s, true); toast('New key made. Update your Shortcuts.'); } })}">${icon('sync', 16)} New key</button></div>
        <p class="muted tiny" style="margin:8px 0 0">The key lets a Shortcut add Health data to your account and read your day’s food totals, nothing else. Treat it like a password. If it leaks, make a new one.</p>
        <div class="label mt">${icon('link', 15)} Address to send to</div>
        <div class="row gap" style="align-items:center"><code class="mono grow" style="word-break:break-all">${esc(IMPORT())}</code><button class="icon-btn" aria-label="Copy address" data-a="${A(() => copy(IMPORT(), 'Address'))}">${icon('copy', 18)}</button></div>
      </div>

      <div class="card"><div class="card-head"><h3>Last import</h3><button class="link" data-a="${A(async () => { await load(s); await sync(); s.update(); toast('Checked for new data'); })}">Check now</button></div>
        ${L ? `<div class="small"><b>${ago(L.at)}</b> · ${L.changed ? `${num(L.changed)} new or updated` : 'nothing new'}${saved ? ` <span class="muted">(${saved})</span>` : ''}</div>
          ${L.ignored?.length ? `<details class="how-to"><summary class="small muted"><span>${L.ignored.length} value${L.ignored.length === 1 ? '' : 's'} skipped</span>${icon('chevD', 14)}</summary><ul class="steps small muted">${L.ignored.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}`
        : '<p class="muted small" style="margin:0">Nothing received yet. Build the Shortcut below and run it once.</p>'}
        ${h || steps?.src === 'health' || wt || lastWo ? `<div class="mt">
          ${steps?.src === 'health' ? `<div class="row between recov-row"><span>Steps today</span><b>${num(steps.n)}</b></div>` : ''}
          ${lastHealthSteps() ? `<button class="row between recov-row press" style="width:100%;text-align:left" data-a="${A(() => openStepCals(s))}"><span>Calories follow steps</span><b>${stepCalsLabel()} ${icon('chevR', 13)}</b></button>` : ''}
          ${wt ? `<div class="row between recov-row"><span>Weight · ${prettyDate(wt.date)}</span><b>${num(kgTo(wt.kg, u), 1)} ${wUnit(u)}</b></div>` : ''}
          ${lastWo ? `<div class="row between recov-row"><span>Workout · ${prettyDate(lastWo.date)}</span><b>${esc(lastWo.name)} · ${num(lastWo.minutes)} min</b></div>` : ''}
          ${h?.sleep != null ? `<div class="row between recov-row"><span>Sleep · ${prettyDate(h.date)}</span><b>${num(h.sleep, 1)} h</b></div>` : ''}
          ${h?.active != null || h?.resting != null ? `<div class="row between recov-row"><span>${h.active != null ? 'Active' : ''}${h.active != null && h.resting != null ? ' + ' : ''}${h.resting != null ? 'resting' : ''} · ${prettyDate(h.date)}</span><b>${[h.active, h.resting].filter(v => v != null).map(v => num(v)).join(' + ')} kcal</b></div>` : ''}
          ${h?.dietary != null ? `<div class="row between recov-row"><span>Dietary energy in Health</span><b>${num(h.dietary)} kcal</b></div>` : ''}</div>` : ''}
      </div>

      <div class="section-label">1 · Build the Shortcut</div>
      <div class="card"><ol class="steps hk-steps">
        ${step('Open the Shortcuts app, tap +, and name the shortcut “ProFactor Health”.')}
        ${step('Add <i>Find Health Samples</i>.', 'Type: <b>Steps</b>. Add the filter <b>Start Date is in the last 3 days</b>. Set <b>Group By: Day</b>.')}
        ${step('Add <i>Repeat with Each</i>.', 'It repeats over the Health Samples.')}
        ${step('Inside the repeat, add <i>Dictionary</i> with two items:', '<code>date</code>: <i>Repeat Item</i>, then tap it and choose <b>Start Date</b> with Date Format <b>ISO 8601</b>.<br><code>value</code>: <i>Repeat Item</i>, then tap it and choose <b>Value</b>.')}
        ${step('Still inside, add <i>Add to Variable</i> and name the variable <code>steps</code>.')}
        ${step('Do steps 2–5 again for each Health type you want (table below), each with its own variable.', 'Always use “last 3 days”. If a run is missed, the next one catches up, and yesterday arrives complete.')}
        ${step('Workouts: <i>Find Health Samples</i>, Type <b>Workouts</b>, Start Date is in the last 3 days, no grouping, then <i>Repeat with Each</i> and a <i>Dictionary</i>:', '<code>type</code>: Workout Type (or Name) · <code>start</code>: Start Date (ISO 8601) · <code>end</code>: End Date (ISO 8601) · <code>distance</code>: Distance · <code>kcal</code>: Active Energy · <code>avgHR</code>: Average Heart Rate. Leave out any your iPhone doesn’t offer. Then <i>Add to Variable</i> <code>workouts</code>.')}
        ${step('After the repeats, add <i>Get Contents of URL</i>.', `URL: the address above. Tap <b>Show More</b>. Method: <b>POST</b>. Headers: add <code>x-health-key</code> with your key. Request Body: <b>JSON</b>, with one field per variable: <code>steps</code> → the steps variable, <code>workouts</code> → the workouts variable, and so on (field type Text is fine).`)}
        ${step('Optional: add <i>Show Result</i> at the end, then tap ▶ to run it once.', 'You should see “ProFactor: saved …”. If you see an error about the key, copy it again.')}
      </ol>
        <details class="how-to"><summary><b class="small">Health types and their names</b>${icon('chevD', 16)}</summary>
          ${TYPES.map(([t, key, note]) => `<div class="list-row small" style="align-items:flex-start"><span class="grow">${t}<div class="muted tiny">${note}</div></span><code>${key}</code></div>`).join('')}
          <p class="muted tiny">Units: send <code>unit</code> (Repeat Item › Unit) for weight and water. Without it, ProFactor uses your units setting (${u === 'metric' ? 'kg and ml' : 'lb and fl oz'}). Values that look wrong, like a 5 kg weight, are skipped.</p>
        </details></div>

      <div class="section-label">2 · Run it every day</div>
      <div class="card"><ol class="steps hk-steps">
        ${step('In Shortcuts, open <b>Automation</b> and tap <b>+</b>, then <b>Time of Day</b>.')}
        ${step('Pick a time you usually have your phone in hand, e.g. 8:00 AM, and set Repeat: <b>Daily</b>.', 'Health data is locked while the iPhone is locked, so a 3 AM run can fail. The 3-day window covers any misses.')}
        ${step('Choose <b>Run Immediately</b> and turn off “Notify When Run” if you like.')}
        ${step('Tap Next and pick “ProFactor Health”.')}
        ${step('Optional: add the same automation again at noon, 5 PM and 9 PM.', 'Your calories follow your steps and cardio. With more runs, they raise today’s calories. With one morning run, they count the next day.')}
      </ol><p class="muted tiny" style="margin:0">Data appears in ProFactor the next time the app syncs (when you open it). Re-sending a day updates it; nothing is counted twice.</p></div>

      <div class="section-label">3 · Optional: write your food into Health</div>
      <div class="card"><p class="small muted" style="margin-top:0">Logs yesterday’s ProFactor calories and macros as Health samples, so other apps see them. Add these actions to the end of the same Shortcut, or make a second one in the same automation:</p>
        <ol class="steps hk-steps">
          ${step('<i>Get Contents of URL</i>', `URL: <code class="mono" style="word-break:break-all">${esc(TODAY())}</code> · Method <b>GET</b> · Header <code>x-health-key</code> with your key.`)}
          ${step('<i>Get Dictionary Value</i> for <code>calories</code>, then <i>If</i> it is greater than 0:')}
          ${step('Inside the If, add <i>Log Health Sample</i>.', 'Type <b>Dietary Energy</b>, Value: the dictionary value, Date: <i>Get Dictionary Value</i> <code>logDate</code> (noon yesterday). If your iPhone won’t take it, use <i>Adjust Date</i> to subtract 1 day from Current Date.')}
          ${step('Repeat with <code>protein</code> → Protein, <code>carbs</code> → Carbohydrates, <code>fat</code> → Total Fat (grams). Optional: <code>fiber</code>, <code>sugar</code>, <code>sodium</code> (mg).')}
        </ol>
        <p class="muted tiny" style="margin:0">Run it once a day. Every run adds new samples, so running it twice counts the day twice in Health. If you do this, leave Dietary Energy out of part 1.</p></div>
    </div>`;
  }, { full: true });
  if (a && (!hs.key || Date.now() - hs.at > 3e4)) load(sh);
  return sh;
}
