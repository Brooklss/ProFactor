// Settings: profile, goal & program, targets, preferences, account, data.
import { S, setSingle, getAuth, apiFetch, exportJSON, replaceAll, merge, resetAll, list, add, sync, syncStatus } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg, confirmBox, promptBox } from '../ui.js';
import { esc, num, r0, r1, today, kgTo, toKg, wUnit, fmtHeight, cmTo, toCm, mlTo, toMl, waterUnit, DOW_LONG, DOW, ago } from '../util.js';
import { ACTIVITY, DIETS, PROTEIN_LEVELS, recommendTargets, targetsOn, currentWeight, ageOf, buildCheckin, tdeeOn } from '../calc.js';
import { authHTML, signOut, showRecovery, startGoogle } from './friends.js';
import { openImport } from './import.js';
import { openHealth, usesHealth } from './health.js';
import { pushStatus, enablePush, disablePush, testPush, syncTz } from '../push.js';

const acct = { me: null, at: 0 };
export function openSettings() {
  if (getAuth() && Date.now() - acct.at > 6e4) { acct.at = Date.now(); apiFetch('/api/me').then(r => { acct.me = r; st?.update(); }).catch(() => { }); }
  const st = sheet(sh => {
    const p = S().profile || {}, plan = S().plan || {}, set = S().settings;
    const u = p.units || 'imperial';
    const tg = targetsOn(today());
    const a = getAuth();
    const row = (ic, label, val, fn) => `<button class="row-btn" data-a="${A(fn)}">${icon(ic, 18)}<span class="grow">${label}</span><span class="muted small">${val}</span>${icon('chevR', 16)}</button>`;
    return `${sheetHead('Settings', sh)}<div class="pad">
      <div class="section-label">Plan</div>
      ${row('target', 'Goal', plan.goal === 'maintain' ? 'Maintain' : `${plan.goal === 'lose' ? 'Lose' : 'Gain'} ${plan.ratePct}%/wk`, () => openGoal(sh))}
      ${row('book', 'Program', plan.program === 'manual' ? 'Manual' : 'Coached', () => openProgramSettings(sh))}
      ${row('chart', 'Diet & protein', `${DIETS[plan.diet]?.label || 'Balanced'} · ${PROTEIN_LEVELS[plan.protein]?.label || 'Moderate'}`, () => openProgramSettings(sh))}
      ${row('clock', 'Calorie shifting', plan.shift?.days?.length ? `+${plan.shift.kcal} on ${plan.shift.days.map(d => DOW[d]).join(', ')}` : 'Off', () => openShift(sh))}
      <div class="muted small pad-y">Today's targets: <b>${num(tg.cal)} kcal</b> · ${tg.p}P / ${tg.c}C / ${tg.f}F</div>

      <div class="section-label">Profile</div>
      ${row('users', 'Name', esc(p.name || '–'), async () => { const v = await promptBox('Your name', { value: p.name || '' }); if (v != null) { setSingle('profile', { ...S().profile, name: v.trim() }); sh.update(); } })}
      ${row('info', 'Sex · Age', `${p.sex === 'female' ? 'Female' : 'Male'} · ${ageOf(p)}`, () => openBody(sh))}
      ${row('ruler', 'Height', fmtHeight(p.heightCm, u), () => openBody(sh))}
      ${row('walk', 'Activity level', ACTIVITY[p.activity]?.label || '–', () => openBody(sh))}

      <div class="section-label">Preferences</div>
      <div class="row-btn">${icon('scale', 18)}<span class="grow">Units</span>${seg([{ v: 'imperial', label: 'lb / in' }, { v: 'metric', label: 'kg / cm' }], u, v => { setSingle('profile', { ...S().profile, units: v }); sh.update(); }, 'mini')}</div>
      <div class="row-btn">${icon('moon', 18)}<span class="grow">Theme</span>${seg([{ v: 'dark', label: 'Dark' }, { v: 'light', label: 'Light' }, { v: 'auto', label: 'Auto' }], set.theme, v => { setSingle('settings', { ...S().settings, theme: v }); sh.update(); }, 'mini')}</div>
      ${row('drop', 'Water goal', `${num(mlTo(set.waterGoalMl, u))} ${waterUnit(u)}`, async () => { const v = await promptBox(`Daily water goal (${waterUnit(u)})`, { type: 'number', value: r0(mlTo(set.waterGoalMl, u)) }); if (v) { setSingle('settings', { ...S().settings, waterGoalMl: toMl(Number(v), u) }); sh.update(); } })}
      ${row('walk', 'Step goal', num(set.stepGoal), async () => { const v = await promptBox('Daily step goal', { type: 'number', value: set.stepGoal }); if (v) { setSingle('settings', { ...S().settings, stepGoal: Number(v) }); sh.update(); } })}
      ${row('book', 'Meal names', (S().meals?.list || []).join(', '), () => openMeals(sh))}
      <div class="row-btn">${icon('heart', 18)}<span class="grow">Workout sounds</span><input type="checkbox" class="toggle" ${set.sounds ? 'checked' : ''} data-ch="${A(el => setSingle('settings', { ...S().settings, sounds: el.checked }))}"></div>
      <div class="row-btn">${icon('spark', 18)}<span class="grow">Workout haptics</span><input type="checkbox" class="toggle" ${set.haptics !== false ? 'checked' : ''} data-ch="${A(el => setSingle('settings', { ...S().settings, haptics: el.checked }))}"></div>
      ${row('bell', 'Notifications', set.notify ? 'On' : 'Off', () => openNotifications(sh))}
      <div class="row-btn">${icon('chat', 18)}<span class="grow">Voice coaching</span><input type="checkbox" class="toggle" ${set.voice ? 'checked' : ''} data-ch="${A(el => setSingle('settings', { ...S().settings, voice: el.checked }))}"></div>

      <div class="section-label">Account & sync</div>
      ${a ? `<div class="row-btn">${icon('users', 18)}<span class="grow">@${esc(a.user.username)}</span><span class="muted small">${syncStatus.at ? 'synced ' + ago(syncStatus.at) : ''}</span></div>
        ${row('sync', 'Sync now', syncStatus.state === 'error' ? esc(syncStatus.error || 'error') : '', async () => { await sync(); toast(syncStatus.state === 'ok' ? 'Synced' : syncStatus.state === 'offline' ? 'You’re offline. It will sync when you reconnect.' : 'Sync failed: ' + syncStatus.error); sh.update(); })}
        ${row('users', acct.me?.google ? 'Google sign-in' : 'Connect Google', acct.me?.google ? 'Connected' : '', () => acct.me?.google ? disconnectGoogle(sh) : startGoogle('link'))}
        ${row('lock', acct.me && !acct.me.hasPassword ? 'Set a password' : 'Change password', '', () => changePassword(sh))}
        ${row('key', 'Recovery code', acct.me && !acct.me.hasRecovery ? '<span class="warn-text">Not set up</span>' : '', () => newRecovery(sh))}
        ${acct.me?.admin ? row('users', 'Reset a friend’s password', '', () => friendReset()) : ''}
        ${row('x', 'Sign out', '', () => signOut().then(() => { acct.me = null; sh.update(); }))}` : `<div class="mt">${authHTML()}</div>`}

      ${a ? `<div class="section-label">Privacy</div>
        <div class="row-btn">${icon('users', 18)}<span class="grow">Post to my feed<br><span class="muted small">${set.shareWorkouts !== false ? 'Friends see your workouts, cardio, wins and routines' : 'Off: nothing is posted and your profile is private'}</span></span><input type="checkbox" class="toggle" ${set.shareWorkouts !== false ? 'checked' : ''} data-ch="${A(el => setFeedOn(el.checked, sh))}"></div>` : ''}

      <div class="section-label">Connections</div>
      ${row('heart', 'Connect Apple Health', usesHealth() ? 'Connected' : '', openHealth)}

      <div class="section-label">Data</div>
      ${backupCardHTML(sh)}
      ${row('chart', 'Export everything (Excel, all sheets)', '', exportExcel)}
      ${row('chart', 'Export diary (CSV)', '', exportCSV)}
      <button class="row-btn" data-a="${A(() => openImport())}">${icon('upload', 18)}<span class="grow">Import CSV (Hevy, Strong, MyFitnessPal…)</span>${icon('chevR', 16)}</button>
      <label class="row-btn">${icon('sync', 18)}<span class="grow">Import backup</span>${icon('chevR', 16)}<input type="file" accept="application/json,.json" hidden data-ch="${A(el => importBackup(el.files[0]))}"></label>
      ${row('info', 'Add to iPhone home screen', '', openInstallHelp)}
      <button class="row-btn danger-text" data-a="${A(async () => { if (await confirmBox('Erase ALL data on this device? Synced data stays on the server.', { ok: 'Erase', danger: true })) { resetAll(); location.reload(); } })}">${icon('trash', 18)}<span class="grow">Erase data on this device</span></button>
      <p class="muted tiny center mt">ProFactor · personal nutrition & fitness coach</p>
    </div>`;
  }, { full: true });
}

