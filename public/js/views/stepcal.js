// Calories from activity: the quiet line on Today and Diary, and the sheet that shows how the day's number is made.
// The maths is in calc.js (stepCals, cardioCals, activityCals).
import { S, setSingle } from '../store.js';
import { A, sheet, sheetHead, icon, toast } from '../ui.js';
import { esc, num, r0, today, addDays, dayDiff, prettyDate } from '../util.js';
import { stepCals, activityCals, targetsOn, baseTargetsOn, recommendTargets, latestCheckin, lastHealthSteps } from '../calc.js';
import { goalLabel } from '../goals.js';
import { openHealth } from './health.js';
import { onAndroid } from './android.js';
import { stepSource } from '../steps.js';

const sgn = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}`;
const manual = () => S().plan?.program === 'manual';
const stepsOn = () => S().settings.stepCals !== false;
const cardioOn = () => S().settings.cardioCals !== false;
/** Days since steps last arrived from the phone (null if they never have). */
const quiet = () => { const l = lastHealthSteps(); return l ? dayDiff(l, today()) : null; };

/** Steps come from an Android phone. On a computer, the last ones tell. */
const android = () => onAndroid() || !!S().steps[lastHealthSteps()]?.source;
/** Short state of the steps part, for the screen where steps are connected. */
export function stepCalsLabel() {
  if (manual()) return 'Coached only';
  if (!stepsOn()) return 'Off';
  const q = quiet();
  if (q == null) return android() ? 'Not connected' : 'Needs Apple Health';
  const k = stepCals();
  return k?.learning ? `Learning ${k.have}/${k.need} days` : q > 2 ? 'No new steps' : 'On';
}
/** Short state for the Settings row. */
export function activityLabel() {
  if (manual()) return 'Coached only';
  const steps = stepsOn() && quiet() != null;
  return steps && cardioOn() ? 'Steps, cardio' : steps ? 'Steps' : cardioOn() ? 'Cardio' : 'Off';
}
/** Save a session and say what it does to today's calories. Returns the text instead of showing it when `quietly`. */
export function noteCalories(save, quietly = false) {
  const was = targetsOn().cal; save();
  const now = targetsOn().cal, text = now !== was ? `Today’s calories: ${num(now)} (${sgn(now - was)})` : '';
  if (text && !quietly) toast(text);
  return text;
}

function stepText(k, date) {
  const now = date === today(), day = now ? 'today' : 'that day', count = k.steps != null ? `${num(k.steps)} steps` : '';
  return k.learning ? `Learning your usual steps: day ${k.have} of ${k.need}`
    : k.kcal ? `<b>${sgn(k.kcal)} kcal</b> ${k.today && !k.carry ? `for ${count} ${day}` : k.carry && !k.today ? `for ${num(k.before)} steps ${now ? 'yesterday' : 'the day before'}` : `for steps ${now ? 'today and yesterday' : 'that day and the day before'}`}`
      : k.carry || k.today ? `Your steps even out ${day}`
        : count ? `${count} so far. Calories go up after ${num(k.usual + k.foot)}` : `Calories go up after ${num(k.usual)} steps`;
}
/** One quiet line under the calories. Empty when neither steps nor cardio play a part. */
export function stepLineHTML(date = today()) {
  const { kcal, steps, cardio } = activityCals(date), now = date === today();
  const k = steps && (now ? quiet() <= 2 : steps.kcal) ? steps : null, c = cardio && (cardio.added || cardio.usual) ? cardio : null;
  if (!k && !c) return '';
  const st = !!k?.kcal, day = now ? 'today' : 'that day';
  const text = !c ? stepText(k, date)
    : !kcal ? `Your activity evens out ${day}`
      : `<b>${sgn(kcal)} kcal</b> ${c.added ? (kcal < 0 && !st ? 'for a lighter session than usual' : `for your cardio${st ? ' and steps' : ''}`) : st ? `for your steps, no cardio ${now ? 'yet' : day}` : `with no cardio ${now ? 'yet today' : day}`}`;
  return `<button class="goal-line" data-a="${A((el, e) => { e?.stopPropagation?.(); openStepCals(null, date); })}">${icon(c && !st ? 'heart' : 'walk', 14)}<span>${text}</span>${icon('chevR', 13)}</button>`;
}

export function openStepCals(parent, date = today()) {
  return sheet(sh => {
    const { steps: k, cardio: c, held } = activityCals(date), q = quiet(), base = baseTargetsOn(date).cal, ck = latestCheckin(date);
    const burn = ck?.tdee || recommendTargets(date).tdee, planned = ck?.targets?.cal || recommendTargets(date).cal, shift = base - planned;
    const row = (l, v, sub = '') => `<div class="row between recov-row" style="gap:14px"><span>${l}${sub ? `<br><span class="muted tiny">${sub}</span>` : ''}</span><b style="white-space:nowrap">${v}</b></div>`;
    const now = date === today(), prev = addDays(date, -1), day = now ? 'today' : 'that day', ready = k && !k.learning;
    // steps outside cardio, against what's usual
    const walked = (n, foot) => `${num(n)} steps${foot >= 50 ? `, about ${num(Math.round(foot / 100) * 100)} of them in your cardio` : ''}`;
    const vs = n => { const d = Math.round((n - k.usual) / 100) * 100; return d ? `${num(Math.abs(d))} ${d > 0 ? 'above' : 'below'} your usual` : 'about your usual'; };
    const inBurn = [ready ? `about ${num(k.usual)} steps` : '', c?.usual ? `${num(c.usual)} kcal of cardio` : ''].filter(Boolean).join(' and ');
    const math = `<div class="card">
      ${row('You burn', `${num(burn)} kcal`, `learned from your food and weight${inBurn ? `. Includes ${inBurn} a day` : ''}`)}
      ${row('Goal', `${planned - burn ? sgn(planned - burn) : '0'} kcal`, goalLabel(S().plan))}
      ${shift ? row('Calorie shifting', `${sgn(shift)} kcal`) : ''}
      ${c?.usual ? row('Usual cardio', `${sgn(-c.usual)} kcal`, 'your daily average, taken out so each session counts in full on its day') : ''}
      ${c ? (c.sessions.length ? c.sessions.map(({ w, net }) => row(esc(w.name || 'Cardio'), `${sgn(Math.round(net / 10) * 10) || '0'} kcal`, `${num(r0(w.minutes || 0))} min${w.date < date ? `, ${now ? 'yesterday' : prettyDate(w.date)}` : ''}${w.kcal && w.kcal - net >= 5 ? ` · ${num(w.kcal)} kcal, less what you’d burn resting` : ''}`)).join('') : row(`Cardio ${day}`, '0 kcal', now ? 'nothing logged yet' : 'nothing logged')) : ''}
      ${ready ? `${row(`Steps ${day}`, `${sgn(k.today) || '0'} kcal`, k.steps == null ? `nothing from ${android() ? 'your phone' : 'Apple Health'} yet` : k.today ? walked(k.steps, k.foot) : `${walked(k.steps, k.foot)}${now ? ' so far' : ''}. Calories go up after ${num(k.usual + Math.round(k.foot / 100) * 100)}`)}
        ${k.carry ? row(`Steps ${now ? 'yesterday' : prettyDate(prev)}`, `${sgn(k.carry)} kcal`, `${walked(k.before, k.beforeFoot)}, ${vs(k.before - k.beforeFoot)}`) : ''}` : ''}
      ${held ? row('Minimum', `${num(targetsOn(date).cal)} kcal`, 'a quiet day never takes you below this') : ''}
      ${row(now ? 'Eat today' : prettyDate(date), `${num(targetsOn(date).cal)} kcal`)}</div>`;
    const note = (t, btn = '') => `<div class="card"><p class="small" style="margin:0">${t}</p>${btn}</div>`;
    const connect = label => `<button class="btn ghost block mt" data-a="${A(() => openHealth())}">${icon('heart', 16)} ${label}</button>`;
    const toggle = (ic, name, sub, key, on) => `<label class="row-btn">${icon(ic, 18)}<span class="grow">${name}<div class="muted tiny">${sub}</div></span><input type="checkbox" class="toggle" aria-label="${name}" ${on ? 'checked' : ''} data-ch="${A(el => { setSingle('settings', { ...S().settings, [key]: el.checked }); sh.update(); parent?.update?.(); })}"></label>`;
    return `${sheetHead('Calories from activity', sh)}<div class="pad">
      ${manual() ? note('You’re on manual targets, so your calories stay exactly as you set them. Switch to Coached in Settings › Program to have them follow your steps and cardio.')
        : `${toggle('heart', 'Follow my cardio', 'Each session you log or sync adds its calories to that day', 'cardioCals', cardioOn())}
        ${toggle('walk', 'Follow my steps', 'Walk more than usual and you can eat more', 'stepCals', stepsOn())}
        ${!stepsOn() ? '' : q == null ? note(`No steps from ${android() ? 'your phone' : 'Apple Health'} yet. Connect it and steps start to count by themselves.`, connect(android() ? 'Connect your phone' : 'Connect Apple Health'))
          : `${q > 2 ? note(`The last steps came in ${q} days ago, so they don’t change today’s calories. ${android() ? 'Open ProFactor on your Android phone, and check that it may still read them.' : 'Check that your Shortcut still runs.'}`, connect(android() ? 'Steps from your phone' : 'Open Apple Health')) : ''}
          ${k?.learning ? note(`Learning your usual steps: day ${k.have} of ${k.need}. After that your calories start to follow them.`) : ''}`}
        ${cardioOn() && !c ? note('Your next cardio session starts this. Its calories go onto the day you do it.') : ''}
        ${math}`}
      ${c ? `<p class="muted small">A run’s steps count as cardio, not as steps, so nothing is counted twice. The same session from your watch and ProFactor counts once. Lifting doesn’t change the day: it’s already in what you burn.</p>` : ''}
      ${ready ? `<p class="muted small">For your size, 1,000 steps are about ${num(k.per1000)} kcal. Your usual steps are already in what you burn, so only the difference counts. A slow day comes off the next day, never the same day.</p>
        <p class="muted small">${android() ? 'New steps come in each time you open ProFactor on your phone.' : 'Steps and watch workouts reach ProFactor when your Shortcut runs. If it only runs in the morning, today’s count tomorrow. To see calories go up during the day, add the same automation at noon, 5 PM and 9 PM.'}</p>` : ''}
    </div>`;
  });
}
