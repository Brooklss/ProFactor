// CSV import: Hevy, Strong, Fitbod and generic workout logs; MyFitnessPal / generic nutrition; weight logs.
import { S, put, batch } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg } from '../ui.js';
import { esc, num, dstr, shortDate } from '../util.js';
import { oldPartials } from '../intensity.js';

const LB = 0.45359237;

// ---------- CSV parsing ----------
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.slice(0, text.indexOf('\n') + 1 || text.length);
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(c => c.trim() !== '')) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some(c => c.trim() !== '')) rows.push(row);
  if (!rows.length) return { head: [], rows: [] };
  const head = rows[0].map(h => h.trim());
  return { head, rows: rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]))) };
}

const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** Parse the date formats these apps use; returns ms (local time) or NaN. */
export function parseWhen(s) {
  if (!s) return NaN;
  s = String(s).trim();
  let m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4}),?\s*(?:(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/); // 26 Nov 2024, 18:03
  if (m) return mk(+m[3], MON[m[2].toLowerCase()], +m[1], m[4], m[5], m[6], m[7]);
  m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4}),?\s*(?:(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/); // Nov 26, 2024 6:03 PM
  if (m) return mk(+m[3], MON[m[1].toLowerCase()], +m[2], m[4], m[5], m[6], m[7]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?/); // ISO
  if (m) { if (m[7] && m[4]) return Date.parse(s.replace(' ', 'T').replace(/ ([+-])/, '$1')); return mk(+m[1], +m[2] - 1, +m[3], m[4], m[5], m[6]); }
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/); // 11/26/2024 (US) or 26.11.2024
  if (m) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    const dotted = s.includes('.');
    const [mo, d] = dotted || a > 12 ? [b, a] : [a, b];
    return mk(y, mo - 1, d, m[4], m[5], m[6], m[7]);
  }
  const t = Date.parse(s);
  return t;
}
function mk(y, mo, d, h, mi, se, ap) {
  let hh = +(h || 12);
  if (ap) { const pm = /p/i.test(ap); if (pm && hh < 12) hh += 12; if (!pm && hh === 12) hh = 0; }
  return new Date(y, mo, d, h != null ? hh : 12, +(mi || 0), +(se || 0)).getTime();
}
const fnum = v => { if (v == null || v === '') return null; const n = parseFloat(String(v).replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
const col = (head, ...res) => head.find(h => res.some(re => re.test(h)));
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function durationMin(s) {
  if (!s) return 0;
  if (/^\d+$/.test(s)) return +s > 600 ? Math.round(+s / 60) : +s;
  const h = s.match(/(\d+)\s*h/), m = s.match(/(\d+)\s*m(?!s)/), se = s.match(/(\d+)\s*s/);
  if (h || m) return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (se ? Math.round(+se[1] / 60) : 0);
  const c = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/); if (c) return c[3] ? +c[1] * 60 + +c[2] : +c[1];
  return 0;
}
const setType = v => { v = String(v || '').toLowerCase(); return /warm|^w$/.test(v) ? 'w' : /drop|^d$/.test(v) ? 'd' : /partial/.test(v) ? 'l' : /fail|^f$/.test(v) ? 'f' : 'n'; };

// ---------- detection ----------
export function detect({ head }) {
  const H = head.map(h => h.toLowerCase());
  const has = re => H.some(h => re.test(h));
  if (has(/^exercise_title$/) && has(/^set_index$/)) return { kind: 'lifts', app: 'Hevy', unit: has(/weight_kg/) ? 'kg' : 'lb' };
  if (has(/^exercise name$/) && has(/^set order$/)) return { kind: 'lifts', app: 'Strong', unit: null };
  if (has(/^exercise$/) && has(/^weight\(kg\)$/)) return { kind: 'lifts', app: 'Fitbod', unit: 'kg' };
  if (has(/exercise/) && has(/reps?/)) return { kind: 'lifts', app: 'CSV', unit: has(/kg/) ? 'kg' : has(/lb/) ? 'lb' : null };
  if (has(/^meal$/) && has(/calories/)) return { kind: 'food', app: 'MyFitnessPal' };
  if (has(/date/) && has(/calor|kcal|energy/)) return { kind: 'food', app: 'CSV' };
  if (has(/date/) && has(/weight|body ?mass/)) return { kind: 'weight', app: 'CSV', unit: has(/kg/) ? 'kg' : has(/lb/) ? 'lb' : null };
  return null;
}

// ---------- converters ----------
function liftsFrom(csv, det, unit) {
  const { head, rows } = csv;
  const toKgW = v => (v == null ? null : unit === 'kg' ? v : v * LB);
  const groups = new Map();
  const get = (r, ...res) => { const c = col(head, ...res); return c ? r[c] : ''; };
  for (const r of rows) {
    let title, start, end = null, ex, set;
    if (det.app === 'Hevy') {
      title = r.title; start = parseWhen(r.start_time); end = parseWhen(r.end_time); ex = r.exercise_title;
      const dKm = fnum(r.distance_km), dMi = fnum(r.distance_miles);
      set = { t: setType(r.set_type), w: toKgW(fnum(r.weight_kg ?? r.weight_lbs)), r: fnum(r.reps), sec: fnum(r.duration_seconds), dist: dKm != null ? dKm * 1000 : dMi != null ? dMi * 1609.34 : null, rpe: fnum(r.rpe) };
      set.note = undefined;
      if (r.exercise_notes) set._exNote = r.exercise_notes;
      if (r.description) set._desc = r.description;
    } else if (det.app === 'Strong') {
      title = r['Workout Name']; start = parseWhen(r.Date); ex = r['Exercise Name'];
      const mins = durationMin(r.Duration); if (mins && isFinite(start)) end = start + mins * 60000;
      const wu = (r['Weight Unit'] || '').toLowerCase();
      const w = fnum(r.Weight);
      set = { t: setType(r['Set Order']), w: w == null ? null : wu === 'kg' ? w : wu.startsWith('lb') ? w * LB : toKgW(w), r: fnum(r.Reps), sec: fnum(r.Seconds), dist: fnum(r.Distance) ? fnum(r.Distance) * ((r['Distance Unit'] || '').toLowerCase().startsWith('km') ? 1000 : unit === 'kg' ? 1000 : 1609.34) : null, rpe: fnum(r.RPE) };
      if (r.Notes) set._exNote = r.Notes;
      if (r['Workout Notes']) set._desc = r['Workout Notes'];
    } else if (det.app === 'Fitbod') {
      start = parseWhen(r.Date); ex = r.Exercise;
      const day = isFinite(start) ? dstr(new Date(start)) : '';
      title = 'Fitbod workout'; start = day ? new Date(day + 'T12:00').getTime() : NaN;
      set = { t: /true|1/i.test(r.isWarmup) ? 'w' : 'n', w: fnum(r['Weight(kg)']), r: fnum(r.Reps), sec: fnum(r['Duration(s)']), dist: fnum(r['Distance(m)']) };
    } else {
      const dc = col(head, /date|time/i);
      start = parseWhen(r[dc]); ex = get(r, /exercise|movement|lift/i);
      title = get(r, /workout|routine|session|title/i) || 'Workout';
      const wcol = col(head, /weight|load|kg|lb/i);
      set = { t: setType(get(r, /type|warm/i)), w: toKgW(fnum(r[wcol])), r: fnum(get(r, /^reps?$|repetitions/i)), sec: fnum(get(r, /second|duration/i)), rpe: fnum(get(r, /rpe/i)) };
      const nsets = fnum(get(r, /^sets$/i));
      if (nsets > 1) set._repeat = Math.min(20, nsets);
    }
    if (!ex || !isFinite(start)) continue;
    set = oldPartials(set); // a set of only partials
    const key = `${title}|${start}`;
    let g = groups.get(key);
    if (!g) { g = { title: title || 'Workout', start, end: isFinite(end) ? end : null, ex: [], notes: set._desc }; groups.set(key, g); }
    let e = g.ex[g.ex.length - 1];
    if (!e || e.n !== ex) { e = g.ex.find(x => x.n === ex && x === g.ex[g.ex.length - 1]) || null; if (!e) { e = { n: ex, sets: [] }; g.ex.push(e); } }
    if (set._exNote && !e.note) e.note = set._exNote;
    const rep = set._repeat || 1;
    delete set._exNote; delete set._desc; delete set._repeat; delete set.note;
    const clean = {}; for (const [k, v] of Object.entries(set)) if (v != null && v !== '' && !(typeof v === 'number' && isNaN(v))) clean[k] = v;
    if (!clean.t) clean.t = 'n';
    if (!(clean.w > 0 || clean.r > 0 || clean.sec > 0 || clean.dist > 0)) continue;
    for (let i = 0; i < rep; i++) e.sets.push({ ...clean });
  }
  const src = det.app.toLowerCase();
  return [...groups.values()].filter(g => g.ex.some(e => e.sets.length)).map(g => ({
    id: `imp-${src}-${hash(g.title + '|' + g.start)}`, date: dstr(new Date(g.start)), start: g.start, end: g.end, title: g.title, notes: g.notes || undefined,
    ex: g.ex.filter(e => e.sets.length), source: det.app,
  }));
}

function foodFrom(csv, det) {
  const { head, rows } = csv;
  const dc = col(head, /^date$/i, /date/i);
  const c = { cal: col(head, /^calories/i, /kcal|energy|calor/i), p: col(head, /^protein/i), c: col(head, /^carb/i), f: col(head, /^fat/i, /total fat/i), fiber: col(head, /fiber|fibre/i), sugar: col(head, /sugar/i), sodium: col(head, /sodium/i) };
  const mc = col(head, /^meal$/i);
  const meals = S().meals?.list || ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
  const pickMeal = m => meals.find(x => x.toLowerCase() === String(m || '').toLowerCase()) || (/break/i.test(m) ? meals[0] : /lunch/i.test(m) ? meals[1] : /dinner|supper/i.test(m) ? meals[2] : meals[meals.length - 1]);
  const agg = new Map();
  for (const r of rows) {
    const t = parseWhen(r[dc]); if (!isFinite(t)) continue;
    const date = dstr(new Date(t));
    const meal = mc ? pickMeal(r[mc]) : meals[0];
    const key = `${date}|${meal}`;
    const a = agg.get(key) || { date, meal, raw: mc ? r[mc] : 'Daily total', n: { cal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0, sodium: 0 } };
    for (const k in c) if (c[k]) a.n[k] += fnum(r[c[k]]) || 0;
    agg.set(key, a);
  }
  return [...agg.values()].filter(a => a.n.cal > 0).map((a, i) => ({
    id: `imp-food-${hash(a.date + '|' + a.meal)}`, date: a.date, meal: a.meal, t: i, order: i, quick: true,
    name: `${det.app === 'MyFitnessPal' ? 'MyFitnessPal' : 'Imported'} · ${a.raw}`, qty: 1, unit: 'entry', unitG: 0, grams: 0, n: a.n, source: det.app,
  }));
}

function weightFrom(csv, unit) {
  const { head, rows } = csv;
  const dc = col(head, /^date$/i, /date|time/i), wc = col(head, /^weight/i, /weight|body ?mass/i), bc = col(head, /fat/i);
  const out = new Map();
  for (const r of rows) {
    const t = parseWhen(r[dc]), w = fnum(r[wc]);
    if (!isFinite(t) || !(w > 0)) continue;
    const date = dstr(new Date(t));
    out.set(date, { date, kg: unit === 'kg' ? w : w * LB, bf: bc ? fnum(r[bc]) : null });
  }
  return [...out.values()];
}

// ---------- UI ----------
export function openImport() {
  const st = { csv: null, det: null, name: '', unit: null, err: '' };
  sheet(s => {
    let body = '';
    if (st.det) {
      const units = st.unit || (S().profile?.units === 'metric' ? 'kg' : 'lb');
      let preview = '';
      if (st.det.kind === 'lifts') {
        const ls = liftsFrom(st.csv, st.det, units);
        const sets = ls.reduce((a, l) => a + l.ex.reduce((b, e) => b + e.sets.length, 0), 0);
        const exs = new Set(ls.flatMap(l => l.ex.map(e => e.n))).size;
        st.items = ls;
        preview = `<div class="stat-grid three"><div class="stat"><div class="stat-l">Workouts</div><div class="stat-v">${num(ls.length)}</div></div><div class="stat"><div class="stat-l">Sets</div><div class="stat-v">${num(sets)}</div></div><div class="stat"><div class="stat-l">Exercises</div><div class="stat-v">${exs}</div></div></div>
          ${ls.length ? `<p class="muted small">${shortDate(ls.reduce((a, l) => (l.date < a ? l.date : a), ls[0].date))} – ${shortDate(ls.reduce((a, l) => (l.date > a ? l.date : a), ls[0].date))}. Importing again updates these workouts instead of duplicating them.</p>` : ''}`;
      } else if (st.det.kind === 'food') {
        const es = foodFrom(st.csv, st.det);
        st.items = es;
        const days = new Set(es.map(e => e.date)).size;
        preview = `<div class="stat-grid"><div class="stat"><div class="stat-l">Days</div><div class="stat-v">${days}</div></div><div class="stat"><div class="stat-l">Avg calories</div><div class="stat-v">${days ? num(es.reduce((a, e) => a + e.n.cal, 0) / days) : 0}</div></div></div>
          <p class="muted small">Each meal is added to your diary as a quick entry with its calories and macros. Days already in your diary keep their other entries.</p>`;
      } else {
        const ws = weightFrom(st.csv, units);
        st.items = ws;
        preview = `<div class="stat-grid"><div class="stat"><div class="stat-l">Weigh-ins</div><div class="stat-v">${ws.length}</div></div><div class="stat"><div class="stat-l">Latest</div><div class="stat-v">${ws.length ? num(units === 'kg' ? ws.at(-1).kg : ws.at(-1).kg / LB, 1) : '–'}<small> ${units}</small></div></div></div>`;
      }
      body = `<div class="card"><div class="label">${icon('check', 15)} ${esc(st.name)}</div><h3 style="margin-top:6px">${esc(st.det.app)} ${st.det.kind === 'lifts' ? 'workouts' : st.det.kind === 'food' ? 'nutrition log' : 'weight log'}</h3>
        ${st.det.kind !== 'food' && !st.det.unit ? `<div class="row between mt"><span class="small">Weights in this file are in</span>${seg([{ v: 'lb', label: 'lb' }, { v: 'kg', label: 'kg' }], units, v => { st.unit = v; s.update(); }, 'mini')}</div>` : ''}
        ${preview}</div>
        <button class="btn block" ${st.items?.length ? '' : 'disabled'} data-a="${A(() => doImport(st, s))}">Import ${num(st.items?.length || 0)} ${st.det.kind === 'lifts' ? 'workouts' : st.det.kind === 'food' ? 'diary entries' : 'weigh-ins'}</button>
        <button class="btn ghost block mt" data-a="${A(() => { st.det = null; st.csv = null; s.update(); })}">Choose another file</button>`;
    } else {
      body = `<label class="file-drop">${icon('upload', 28)}<b>Choose a CSV file</b><span class="small">Workouts, food logs or weigh-ins</span>
          <input type="file" accept=".csv,text/csv,text/plain,.txt" data-ch="${A(el => readFile(el.files?.[0], st, s))}"></label>
        ${st.err ? `<p class="danger-text small">${esc(st.err)}</p>` : ''}
        <div class="section-label">Supported</div>
        <div class="card"><div class="list-row"><b class="grow">Hevy</b><span class="muted small">Workout export CSV</span></div>
          <div class="list-row"><b class="grow">Strong</b><span class="muted small">Workout export CSV</span></div>
          <div class="list-row"><b class="grow">Fitbod</b><span class="muted small">Workout export CSV</span></div>
          <div class="list-row"><b class="grow">MyFitnessPal</b><span class="muted small">Meal-level nutrition CSV</span></div>
          <div class="list-row"><b class="grow">Any spreadsheet</b><span class="muted small">date + exercise + weight + reps, date + calories, or date + weight</span></div></div>
        <p class="muted small">Export the CSV from the other app's settings (usually under “Export data”), save it to Files, then pick it here.</p>`;
    }
    return `${sheetHead('Import CSV', s)}<div class="pad">${body}</div>`;
  }, { full: true });
}
function readFile(file, st, s) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const csv = parseCSV(String(fr.result));
      const det = detect(csv);
      if (!det) { st.err = `Couldn't recognise the columns in ${file.name}. Make sure the first row has headers like Date, Exercise, Weight, Reps.`; s.update(); return; }
      Object.assign(st, { csv, det, name: file.name, err: '', unit: det.unit || null });
      s.update();
    } catch (e) { st.err = 'Could not read that file: ' + e.message; s.update(); }
  };
  fr.onerror = () => { st.err = 'Could not read that file.'; s.update(); };
  fr.readAsText(file);
}
function doImport(st, s) {
  const items = st.items || [];
  const kind = st.det.kind;
  batch(() => {
    if (kind === 'lifts') for (const l of items) put('lifts', l.id, l);
    else if (kind === 'food') for (const e of items) put('entries', e.id, e);
    else for (const w of items) { put('weights', w.date, { date: w.date, kg: w.kg }); if (w.bf > 2 && w.bf < 70) put('bodyfat', w.date, { date: w.date, pct: w.bf }); }
  });
  s.close();
  toast(`Imported ${num(items.length)} ${kind === 'lifts' ? 'workouts' : kind === 'food' ? 'entries' : 'weigh-ins'}`);
}