function openGoal(parent) {
  const p = S().profile, plan = { ...S().plan };
  const u = p.units || 'imperial';
  const st = { goal: plan.goal, rate: plan.ratePct ?? 0.5, target: plan.targetWeightKg ? r1(kgTo(plan.targetWeightKg, u)) : '' };
  sheet(sh => {
    const kg = currentWeight() || p.weightKg;
    const perWk = st.rate / 100 * kg;
    return `${sheetHead('Goal', sh)}<div class="pad">
      ${seg([{ v: 'lose', label: 'Lose' }, { v: 'maintain', label: 'Maintain' }, { v: 'gain', label: 'Gain' }], st.goal, v => { st.goal = v; st.rate = v === 'gain' ? 0.25 : v === 'lose' ? 0.5 : 0; sh.update(); })}
      ${st.goal !== 'maintain' ? `<label class="field"><span>Target weight (${wUnit(u)})</span><input class="input" type="number" inputmode="decimal" value="${esc(st.target)}" data-in="${A(el => { st.target = el.value; })}"></label>
      <label class="field"><span>Rate: ${num(st.rate, 2)}% of body weight / week ≈ ${num(kgTo(perWk, u), 2)} ${wUnit(u)}/wk</span>
        <input type="range" min="${st.goal === 'gain' ? 0.1 : 0.2}" max="${st.goal === 'gain' ? 0.75 : 1.25}" step="0.05" value="${st.rate}" data-ch="${A(el => { st.rate = Number(el.value); sh.update(); })}"></label>
      <p class="muted small">${rateAdvice(st.goal, st.rate)}</p>` : '<p class="muted">Your targets will match your expenditure to keep your weight stable.</p>'}
      <button class="btn block mt" data-a="${A(() => {
        const np = { ...S().plan, goal: st.goal, ratePct: st.goal === 'maintain' ? 0 : st.rate, targetWeightKg: st.target ? toKg(Number(st.target), u) : null };
        setSingle('plan', np); add('checkins', buildCheckin()); toast('Goal updated · new targets set'); sh.close(); parent.update();
      })}">Save goal</button></div>`;
  });
}
export function rateAdvice(goal, rate) {
  if (goal === 'lose') return rate <= 0.4 ? 'Gentle: easiest to sustain, best muscle retention.' : rate <= 0.75 ? 'Moderate: a solid balance of speed and comfort.' : 'Aggressive: faster, but expect more hunger. Keep protein high and lift weights.';
  if (goal === 'gain') return rate <= 0.25 ? 'Lean gain: minimizes fat gain. Ideal for experienced lifters.' : 'Faster gain: good for beginners or those who struggle to eat enough.';
  return '';
}

