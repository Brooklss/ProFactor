// Food diary: day navigation, meals, entries, day actions, nutrient report.
import { S, list, get, put, del, add, batch, setSingle } from '../store.js';
import { A, sheet, sheetHead, toast, icon, confirmBox, promptBox, isDesk, dcols } from '../ui.js';
import { esc, num, r0, r1, today, addDays, prettyDate, parseD, DOW, sum, dateRange } from '../util.js';
import { dayEntries, dayTotals, targetsOn, dayStatus, NUTRIENTS, nutrientGoal, isLogged } from '../calc.js';
import { miniBar } from '../charts.js';
import { openAdd, openFoodDetail, macroLine, saveMealFrom, sumN } from './add.js';
import { openNote } from './logs.js';
import { stepLineHTML } from './stepcal.js';

export const diaryUI = { date: today() };

export function renderDiary() {
  const d = diaryUI.date;
  const entries = dayEntries(d);
  const t = dayTotals(d), tg = targetsOn(d);
  const status = dayStatus(d);
  const meals = S().meals?.list || [];
  const extraMeals = [...new Set(entries.map(e => e.meal).filter(m => !meals.includes(m)))];
  const note = get('notes', d);
  // week strip
  const ws = addDays(d, -((parseD(d).getDay() - (S().settings.weekStart ?? 1) + 7) % 7));
  const strip = dateRange(ws, addDays(ws, 6));

  const top = `<header class="top"><button class="icon-btn" data-a="${A(() => setDate(addDays(d, -1)))}">${icon('chevL')}</button>
    <label class="date-title"><h1>${prettyDate(d)}</h1><input type="date" value="${d}" data-ch="${A(el => el.value && setDate(el.value))}"></label>
    <button class="icon-btn" data-a="${A(() => setDate(addDays(d, 1)))}">${icon('chevR')}</button></header>
  <div class="week-strip">${strip.map(x => `<button class="wday ${x === d ? 'on' : ''} ${x === today() ? 'today' : ''}" data-a="${A(() => setDate(x))}">
    <span>${DOW[parseD(x).getDay()][0]}</span><b>${parseD(x).getDate()}</b><i class="${isLogged(x) ? (Math.abs(dayTotals(x).cal - targetsOn(x).cal) <= targetsOn(x).cal * 0.1 ? 'dot-ok' : 'dot') : ''}"></i></button>`).join('')}</div>`;
  const daySum = `<div class="card day-sum" data-a="${A(() => openNutrients(d))}">
    <div class="row between"><div><b class="big">${num(r0(t.cal))}</b> <span class="muted">/ ${num(tg.cal)} kcal</span></div><span class="muted small">${num(r0(tg.cal - t.cal))} left ${icon('chevR', 14)}</span></div>
    ${miniBar(t.cal, tg.cal, 'var(--accent)')}
    <div class="grid3 mt">${[['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']].map(([k, l]) => `<div><div class="small"><b>${r0(t[k])}</b><span class="muted">/${tg[k]}g</span></div>${miniBar(t[k], tg[k], `var(--${k})`)}<div class="muted tiny">${l}</div></div>`).join('')}</div>
  </div>`;
  const stepLine = stepLineHTML(d);
  const mealCards = `${[...meals, ...extraMeals].map(m => mealHTML(d, m, entries.filter(e => e.meal === m))).join('')}`;
  const actions = `<div class="card day-actions">
    <button class="row-btn" data-a="${A(() => openNote(d))}">${icon('edit', 18)}<span class="grow">${note ? esc(note.text.slice(0, 80)) : 'Add a note'}</span></button>
    <button class="row-btn" data-a="${A(() => copyDay(addDays(d, -1), d))}">${icon('copy', 18)}<span class="grow">Copy yesterday's food here</span></button>
    <button class="row-btn" data-a="${A(() => toggleStatus(d, status))}">${icon('check', 18)}<span class="grow">${status === 'incomplete' ? 'Marked incomplete (excluded from coaching)' : status === 'complete' ? 'Marked complete' : 'Day status: automatic'}</span><span class="muted small">Change</span></button>
    ${entries.length ? `<button class="row-btn danger-text" data-a="${A(async () => { if (await confirmBox(`Delete all ${entries.length} entries for ${prettyDate(d)}?`, { ok: 'Delete', danger: true })) { const old = entries; batch(() => old.forEach(e => del('entries', e.id))); toast('Day cleared', () => batch(() => old.forEach(e => put('entries', e.id, e)))); } })}">${icon('trash', 18)}<span class="grow">Clear day</span></button>` : ''}
  </div>`;
  // desktop: meals on the left; totals and the full nutrient report stay in view on the right
  if (isDesk()) return `${top}${dcols([`${mealCards}${actions}`, `${daySum}${stepLine}<div class="card"><div class="card-head"><h3>Nutrients</h3><button class="link" data-a="${A(() => openNutrients(d, 7))}">7-day average</button></div>${nutReportHTML(d)}</div>`], 'side')}`;
  return `${top}

  ${daySum}
  ${stepLine}

  ${mealCards}

  ${actions}`;
}

