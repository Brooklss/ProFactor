// Your week: which routine you do on which weekday, and which days your cardio / VO2 program runs.
// Routines carry `days` (weekday numbers, 0 = Sunday); the cardio program carries `days` the same way.
import { S, list, put, setSingle } from '../store.js';
import { A, sheet, sheetHead, toast, icon } from '../ui.js';
import { esc, today, addDays, parseD, DOW, DOW_LONG, shortDate } from '../util.js';
import { PROGRAMS, WORKOUTS, programSchedule, workoutMinutes, hardMinutes } from '../vo2.js';

const routines = () => list('routines').sort((a, b) => (a.order ?? a.u) - (b.order ?? b.u));
/** Weekdays in display order (Monday first unless the week starts on Sunday in Settings). */
export const dayOrder = () => { const s = S().settings?.weekStart ?? 1; return [0, 1, 2, 3, 4, 5, 6].map(i => (i + s) % 7); };
export const routinesOn = dow => routines().filter(r => r.days?.includes(dow));
/** True once you've put any routine on a day: then unplanned days count as rest days for lifting. */
export const hasRoutinePlan = () => routines().some(r => r.days?.length);
const isHard = w => hardMinutes(w) >= 4;

/** Row of weekday chips. sel: array of weekdays. sub(dow): small label under each (e.g. the routine that day). */
export function dayChipsHTML(sel, onToggle, sub = () => '') {
  return `<div class="day-chips">${dayOrder().map(d => `<button class="day-chip${sel.includes(d) ? ' on' : ''}" data-a="${A(() => onToggle(d))}"><b>${DOW[d]}</b>${sub(d) ? `<span>${esc(sub(d))}</span>` : ''}</button>`).join('')}</div>`;
}
const liftLabel = d => routinesOn(d).map(r => r.name).join(' + ');

/** The week card for Train: this week's dates with routines and program sessions; tap a day to plan it. */
export function weekPlanHTML() {
  const rs = routines(), prog = S().program;
  if (!rs.length && !prog) return '';
  // the next 7 days from today, so what's coming up is always visible
  const sch = prog ? programSchedule(prog) : [];
  const rows = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const date = addDays(today(), i), dow = parseD(date).getDay(), lifts = routinesOn(dow), cardio = sch.filter(s => s.date === date);
    const items = [...lifts.map(r => `<span class="wp-item">${icon('dumbbell', 12)}${esc(r.name)}</span>`), ...cardio.map(s => `<span class="wp-item c${s.done ? ' done' : ''}">${icon('heart', 12)}${esc(WORKOUTS[s.workoutId].name)}</span>`)];
    return `<button class="wp-row${date === today() ? ' today' : ''}" data-a="${A(() => openDayPlan(dow))}"><span class="wp-day">${i === 0 ? 'Today' : DOW[dow]}<small>${shortDate(date).replace(/^\w+ /, '')}</small></span>
      <span class="wp-items">${items.join('') || '<span class="muted small">Rest</span>'}</span>${icon('chevR', 14)}</button>`;
  }).join('');
  return `<div class="card plan-card"><div class="card-head"><h3>Next 7 days</h3>${prog ? `<button class="link" data-a="${A(() => openCardioDays(prog.id))}">Cardio days</button>` : ''}</div>
    ${rows}<p class="muted small mt">${hasRoutinePlan() ? 'Today shows what’s planned for the day.' : 'Tap a day to set which routine you do then, so Today suggests the right one.'}</p></div>`;
}