function openProgramSettings(parent) {
  const plan = { ...S().plan };
  const st = { program: plan.program || 'coached', diet: plan.diet || 'balanced', protein: plan.protein || 'moderate', checkinDay: plan.checkinDay ?? 1, manual: JSON.parse(JSON.stringify(plan.manual || { all: targetsOn(today()), perDay: false, days: {} })) };
  sheet(sh => {
    const m = st.manual;
    const macroIn = (obj, k, l) => `<label class="field"><span>${l}</span><input class="input" type="number" inputmode="numeric" value="${esc(obj?.[k] ?? '')}" data-in="${A(el => { obj[k] = Number(el.value); if (k !== 'cal') { obj.cal = r0((obj.p || 0) * 4 + (obj.c || 0) * 4 + (obj.f || 0) * 9); const c = el.closest('.macro-in')?.querySelector('.calc-cal'); if (c) c.textContent = `${obj.cal} kcal from macros`; } })}"></label>`;
    const macroBox = (obj, label) => `<div class="macro-in card pad"><b>${label}</b><div class="grid3">${macroIn(obj, 'p', 'Protein')}${macroIn(obj, 'c', 'Carbs')}${macroIn(obj, 'f', 'Fat')}</div><div class="muted small calc-cal">${obj.cal || 0} kcal from macros</div></div>`;
    return `${sheetHead('Program', sh)}<div class="pad">
      ${seg([{ v: 'coached', label: 'Coached' }, { v: 'manual', label: 'Manual' }], st.program, v => { st.program = v; sh.update(); })}
      <p class="muted small">${st.program === 'coached' ? 'Targets update every week based on your real expenditure and goal.' : 'You set the macros. The coach still estimates expenditure so you can compare.'}</p>
      ${st.program === 'coached' ? `
        <label class="field"><span>Diet style</span><select class="select" data-ch="${A(el => { st.diet = el.value; sh.update(); })}">${Object.entries(DIETS).map(([k, d]) => `<option value="${k}" ${k === st.diet ? 'selected' : ''}>${d.label} · ${d.desc}</option>`).join('')}</select></label>
        <label class="field"><span>Protein</span>${seg(Object.entries(PROTEIN_LEVELS).map(([k, l]) => ({ v: k, label: l.label })), st.protein, v => { st.protein = v; sh.update(); })}</label>
        <label class="field"><span>Check-in day</span><select class="select" data-ch="${A(el => { st.checkinDay = Number(el.value); })}">${DOW_LONG.map((d, i) => `<option value="${i}" ${i === st.checkinDay ? 'selected' : ''}>${d}</option>`).join('')}</select></label>`
      : `<label class="row-btn"><span class="grow">Different macros per weekday</span><input type="checkbox" class="toggle" ${m.perDay ? 'checked' : ''} data-ch="${A(el => { m.perDay = el.checked; sh.update(); })}"></label>
        ${m.perDay ? DOW_LONG.map((d, i) => { m.days[i] ||= { ...m.all }; return macroBox(m.days[i], d); }).join('') : macroBox(m.all, 'Every day')}`}
      <button class="btn block mt" data-a="${A(() => {
        const np = { ...S().plan, program: st.program, diet: st.diet, protein: st.protein, checkinDay: st.checkinDay, manual: st.manual };
        setSingle('plan', np);
        if (st.program === 'coached') add('checkins', buildCheckin());
        toast('Program saved'); sh.close(); parent.update();
      })}">Save</button></div>`;
  }, { full: true });
}