function setDate(x) { diaryUI.date = x; window.dispatchEvent(new Event('pf:render')); }

function mealHTML(d, m, items) {
  const n = sumN(items);
  return `<div class="card meal">
    <div class="meal-head"><div class="grow"><b>${esc(m)}</b> <span class="muted small">${items.length ? `${num(r0(n.cal))} kcal · ${macroLine(n)}` : ''}</span></div>
      <button class="icon-btn" data-a="${A(() => mealMenu(d, m, items))}">${icon('dots', 20)}</button>
      <button class="icon-btn add-ic" data-a="${A(() => openAdd({ date: d, meal: m }))}">${icon('plus', 20)}</button></div>
    ${items.map(e => `<button class="entry" data-a="${A(() => editEntry(e))}">
      <div class="grow"><div class="ename">${esc(e.name)}</div><div class="esub">${e.quick ? 'Quick add' : `${num(e.qty, 2)} × ${esc(e.unit)}`}${e.food?.brand ? ' · ' + esc(e.food.brand) : ''}</div></div>
      <div class="ecal"><b>${num(r0(e.n?.cal))}</b><div class="tiny">${macroLine(e.n || {})}</div></div></button>`).join('')}
  </div>`;
}

function editEntry(e) {
  if (e.quick || !e.food) return editQuick(e);
  openFoodDetail(e.food, { entry: e });
}
function editQuick(e) {
  const q = { name: e.name, cal: e.n.cal, p: e.n.p, c: e.n.c, f: e.n.f };
  sheet(sh => `${sheetHead('Edit quick add', sh)}<div class="pad">
    ${['name', 'cal', 'p', 'c', 'f'].map(k => `<label class="field"><span>${{ name: 'Name', cal: 'Calories', p: 'Protein g', c: 'Carbs g', f: 'Fat g' }[k]}</span><input class="input" ${k === 'name' ? '' : 'type="number" inputmode="decimal"'} value="${esc(q[k] ?? '')}" data-in="${A(el => { q[k] = el.value; })}"></label>`).join('')}
    <div class="row gap mt"><button class="btn ghost danger-text" data-a="${A(() => { del('entries', e.id); sh.close(); toast('Deleted', () => put('entries', e.id, e)); })}">${icon('trash', 18)}</button>
    <button class="btn grow" data-a="${A(() => { put('entries', e.id, { ...e, name: q.name || 'Quick add', n: { cal: +q.cal || 0, p: +q.p || 0, c: +q.c || 0, f: +q.f || 0 } }); sh.close(); })}">Save</button></div></div>`);
}

