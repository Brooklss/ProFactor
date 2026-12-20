// Smart shortcuts: the one next thing to do today, one-tap repeats of past meals,
// and quick starts based on your habits at this time of day.
import { S, list, add, batch, getAuth } from '../store.js';
import { A, icon, toast } from '../ui.js';
import { esc, num, r0, today, addDays, prettyDate, parseD, DOW_LONG } from '../util.js';
import { dayEntries, checkinDue, weightMap, isLogged } from '../calc.js';
import { index } from '../lift.js';
import { openAdd, guessMeal } from './add.js';
import { activeRun, activeMachine, cardioStartHTML } from './cardio.js';
import { openWeight, openCheckin, addWater } from './logs.js';
import { startWorkout, openLive } from './lift.js';
import { startProgramWorkout } from './tools.js';
import { programWorkout } from '../gym.js';
import { routinesOn, hasRoutinePlan } from './week.js';
import { nextSession, WORKOUTS, PROGRAMS, workoutMinutes } from '../vo2.js';
import { startTimer } from './train.js';

const kcalOf = items => r0(items.reduce((a, e) => a + (e.n?.cal || 0), 0));
const mealNames = () => S().meals?.list || ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

/** Copy a list of diary entries into a date/meal. Returns how many were added. */
export function copyEntries(items, date, meal) {
  batch(() => items.forEach((e, i) => { const { id, u, t, order, ...rest } = e; const o = Date.now() + i; add('entries', { ...rest, date, meal: meal || e.meal, t: o, order: o }); }));
  return items.length;
}

/** Meals you logged in the last `days` days, newest first: [{ date, meal, items, cal }]. */
export function pastMeals(days = 7, { skip } = {}) {
  const out = [];
  for (let i = 0; i <= days; i++) {
    const d = addDays(today(), -i);
    const by = {};
    for (const e of dayEntries(d)) (by[e.meal] ||= []).push(e);
    for (const m of [...mealNames(), ...Object.keys(by).filter(k => !mealNames().includes(k))]) {
      const items = by[m];
      if (!items?.length || (skip && skip(d, m))) continue;
      out.push({ date: d, meal: m, items, cal: kcalOf(items) });
    }
  }
  return out;
}
const dayLabel = d => d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : prettyDate(d);
const itemsLine = items => items.map(e => e.name || e.food?.name || 'Food').slice(0, 3).join(', ') + (items.length > 3 ? ` +${items.length - 3}` : '');

/** "Past meals" rows for the food search sheet: one tap copies a whole meal into the open date/meal. */
export function pastMealsHTML(st, onCopied) {
  const meals = pastMeals(7, { skip: (d, m) => d === st.date && m === st.meal }).slice(0, 6);
  if (!meals.length) return '';
  return `<div class="section-label">Past meals <span class="muted small">tap + to copy the whole meal</span></div>
    ${meals.map(x => `<div class="food-row past-meal"><div class="grow"><div class="fname">${esc(dayLabel(x.date))} · ${esc(x.meal)}</div><div class="fsub">${esc(itemsLine(x.items))}</div></div>
      <div class="fcal">${num(x.cal)}<small>kcal</small></div>
      <button class="quick-add" aria-label="Copy this meal" data-a="${A(() => { const n = copyEntries(x.items, st.date, st.meal); toast(`Copied ${n} item${n === 1 ? '' : 's'} to ${st.meal}`); onCopied?.(n); })}">${icon('plus', 18)}</button></div>`).join('')}`;
}