function openShift(parent) {
  const sh0 = S().plan.shift || { days: [], kcal: 300 };
  const st = { days: [...(sh0.days || [])], kcal: sh0.kcal || 300 };
  sheet(sh => `${sheetHead('Calorie shifting', sh)}<div class="pad">
    <p class="muted small">Eat more on some days (weekends, long training days) and a bit less on the others. Your weekly total stays the same.</p>
    <div class="chip-row">${DOW.map((d, i) => `<button class="chip ${st.days.includes(i) ? 'on' : ''}" data-a="${A(() => { st.days = st.days.includes(i) ? st.days.filter(x => x !== i) : [...st.days, i]; sh.update(); })}">${d}</button>`).join('')}</div>
    <label class="field"><span>Extra on high days: ${st.kcal} kcal</span><input type="range" min="100" max="800" step="50" value="${st.kcal}" data-ch="${A(el => { st.kcal = Number(el.value); sh.update(); })}"></label>
    ${st.days.length && st.days.length < 7 ? `<p class="small">Other days: −${r0(st.kcal * st.days.length / (7 - st.days.length))} kcal</p>` : ''}
    <button class="btn block mt" data-a="${A(() => { setSingle('plan', { ...S().plan, shift: st.days.length ? st : null }); sh.close(); parent.update(); })}">Save</button>
    <button class="btn ghost block mt" data-a="${A(() => { setSingle('plan', { ...S().plan, shift: null }); sh.close(); parent.update(); })}">Turn off</button></div>`);
}