function mealMenu(d, m, items) {
  sheet(sh => `${sheetHead(m, sh)}<div class="pad menu">
    <button class="row-btn" data-a="${A(() => { sh.close(); openAdd({ date: d, meal: m }); })}">${icon('plus', 18)} Add food</button>
    ${items.length ? `<button class="row-btn" data-a="${A(() => { sh.close(); saveMealFrom(d, m); })}">${icon('star', 18)} Save as meal</button>
    <button class="row-btn" data-a="${A(() => { copyItems(items, today(), m); sh.close(); })}">${icon('copy', 18)} Copy to today</button>
    <button class="row-btn" data-a="${A(async () => { const to = await promptBox('Copy to date', { type: 'date', value: addDays(d, 1), ok: 'Copy' }); if (to) { copyItems(items, to, m); sh.close(); } })}">${icon('copy', 18)} Copy to another day…</button>
    <button class="row-btn" data-a="${A(async () => { const to = await promptBox('Move to which meal?', { value: m, ok: 'Move' }); if (to && to !== m) { batch(() => items.forEach(e => put('entries', e.id, { ...e, meal: to }))); sh.close(); } })}">${icon('chevR', 18)} Move to meal…</button>
    <button class="row-btn danger-text" data-a="${A(() => { batch(() => items.forEach(e => del('entries', e.id))); sh.close(); toast(`${m} cleared`, () => batch(() => items.forEach(e => put('entries', e.id, e)))); })}">${icon('trash', 18)} Clear meal</button>` : ''}
  </div>`);
}
function copyItems(items, date, meal) {
  batch(() => items.forEach((e, i) => { const { id, u, ...rest } = e; const order = Date.now() + i; add('entries', { ...rest, date, meal: meal || e.meal, t: order, order }); }));
  toast(`Copied ${items.length} item${items.length === 1 ? '' : 's'}`);
}
function copyDay(from, to) {
  const items = dayEntries(from);
  if (!items.length) { toast(`Nothing logged ${prettyDate(from).toLowerCase()}`); return; }
  copyItems(items, to, null);
}
function toggleStatus(d, status) {
  sheet(sh => `${sheetHead('Day status', sh)}<div class="pad menu">
    <p class="muted small">Your coach uses fully-logged days to estimate expenditure. Mark days where you didn't log everything as incomplete so they don't skew the numbers. Mark a fasting day complete to count it as zero.</p>
    ${[['auto', 'Automatic', 'Counts if any food is logged'], ['complete', 'Complete', 'Count this day, even if empty'], ['incomplete', 'Incomplete', 'Exclude this day from coaching']].map(([v, l, s]) => `
      <button class="row-btn ${((status === 'logged' || status === 'empty') && v === 'auto') || status === v ? 'sel' : ''}" data-a="${A(() => { if (v === 'auto') del('dayflags', d); else put('dayflags', d, { date: d, status: v }); sh.close(); })}"><div class="grow"><b>${l}</b><div class="muted small">${s}</div></div></button>`).join('')}</div>`);
}

// Full nutrient report for a day (or average over a range).
export function openNutrients(d, days = 1) {
  sheet(sh => `${sheetHead(days === 1 ? `Nutrients · ${prettyDate(d)}` : `Nutrients · ${days}-day average`, sh)}<div class="pad">
    ${nutReportHTML(d, days)}
    <p class="muted small mt">Micronutrient totals only include foods with that data (USDA foods are the most complete). Goals are general adult reference values.</p></div>`, { full: true });
}
/** Macro and micronutrient bars for a day (or the average over `days` logged days). */
function nutReportHTML(d, days = 1) {
  const dates = dateRange(addDays(d, -(days - 1)), d).filter(x => days === 1 || isLogged(x));
  const n = dates.length || 1;
  const tot = {};
  for (const x of dates) { const t = dayTotals(x); for (const k in t) tot[k] = (tot[k] || 0) + t[k] / n; }
  const tg = targetsOn(d);
  return `<div class="nut-report">
      ${[['cal', 'Calories', 'kcal', tg.cal, 'var(--accent)'], ['p', 'Protein', 'g', tg.p, 'var(--p)'], ['c', 'Carbs', 'g', tg.c, 'var(--c)'], ['f', 'Fat', 'g', tg.f, 'var(--f)']].map(([k, l, u, g, col]) => nutRow(l, tot[k], g, u, col, 'target')).join('')}
      <div class="section-label">Details</div>
      ${Object.entries(NUTRIENTS).map(([k, def]) => { const g = nutrientGoal(k, d); return nutRow(def.label, tot[k], g, def.unit, def.kind === 'max' ? 'var(--warn)' : 'var(--ok)', def.kind); }).join('')}
    </div>`;
}
function nutRow(label, v, goal, unit, color, kind) {
  const pct = goal ? r0((v || 0) / goal * 100) : null;
  return `<div class="nut-row"><div class="row between"><span>${esc(label)}</span><span><b>${num(v, v < 10 ? 1 : 0)}</b>${goal ? ` / ${num(goal)}` : ''} ${unit}${pct != null ? ` <span class="muted tiny">${pct}%</span>` : ''}</span></div>${goal ? miniBar(v || 0, goal, color, kind) : ''}</div>`;
}
