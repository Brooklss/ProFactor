// Calories from steps: the quiet line on Today and Diary, and the sheet that shows how the day's number is made.
// The maths is in calc.js (stepCals).
import { S, setSingle } from '../store.js';
import { A, sheet, sheetHead, icon } from '../ui.js';
import { num, today, addDays, dayDiff, prettyDate } from '../util.js';
import { stepCals, targetsOn, baseTargetsOn, recommendTargets, latestCheckin, lastHealthSteps } from '../calc.js';
import { goalLabel } from '../goals.js';
import { openHealth } from './health.js';

const sgn = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
const manual = () => S().plan?.program === 'manual';
const isOn = () => S().settings.stepCals !== false;
/** Days since steps last arrived from Apple Health (null if they never have). */
const quiet = () => { const l = lastHealthSteps(); return l ? dayDiff(l, today()) : null; };

/** Short state for the Settings row. */
export function stepCalsLabel() {
  if (manual()) return 'Coached only';
  if (!isOn()) return 'Off';
  const q = quiet();
  if (q == null) return 'Needs Apple Health';
  const k = stepCals();
  return k?.learning ? `Learning ${k.have}/${k.need} days` : q > 2 ? 'No new steps' : 'On';
}

/** One quiet line under the calories. Empty unless steps are coming in from Apple Health. */
export function stepLineHTML(date = today()) {
  const k = stepCals(date), now = date === today();
  if (!k || (now ? quiet() > 2 : !k.kcal)) return '';
  const day = now ? 'today' : 'that day', count = k.steps != null ? `${num(k.steps)} steps` : '';
  const text = k.learning ? `Learning your usual steps: day ${k.have} of ${k.need}`
    : k.kcal ? `<b>${sgn(k.kcal)} kcal</b> ${k.today && !k.carry ? `for ${count} ${day}` : k.carry && !k.today ? `for ${num(k.before)} steps ${now ? 'yesterday' : 'the day before'}` : `for steps ${now ? 'today and yesterday' : 'that day and the day before'}`}`
      : k.carry || k.today ? `Your steps even out ${day}`
        : count ? `${count} so far. Calories go up after ${num(k.usual)}` : `Calories go up after ${num(k.usual)} steps`;
  return `<button class="goal-line" data-a="${A((el, e) => { e?.stopPropagation?.(); openStepCals(null, date); })}">${icon('walk', 14)}<span>${text}</span>${icon('chevR', 13)}</button>`;
}

export function openStepCals(parent, date = today()) {
  return sheet(sh => {
    const k = stepCals(date), q = quiet(), base = baseTargetsOn(date).cal, ck = latestCheckin(date);
    const burn = ck?.tdee || recommendTargets(date).tdee, planned = ck?.targets?.cal || recommendTargets(date).cal, shift = base - planned;
    const row = (l, v, sub = '') => `<div class="row between recov-row"><span>${l}${sub ? `<br><span class="muted tiny">${sub}</span>` : ''}</span><b style="white-space:nowrap">${v}</b></div>`;
    const vs = n => `${num(Math.abs(n - k.usual))} ${n >= k.usual ? 'above' : 'below'} your usual`;
    const now = date === today(), prev = addDays(date, -1);
    const math = `<div class="card">
      ${row('You burn', `${num(burn)} kcal`, `learned from your food and weight${k && !k.learning ? `, with about ${num(k.usual)} steps a day in it` : ''}`)}
      ${row('Goal', `${planned - burn ? sgn(planned - burn) : '0'} kcal`, goalLabel(S().plan))}
      ${shift ? row('Calorie shifting', `${sgn(shift)} kcal`) : ''}
      ${k && !k.learning ? `${row(`Steps ${now ? 'today' : 'that day'}`, `${sgn(k.today) || '0'} kcal`, k.steps == null ? 'nothing from Apple Health yet' : k.today ? `${num(k.steps)} steps` : `${num(k.steps)} ${now ? 'so far' : 'steps'}, calories go up after ${num(k.usual)}`)}
        ${k.carry ? row(`Steps ${now ? 'yesterday' : prettyDate(prev)}`, `${sgn(k.carry)} kcal`, `${num(k.before)} steps, ${vs(k.before)}`) : ''}
        ${k.held ? row('Minimum', `${num(targetsOn(date).cal)} kcal`, 'a slow day never takes you below this') : ''}` : ''}
      ${row(now ? 'Eat today' : prettyDate(date), `${num(targetsOn(date).cal)} kcal`)}</div>`;
    const note = (t, btn = '') => `<div class="card"><p class="small" style="margin:0">${t}</p>${btn}</div>`;
    const connect = label => `<button class="btn ghost block mt" data-a="${A(() => openHealth())}">${icon('heart', 16)} ${label}</button>`;
    return `${sheetHead('Calories from steps', sh)}<div class="pad">
      ${manual() ? note('You’re on manual targets, so your calories stay exactly as you set them. Switch to Coached in Settings › Program to have them follow your steps.')
        : `<label class="row-btn">${icon('walk', 18)}<span class="grow">Follow my steps<div class="muted tiny">Walk more than usual and you can eat more. Your goal stays on track</div></span><input type="checkbox" class="toggle" ${isOn() ? 'checked' : ''} data-ch="${A(el => { setSingle('settings', { ...S().settings, stepCals: el.checked }); sh.update(); parent?.update?.(); })}"></label>
        ${!isOn() ? '' : q == null ? note('No steps from Apple Health yet. Connect it and this starts by itself.', connect('Connect Apple Health'))
          : `${q > 2 ? note(`The last steps came in ${q} days ago, so they don’t change today’s calories. Check that your Shortcut still runs.`, connect('Open Apple Health')) : ''}
          ${k?.learning ? note(`Learning your usual steps: day ${k.have} of ${k.need}. After that your calories start to follow them.`) : ''}`}
        ${math}`}
      ${k && !k.learning ? `<p class="muted small">For your size, 1,000 steps are about ${num(k.per1000)} kcal. Your usual steps are already in what you burn, so only the difference counts. A slow day comes off the next day, never the same day.</p>
        <p class="muted small">Steps reach ProFactor when your Shortcut runs. If it only runs in the morning, today’s steps count tomorrow. To see calories go up during the day, add the same automation at noon, 5 PM and 9 PM.</p>` : ''}
    </div>`;
  });
}