function openBody(parent) {
  const p = { ...S().profile };
  const u = p.units || 'imperial';
  const st = { sex: p.sex, birthDate: p.birthDate, heightCm: p.heightCm, activity: p.activity, ft: Math.floor(p.heightCm / 2.54 / 12), inch: r0(p.heightCm / 2.54 % 12) };
  sheet(sh => `${sheetHead('Body & activity', sh)}<div class="pad">
    <label class="field"><span>Sex (for metabolism estimates)</span>${seg([{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }], st.sex, v => { st.sex = v; sh.update(); })}</label>
    <label class="field"><span>Birth date</span><input class="input" type="date" value="${st.birthDate || ''}" data-ch="${A(el => { st.birthDate = el.value; })}"></label>
    ${u === 'metric' ? `<label class="field"><span>Height (cm)</span><input class="input" type="number" inputmode="decimal" value="${r0(st.heightCm)}" data-in="${A(el => { st.heightCm = Number(el.value); })}"></label>`
      : `<div class="grid2"><label class="field"><span>Height (ft)</span><input class="input" type="number" inputmode="numeric" value="${st.ft}" data-in="${A(el => { st.ft = Number(el.value); })}"></label><label class="field"><span>(in)</span><input class="input" type="number" inputmode="numeric" value="${st.inch}" data-in="${A(el => { st.inch = Number(el.value); })}"></label></div>`}
    <label class="field"><span>Activity (only used for your starting estimate)</span><select class="select" data-ch="${A(el => { st.activity = el.value; })}">${Object.entries(ACTIVITY).map(([k, a]) => `<option value="${k}" ${k === st.activity ? 'selected' : ''}>${a.label}: ${a.desc}</option>`).join('')}</select></label>
    <button class="btn block mt" data-a="${A(() => {
      const heightCm = u === 'metric' ? st.heightCm : (st.ft * 12 + st.inch) * 2.54;
      setSingle('profile', { ...S().profile, sex: st.sex, birthDate: st.birthDate, heightCm, activity: st.activity }); sh.close(); parent.update();
    })}">Save</button></div>`);
}

function openMeals(parent) {
  const st = { list: [...(S().meals?.list || [])] };
  sheet(sh => `${sheetHead('Meals', sh)}<div class="pad">
    ${st.list.map((m, i) => `<div class="row gap mb"><input class="input grow" value="${esc(m)}" data-in="${A(el => { st.list[i] = el.value; })}"><button class="icon-btn" data-a="${A(() => { st.list.splice(i, 1); sh.update(); })}">${icon('trash', 18)}</button></div>`).join('')}
    <button class="btn ghost block" data-a="${A(() => { st.list.push(`Meal ${st.list.length + 1}`); sh.update(); })}">${icon('plus', 16)} Add meal</button>
    <button class="btn block mt" data-a="${A(() => { const l = st.list.map(x => x.trim()).filter(Boolean); if (!l.length) return toast('Keep at least one meal'); setSingle('meals', { list: l }); sh.close(); parent.update(); })}">Save</button></div>`);
}