/** Pick which routines happen on one weekday. */
export function openDayPlan(dow) {
  return sheet(sh => {
    const rs = routines(), prog = S().program;
    return `${sheetHead(DOW_LONG[dow], sh)}<div class="pad">
      <p class="muted">Which routine do you usually do on ${DOW_LONG[dow]}s?</p>
      ${rs.map(r => { const on = r.days?.includes(dow); return `<button class="list-row" style="width:100%" data-a="${A(() => { const days = new Set(r.days || []); on ? days.delete(dow) : days.add(dow); put('routines', r.id, { ...r, days: [...days].sort() }); sh.update(); })}">
        <span class="check-box${on ? ' on' : ''}">${on ? icon('check', 14) : ''}</span><span class="grow" style="text-align:left">${esc(r.name)}${r.days?.length ? `<br><span class="muted small">${dayOrder().filter(d => r.days.includes(d)).map(d => DOW[d]).join(' · ')}</span>` : ''}</span></button>`; }).join('') || '<p class="muted small">No routines yet. Add one in Train › Lifting.</p>'}
      ${prog ? `<button class="btn ghost block mt" data-a="${A(() => { sh.close(); openCardioDays(prog.id); })}">${icon('heart', 15)} Change cardio days</button>` : ''}
      <button class="btn block mt" data-a="${A(() => sh.close())}">Done</button></div>`;
  });
}

/** Choose the weekdays a cardio / VO2 program runs on. starting: show a Start button (new program). */
export function openCardioDays(id, { starting = false, onStart } = {}) {
  const def = PROGRAMS[id], cur = S().program?.id === id ? S().program : null;
  const t = parseD(today()).getDay();
  const st = { days: cur?.days?.slice() || def.days.map(o => (t + o) % 7) };
  return sheet(sh => {
    const n = st.days.length, per = def.perWeek;
    const week1 = def.plan[0].map(s => WORKOUTS[s.w]);
    // the plan's sessions fill your days in order from the start date (today for a new program)
    const from = parseD(cur?.start || today()).getDay();
    const rot = [...st.days].sort((a, b) => (a - from + 7) % 7 - (b - from + 7) % 7);
    const preview = n === per ? week1.map((w, i) => `<div class="tw-row"><span class="tw-day">${DOW[rot[i]]}</span><div class="tw-main">
        <div class="tw-name">${esc(w.name)}</div>
        <div class="tw-meta"><span class="pill ${isHard(w) ? 'down' : ''}">${isHard(w) ? 'Hard' : 'Easy'}</span><span>${workoutMinutes(w)} min</span>${liftLabel(rot[i]) ? `<span>${icon('dumbbell', 12)} ${esc(liftLabel(rot[i]))}</span>` : '<span>No lifting</span>'}</div></div></div>`).join('') : '';
    const hardDays = n === per ? week1.map((w, i) => isHard(w) ? rot[i] : null).filter(x => x != null) : [];
    const legClash = hardDays.filter(d => /leg|lower/i.test(liftLabel((d + 1) % 7)) || /leg|lower/i.test(liftLabel(d)));
    return `${sheetHead(starting ? `Start ${def.name}` : 'Cardio days', sh)}<div class="pad">
      <p class="muted">Pick ${per} days a week. Put them after an upper-body day, on a rest day, or wherever fits your life.</p>
      ${dayChipsHTML(st.days, d => { const i = st.days.indexOf(d); i >= 0 ? st.days.splice(i, 1) : st.days.push(d); sh.update(); }, liftLabel)}
      <p class="small ${n === per ? 'muted' : 'warn-text'}">${n === per ? `${per} days picked.` : n < per ? `Pick ${per - n} more (or keep ${n}: the plan just takes longer).` : `${n - per} more than the plan needs: it will finish sooner, with less rest between sessions.`}</p>
      ${preview ? `<h4 class="mt">A typical week</h4>${preview}` : ''}
      ${legClash.length ? `<p class="small warn-text mt">Hard intervals next to a leg day (${legClash.map(d => DOW[d]).join(', ')}) can leave your legs tired for both. Fine if you like it, but an upper-body or rest day usually works better.</p>` : ''}
      <button class="btn block mt" ${n ? '' : 'disabled'} data-a="${A(() => {
        if (!st.days.length) return;
        const days = [...st.days].sort();
        if (starting) { setSingle('program', { id, start: today(), days }); toast(`${def.name} started`); onStart?.(); }
        else { setSingle('program', { ...S().program, days }); toast('Cardio days updated'); }
        sh.close();
      })}">${starting ? 'Start program' : 'Save days'}</button></div>`;
  });
}