/** Today's routine: the one you planned for this weekday, else the one you've usually done on it. */
function habitRoutine() {
  const routines = list('routines');
  if (!routines.length) return null;
  const dow = new Date().getDay();
  const planned = routinesOn(dow);
  if (planned.length) return planned[0];
  if (hasRoutinePlan()) return null; // you plan your week, and today has no routine: a rest day for lifting
  const count = new Map();
  for (const l of index().lifts.slice(-60)) {
    if (parseD(l.date).getDay() !== dow) continue;
    const r = routines.find(r => r.name.toLowerCase() === (l.title || '').toLowerCase());
    if (r) count.set(r, (count.get(r) || 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
const trainedToday = () => index().lifts.some(l => l.date === today());
/** The cardio / VO2 program session planned for today, if it isn't done yet. */
function cardioToday() { const nx = nextSession(); return nx && nx.date === today() && !nx.done ? nx : null; }
const routineWhy = r => routinesOn(new Date().getDay()).some(x => x.id === r.id) ? `On your plan for ${DOW_LONG[new Date().getDay()]}s` : `You usually train this on ${DOW_LONG[new Date().getDay()]}s`;

/** Small one-tap chips under the log buttons. */
export function shortcutsHTML() {
  const chips = [];
  if (!S().liveLift?.active && !trainedToday()) {
    const p = S().liftProgram;
    if (p) { try { const wk = programWorkout(p); if (!wk.pos.finished) chips.push(`<button class="chip sc" data-a="${A(() => startProgramWorkout())}">${icon('play', 14)} ${esc(wk.day.name)}</button>`); } catch { } }
    const r = habitRoutine();
    if (r) chips.push(`<button class="chip sc" data-a="${A(() => startWorkout({ routine: r }))}">${icon('play', 14)} ${esc(r.name)} <span class="muted">· your ${DOW_LONG[new Date().getDay()]}</span></button>`);
  }
  const c = cardioToday();
  if (c && !S().liveLift?.active) chips.push(`<button class="chip sc" data-a="${A(() => startTimer(c.workoutId, { programKey: c.key }))}">${icon('heart', 14)} ${esc(WORKOUTS[c.workoutId].name)} <span class="muted">· ${workoutMinutes(WORKOUTS[c.workoutId])} min</span></button>`);
  return chips.length ? `<div class="chip-row scroll shortcuts">${chips.join('')}</div>` : '';
}

/** Exactly one "do this next" card, by priority. */
export function nextActionHTML() {
  const d = today(), L = S().liveLift?.active ? S().liveLift : null;
  const card = (ic, title, sub, btn, fn, cls = '') => `<button class="next-card ${cls}" data-a="${A(fn)}"><span class="next-ic">${icon(ic, 22)}</span><span class="grow"><b>${title}</b><span class="small muted">${sub}</span></span><span class="pill solid">${btn}</span></button>`;
  if (L) return card('dumbbell', esc(L.title), 'Workout in progress · <span class="live-elapsed"></span>', 'Resume', openLive, 'live');
  if (activeRun() || activeMachine()) return cardioStartHTML();
  if (checkinDue()) return card('target', 'Weekly check-in is ready', 'See your expenditure and new targets', 'Open', openCheckin);
  const h = new Date().getHours();
  if (weightMap()[d] == null && h < 12) return card('scale', 'Log today’s weight', 'Morning weigh-ins keep your expenditure accurate', 'Log', () => openWeight());
  if (!trainedToday()) {
    const p = S().liftProgram;
    if (p) { try { const wk = programWorkout(p); if (!wk.pos.finished) return card('dumbbell', `Next workout: ${esc(wk.day.name)}`, `${esc(wk.pos.def.name)} · week ${wk.pos.week}`, 'Start', () => startProgramWorkout()); } catch { } }
    const r = habitRoutine();
    if (r) return card('dumbbell', `${esc(r.name)} day`, routineWhy(r), 'Start', () => startWorkout({ routine: r }));
  }
  const c = cardioToday();
  if (c) { const w = WORKOUTS[c.workoutId]; return card('heart', `Cardio: ${esc(w.name)}`, `${workoutMinutes(w)} min · week ${c.week} of ${esc(PROGRAMS[S().program.id].name)}`, 'Start', () => startTimer(c.workoutId, { programKey: c.key })); }
  // food logging lives in the log buttons below, so no separate card for it here
  if (weightMap()[d] == null) return card('scale', 'Log today’s weight', 'Daily weigh-ins sharpen your expenditure estimate', 'Log', () => openWeight());
  return `<div class="next-card done"><span class="next-ic">${icon('check', 22)}</span><span class="grow"><b>You’re on track today</b><span class="small muted">${isLogged(d) ? 'Food logged' : 'Keep logging'}${trainedToday() ? ' · workout done' : hasRoutinePlan() && !routinesOn(new Date().getDay()).length && !cardioToday() ? ' · rest day' : ''}</span></span></div>`;
}