async function exportExcel() {
  try {
    const { buildWorkbook } = await import('../export.js');
    const { blob, sheets } = buildWorkbook();
    download(`profactor-export-${today()}.xlsx`, blob);
    toast(`Exported ${sheets.length} sheets`);
  } catch (e) { toast('Export failed: ' + e.message); }
}
// One-tap backup: on iPhone this opens the share sheet (Save to Files / iCloud Drive / AirDrop).
function backupCardHTML(sh) {
  const at = +localStorage.getItem('pf:lastBackup') || 0;
  const days = at ? Math.floor((Date.now() - at) / 864e5) : null;
  const when = at ? (days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`) : 'never';
  return `<div class="card backup-card"><div class="row gap">${icon('upload', 20)}<div class="grow"><b>Backup</b><div class="small ${days == null || days > 14 ? 'warn-text' : 'muted'}">Last backup: ${when}</div></div>
    <button class="btn sm" data-a="${A(async () => { await backupNow(); sh.update(); })}">Back up now</button></div>
    <p class="muted tiny" style="margin:8px 0 0">Saves everything (food, weights, workouts, routines, settings) as one file. Restore it with Import backup below.</p></div>`;
}
export async function backupNow() {
  const name = `profactor-backup-${today()}.json`;
  const file = new File([exportJSON()], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'ProFactor backup' });
    else download(name, file);
  } catch (e) { if (e.name === 'AbortError') return; download(name, file); }
  localStorage.setItem('pf:lastBackup', String(Date.now()));
  toast('Backup saved');
}
function download(name, text, type) {
  const blob = text instanceof Blob ? text : new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportCSV() {
  const rows = [['date', 'meal', 'food', 'brand', 'amount', 'unit', 'grams', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sodium_mg']];
  for (const e of list('entries').sort((a, b) => (a.date < b.date ? -1 : 1))) rows.push([e.date, e.meal, e.name, e.food?.brand || '', e.qty, e.unit, r0(e.grams), r0(e.n?.cal), r1(e.n?.p), r1(e.n?.c), r1(e.n?.f), r1(e.n?.fiber), r0(e.n?.sodium)]);
  download(`profactor-diary-${today()}.csv`, rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
}
async function importBackup(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const st = data.state || data;
    if (!st.entries && !st.profile) throw new Error('Not a ProFactor backup');
    const mode = await confirmBox('Merge this backup with your current data? (Newer records win.)', { ok: 'Merge' });
    if (!mode) return;
    replaceAll(merge(S(), st));
    toast('Backup imported');
  } catch (e) { toast('Import failed: ' + e.message); }
}
export function openInstallHelp() {
  sheet(sh => `${sheetHead('Install on iPhone', sh)}<div class="pad">
    <ol class="steps"><li>Open this site in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (square with arrow).</li><li>Scroll and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. ProFactor now opens full-screen like an app.</li></ol>
    <p class="muted small">Tip: create an account so your data is backed up and syncs between your phone and other devices. Data saved in the home-screen app is separate from Safari's, so sign in there too.</p></div>`);
}

const NOTE_KINDS = [
  ['rest', 'timer', 'Rest timer is over', 'When your phone is locked or you are in another app'],
  ['likes', 'heart', 'Likes', 'Someone liked your workout or day'],
  ['follows', 'users', 'New followers', ''],
  ['prs', 'trophy', 'Friends’ PRs', 'People you follow hit a personal record'],
  ['passed', 'medal', 'Passed on a leaderboard', 'Someone overtook you in a challenge'],
];
function openNotifications(parent) {
  const st = { status: 'checking', busy: false };
  const refresh = () => pushStatus().then(v => { st.status = v; sh.update(); });
  const notify = () => ({ rest: true, likes: true, follows: true, prs: true, passed: true, weigh: '', log: '', workout: '', workoutDays: [], ...(S().settings.notify || {}) });
  const save = patch => { setSingle('settings', { ...S().settings, notify: { ...notify(), ...patch }, tz: new Date().getTimezoneOffset() }); sh.update(); parent.update(); };
  const MSG = {
    checking: '',
    signin: 'Sign in (Settings › Account) first. Notifications are sent by the server, so it needs to know which phone is yours.',
    install: 'On iPhone, notifications only work in the home-screen app. In Safari tap Share › Add to Home Screen, open ProFactor from there, then come back here.',
    unsupported: 'This browser can’t receive push notifications. On iPhone use the home-screen app (iOS 16.4 or newer).',
    denied: 'Notifications are blocked for ProFactor. Turn them on in iPhone Settings › Notifications › ProFactor, then reopen the app.',
    off: 'Not turned on for this phone yet.',
    ok: 'On for this phone.',
  };
  const sh = sheet(s => {
    const n = notify();
    const timeRow = (k, ic, label, hint) => `<div class="row-btn">${icon(ic, 18)}<span class="grow">${label}<div class="muted tiny">${hint}</div></span>
      <input type="time" class="input sm" style="width:auto;min-height:0;padding:6px 8px" value="${n[k] || ''}" data-ch="${A(el => save({ [k]: el.value }))}">
      ${n[k] ? `<button class="icon-btn" aria-label="Turn off" data-a="${A(() => save({ [k]: '' }))}">${icon('x', 16)}</button>` : ''}</div>`;
    return `${sheetHead('Notifications', s)}<div class="pad">
      <div class="card pad"><div class="row" style="gap:10px;align-items:center">${icon('bell', 22)}<div class="grow"><b>${st.status === 'ok' ? 'Notifications are on' : 'Push notifications'}</b><div class="muted small">${MSG[st.status] || ''}</div></div></div>
        ${st.status === 'off' ? `<button class="btn block mt" ${st.busy ? 'disabled' : ''} data-a="${A(async () => { st.busy = true; s.update(); try { await enablePush(); if (!S().settings.notify) save({}); toast('Notifications on'); } catch (e) { toast(e.message); } st.busy = false; refresh(); })}">${st.busy ? 'Turning on…' : 'Turn on notifications'}</button>` : ''}
        ${st.status === 'ok' ? `<div class="row mt" style="gap:8px"><button class="btn ghost grow" data-a="${A(async () => { try { await testPush(); toast('Sent. It should pop up in a few seconds.'); } catch (e) { toast(e.message); } })}">Send a test</button>
          <button class="btn ghost grow" data-a="${A(async () => { await disablePush(); toast('Turned off for this phone'); refresh(); })}">Turn off</button></div>` : ''}
      </div>
      <div class="section-label">Alerts</div>
      ${NOTE_KINDS.map(([k, ic, label, hint]) => `<div class="row-btn">${icon(ic, 18)}<span class="grow">${label}${hint ? `<div class="muted tiny">${hint}</div>` : ''}</span><input type="checkbox" class="toggle" ${n[k] !== false ? 'checked' : ''} data-ch="${A(el => save({ [k]: el.checked }))}"></div>`).join('')}
      <div class="section-label">Reminders</div>
      <p class="muted tiny" style="margin:0 0 6px">Only sent if you haven’t done it yet that day.</p>
      ${timeRow('weigh', 'scale', 'Weigh-in', 'If no weight is logged')}
      ${timeRow('log', 'book', 'Log your food', 'If nothing is logged today')}
      ${timeRow('workout', 'dumbbell', 'Workout', 'If you haven’t trained today')}
      ${n.workout ? `<div class="chip-row" style="margin:6px 0 0 30px">${DOW.map((d, i) => `<button class="chip ${n.workoutDays.includes(i) ? 'on' : ''}" data-a="${A(() => save({ workoutDays: n.workoutDays.includes(i) ? n.workoutDays.filter(x => x !== i) : [...n.workoutDays, i] }))}">${d}</button>`).join('')}</div>
        <p class="muted tiny" style="margin:4px 0 0 30px">${n.workoutDays.length ? 'Only on the days picked.' : 'Every day. Pick days to limit it.'}</p>` : ''}
      <p class="muted tiny mt">Notifications come through the server, so this phone needs the app open from its home-screen icon on the same address. If the address of the app changes, turn them on again here.</p>
    </div>`;
  }, { full: true });
  refresh();
  syncTz();
}

/** Feed on/off. Syncs straight away so friends stop (or start) seeing posts now. */
export async function setFeedOn(on, sh) {
  setSingle('settings', { ...S().settings, shareWorkouts: on });
  sh?.update?.();
  toast(on ? 'Your feed is on' : 'Feed off. Nothing you do is posted.');
  if (getAuth()) await sync();
}

async function disconnectGoogle(sh) {
  if (!(await confirmBox('Disconnect Google? You’ll sign in with your username and password instead.', { ok: 'Disconnect' }))) return;
  try { await apiFetch('/api/auth/google/unlink', { method: 'POST' }); acct.me.google = false; sh.update(); toast('Google disconnected'); }
  catch (e) { toast(e.message); }
}
async function changePassword(sh) {
  const pw = await promptBox('New password', { type: 'password', placeholder: 'At least 6 characters', ok: 'Change' });
  if (pw == null) return;
  if (pw.length < 6) { toast('Password must be at least 6 characters'); return; }
  try { await apiFetch('/api/me', { method: 'PATCH', body: { newPassword: pw } }); if (acct.me) acct.me.hasPassword = true; sh?.update(); toast('Password saved. Other devices were signed out.'); }
  catch (e) { toast(e.message); }
}
async function newRecovery(sh) {
  if (acct.me?.hasRecovery && !(await confirmBox('Make a new recovery code? Your old code will stop working.', { ok: 'New code' }))) return;
  try { const r = await apiFetch('/api/recovery', { method: 'POST' }); if (acct.me) acct.me.hasRecovery = true; sh?.update(); showRecovery(r.recovery, { fresh: true }); }
  catch (e) { toast(e.message); }
}
async function friendReset() {
  const name = await promptBox('Friend’s username', { placeholder: 'e.g. sam', ok: 'Make reset code' });
  if (!name?.trim()) return;
  try {
    const r = await apiFetch('/api/admin/reset', { method: 'POST', body: { username: name } });
    showRecovery(r.code, { title: `Reset code for @${r.username}`, note: `Send this to ${esc(r.display)}. On the sign-in screen they tap <b>Forgot password?</b>, enter their username, this code and a new password. It works once, for 24 hours.` });
  } catch (e) { toast(e.message); }
}
