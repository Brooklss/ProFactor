// Apple Health import: an iOS Shortcut posts Health data as JSON, and it is merged into the user's synced
// data (the same record shapes the app writes), so it reaches the phone on its next sync.
//
// The Shortcut's JSON is loose on purpose: every metric can be a single number for one day, a list of
// { date, value, unit } items (one per day or one per sample), or text that Shortcuts made from those.
// Numbers may arrive as text with units ("176.4 lb", "8,421"). Dates are best sent as ISO 8601.
import crypto from 'node:crypto';

const KG_LB = 0.45359237, KM_MI = 1.609344, ML_OZ = 29.5735295625;
const r = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

// metric → where it goes, how several samples on one day combine, and the plausible range (after unit conversion)
export const METRICS = {
  steps: { agg: 'sum', min: 1, max: 150000, label: 'Steps' },
  active: { agg: 'sum', min: 1, max: 10000, unit: 'energy', label: 'Active energy' },
  resting: { agg: 'sum', min: 300, max: 6000, unit: 'energy', label: 'Resting energy' },
  weight: { agg: 'last', min: 25, max: 350, unit: 'weight', label: 'Weight' },
  bodyfat: { agg: 'last', min: 2, max: 70, unit: 'pct', label: 'Body fat' },
  rhr: { agg: 'avg', min: 25, max: 150, label: 'Resting heart rate' },
  hrv: { agg: 'avg', min: 5, max: 300, label: 'HRV' },
  vo2: { agg: 'last', min: 10, max: 95, label: 'VO2 max' },
  sleep: { agg: 'sum', min: 0.25, max: 20, unit: 'hours', label: 'Sleep' },
  water: { agg: 'sum', min: 1, max: 10000, unit: 'water', label: 'Water' },
  dietary: { agg: 'sum', min: 1, max: 15000, unit: 'energy', label: 'Dietary energy' },
};
// accepted spellings of each key (compared lower-case, letters and digits only)
const ALIASES = {
  steps: ['steps', 'stepcount', 'step'],
  active: ['active', 'activeenergy', 'activeenergyburned', 'activecalories', 'activekcal', 'move'],
  resting: ['resting', 'restingenergy', 'basalenergy', 'basalenergyburned', 'restingcalories', 'restingkcal'],
  weight: ['weight', 'bodyweight', 'bodymass', 'mass'],
  bodyfat: ['bodyfat', 'bodyfatpercentage', 'bodyfatpct', 'fat', 'bf'],
  rhr: ['rhr', 'restinghr', 'restingheartrate', 'restingpulse'],
  hrv: ['hrv', 'heartratevariability', 'hrvsdnn'],
  vo2: ['vo2', 'vo2max', 'cardiofitness'],
  sleep: ['sleep', 'sleephours', 'sleepanalysis', 'asleep'],
  water: ['water', 'dietarywater', 'hydration'],
  dietary: ['dietary', 'dietaryenergy', 'dietaryenergyconsumed', 'dietarycalories', 'caloriesconsumed', 'eaten'],
  workouts: ['workouts', 'workout', 'exercise', 'sessions'],
};
const KEYMAP = Object.fromEntries(Object.entries(ALIASES).flatMap(([k, l]) => l.map(a => [a, k])));
const norm = k => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------- loose parsing ----------
/** "8,421" → 8421, "80,5" → 80.5, "176.4 lb" → { n: 176.4, unit: 'lb' } */
export function parseNum(v) {
  if (typeof v === 'number') return isFinite(v) ? { n: v, unit: '' } : null;
  if (typeof v === 'boolean' || v == null) return null;
  const s = String(v).replace(/[\u00a0\u202f']/g, ' ').trim();
  const m = /^(-?[\d.,]*\d)\s*(.*)$/.exec(s.replace(/(\d)\s+(?=\d{3}\b)/g, '$1'));
  if (!m) return null;
  let t = m[1];
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  const n = Number(t);
  return isFinite(n) ? { n, unit: m[2].trim().toLowerCase() } : null;
}
/** Durations: number, "1:02:03", "45:10", "1 hr 5 min", "3720 s" → seconds, or null; bare numbers keep their unit for the caller. */
export function parseDuration(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? { n: v, unit: '' } : null;
  const s = String(v).trim().toLowerCase();
  const hms = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if (hms) return { sec: hms[3] != null ? +hms[1] * 3600 + +hms[2] * 60 + +hms[3] : +hms[1] * 60 + +hms[2] };
  let sec = 0, hit = false;
  for (const [, n, u] of s.matchAll(/([\d.,]+)\s*(h(?:ours?|rs?)?|m(?:in(?:utes?|s)?)?|s(?:ec(?:onds?|s)?)?)\b/g)) {
    const x = parseNum(n)?.n; if (x == null) continue;
    hit = true; sec += x * (u[0] === 'h' ? 3600 : u[0] === 'm' ? 60 : 1);
  }
  if (hit) return { sec };
  const p = parseNum(s);
  return p ? { n: p.n, unit: p.unit } : null;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
/**
 * Any date the Shortcut might send → { date: 'YYYY-MM-DD' (the user's own calendar day), ms (instant or null) }.
 * tzMin is the user's getTimezoneOffset() (minutes behind UTC), used only for UTC ("…Z") timestamps.
 */
export function parseWhen(v, tzMin = 0) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') { const ms = v < 1e11 ? v * 1000 : v; return { date: new Date(ms - tzMin * 6e4).toISOString().slice(0, 10), ms }; }
  const s = String(v).replace(/[\u00a0\u202f]/g, ' ').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(s);
  if (m) {
    const [, y, mo, d, hh, mi, ss, z] = m;
    if (!hh) return { date: `${y}-${mo}-${d}`, ms: null };
    const ms = Date.parse(`${y}-${mo}-${d}T${hh}:${mi}:${ss || '00'}${z ? (z.toUpperCase() === 'Z' ? 'Z' : z.length === 5 ? z.slice(0, 3) + ':' + z.slice(3) : z) : 'Z'}`);
    // a UTC time: shift into the user's zone to find their calendar day; otherwise the written date is already local
    if (z && z.toUpperCase() === 'Z' && tzMin) return { date: new Date(ms - tzMin * 6e4).toISOString().slice(0, 10), ms };
    return { date: `${y}-${mo}-${d}`, ms: z ? ms : ms + tzMin * 6e4 };
  }
  // locale formats Shortcuts uses when a date isn't formatted: "Dec 20, 2026 at 7:05 PM", "20 Dec 2026 at 19:05", "20.12.2026, 19:05", "12/20/2026"
  const t = s.replace(/\bat\b|,/gi, ' ').replace(/\s+/g, ' ').trim();
  let y, mo, d, rest = '';
  if ((m = /^([a-z]{3})[a-z]*\.? (\d{1,2}) (\d{4})(.*)$/i.exec(t)) && MON[m[1].toLowerCase()]) [y, mo, d, rest] = [+m[3], MON[m[1].toLowerCase()], +m[2], m[4]];
  else if ((m = /^(\d{1,2}) ([a-z]{3})[a-z]*\.? (\d{4})(.*)$/i.exec(t)) && MON[m[2].toLowerCase()]) [y, mo, d, rest] = [+m[3], MON[m[2].toLowerCase()], +m[1], m[4]];
  else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(.*)$/.exec(t))) [y, mo, d, rest] = [+m[3], +m[2], +m[1], m[4]];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)$/.exec(t))) [y, mo, d, rest] = [+m[3], +m[1], +m[2], m[4]]; // US order
  else return null;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const tm = /(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?\.?m?/i.exec(rest);
  let ms = null;
  if (tm) {
    let h = +tm[1]; const ap = tm[4]?.toLowerCase();
    if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0;
    ms = Date.UTC(y, mo - 1, d, h, +tm[2], +(tm[3] || 0)) + tzMin * 6e4;
  }
  return { date: `${y}-${pad(mo)}-${pad(d)}`, ms };
}

/** The user's calendar day right now: from the time offset in the payload's own dates, else their saved zone, else the newest day sent. */
function localToday(raw, dates, data, now) {
  const m = /T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([+-])(\d{2}):?(\d{2})/.exec(typeof raw === 'string' ? raw : JSON.stringify(raw) || '');
  const off = m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : data?.settings?.tz != null ? -Number(data.settings.tz) : null;
  return off != null && isFinite(off) ? new Date(now + off * 6e4).toISOString().slice(0, 10) : dates.slice().sort().pop();
}

/** Text Shortcuts made from a list of dictionaries: a JSON array, JSON objects one per line, or a plain number. */
function unpack(v) {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if (/^[[{]/.test(s)) {
    try { return JSON.parse(s); } catch { }
    const lines = s.split(/\n+/).map(x => x.trim()).filter(Boolean);
    try { return lines.map(x => JSON.parse(x)); } catch { }
    try { return JSON.parse('[' + s.replace(/}\s*\n\s*{/g, '},{') + ']'); } catch { } // pretty-printed dictionaries, one after another
  }
  if (s.includes('\n')) return s.split(/\n+/).map(x => x.trim()).filter(Boolean);
  return v;
}
// the first key present, in the order given (so 'value' beats 'duration' unless asked otherwise)
const pick = (o, keys) => {
  const by = {}; for (const k of Object.keys(o)) if (!(norm(k) in by)) by[norm(k)] = o[k];
  for (const k of keys) if (by[k] !== undefined) return by[k];
  return undefined;
};
const VALUE_KEYS = ['value', 'qty', 'quantity', 'count', 'amount', 'sum', 'total', 'n', 'kg', 'lb', 'ml', 'kcal', 'hours', 'bpm', 'ms', 'pct', 'percent', 'duration'];
const DATE_KEYS = ['date', 'day', 'start', 'startdate', 'from', 'time', 'timestamp'];
const END_KEYS = ['end', 'enddate', 'to'];
const UNIT_KEYS = ['unit', 'units', 'uom'];
const SOURCE_KEYS = ['source', 'sourcename', 'device', 'app'];

// ---------- unit conversion ----------
function convert(metric, n, unit, ctx) {
  const u = (unit || '').toLowerCase().replace(/\s+/g, ' ').trim();
  switch (METRICS[metric].unit) {
    case 'energy': return /kj|kilojoule/.test(u) ? n / 4.184 : n; // kcal / Cal / "kilocalories"
    case 'weight':
      if (/^(lb|lbs|pound)/.test(u)) return n * KG_LB;
      if (/^(st|stone)/.test(u)) return n * 6.35029318;
      if (/^g$|gram/.test(u) && !/kilo/.test(u)) return n / 1000;
      if (/^kg|kilo/.test(u)) return n;
      return ctx.metric ? n : n * KG_LB;
    case 'pct': return n > 0 && n <= 1 && !/%/.test(u) ? n * 100 : n; // Health stores body fat as a fraction
    case 'water':
      if (/^ml|millil/.test(u)) return n;
      if (/^(l|liter|litre)s?$/.test(u)) return n * 1000;
      if (/cup/.test(u)) return n * 236.588;
      if (/oz|ounce/.test(u)) return n * ML_OZ;
      return ctx.metric ? n : n * ML_OZ;
    case 'hours':
      if (/^h/.test(u)) return n;
      if (/^m/.test(u)) return n / 60;
      if (/^s/.test(u)) return n / 3600;
      return n; // bare numbers: scaled for the whole day in sleepScale()
    default: return n;
  }
}

/** One metric's input → [{ date, n, source }] in the stored unit, plus reasons for what was dropped. */
function readMetric(metric, raw, ctx, issues) {
  let v = unpack(raw);
  const list = Array.isArray(v) ? v : [v];
  const out = [];
  const bareSleep = [];
  for (let it of list) {
    it = unpack(it);
    let val = it, date = ctx.date, unit = ctx.units[metric] || '', source = '';
    if (it && typeof it === 'object' && !Array.isArray(it)) {
      val = metric === 'sleep' ? pick(it, ['hours', 'duration', 'minutes', 'seconds', ...VALUE_KEYS]) : pick(it, VALUE_KEYS);
      const when = parseWhen(metric === 'sleep' ? (pick(it, END_KEYS) ?? pick(it, DATE_KEYS)) : (pick(it, DATE_KEYS) ?? pick(it, END_KEYS)), ctx.tz);
      if (pick(it, DATE_KEYS) != null || pick(it, END_KEYS) != null) {
        if (!when) { issues.push(`${METRICS[metric].label}: unreadable date "${String(pick(it, DATE_KEYS) ?? pick(it, END_KEYS)).slice(0, 40)}"`); continue; }
        date = when.date;
      }
      unit = String(pick(it, UNIT_KEYS) ?? unit);
      source = String(pick(it, SOURCE_KEYS) ?? '').slice(0, 60);
    }
    if (val == null || val === '') continue;
    let n;
    if (metric === 'sleep') {
      const d = parseDuration(val);
      if (!d) { issues.push(`Sleep: not a number "${String(val).slice(0, 30)}"`); continue; }
      if (d.sec != null) n = d.sec / 3600;
      else if (d.unit || unit) n = convert(metric, d.n, d.unit || unit, ctx);
      else { bareSleep.push(out.length); n = d.n; }
    } else {
      const p = parseNum(val);
      if (!p) { issues.push(`${METRICS[metric].label}: not a number "${String(val).slice(0, 30)}"`); continue; }
      n = convert(metric, p.n, p.unit || unit, ctx);
    }
    if (!(n >= 0)) { issues.push(`${METRICS[metric].label}: negative value ignored`); continue; }
    out.push({ date, n, source });
  }
  // bare sleep numbers: hours if they look like hours, otherwise minutes or seconds (judged across the batch)
  if (bareSleep.length) {
    const mx = Math.max(...bareSleep.map(i => out[i].n));
    const div = mx > 1440 ? 3600 : mx > 24 ? 60 : 1;
    for (const i of bareSleep) out[i].n /= div;
  }
  return out;
}

function aggregate(metric, items, issues) {
  const by = {};
  for (const it of items) (by[it.date] ||= []).push(it);
  const out = {};
  const { agg, min, max, label } = METRICS[metric];
  for (const [date, l] of Object.entries(by)) {
    const vals = l.map(x => x.n);
    const n = agg === 'sum' ? vals.reduce((a, b) => a + b, 0) : agg === 'avg' ? vals.reduce((a, b) => a + b, 0) / vals.length : vals[vals.length - 1];
    if (n === 0 && agg === 'sum') continue; // nothing recorded that day
    if (!(n >= min && n <= max)) { issues.push(`${label} ${r(n, 1)} on ${date} is out of range (${min}–${max}), ignored`); continue; }
    out[date] = { n, source: l.map(x => x.source).filter(Boolean).pop() || '' };
  }
  return out;
}

// ---------- workouts ----------
const MODALITY = [
  [/run|jog/i, 'Run'], [/walk/i, 'Walk'], [/hik/i, 'Hike'], [/cycl|bik|spin/i, 'Bike'], [/row/i, 'Row'], [/swim/i, 'Swim'],
  [/ellip/i, 'Elliptical'], [/stair|step/i, 'Stairs'], [/ski/i, 'Ski'], [/danc/i, 'Dance'], [/yoga|pilates/i, 'Yoga'],
];
function workoutName(t) {
  let s = String(t || 'Workout').replace(/^HKWorkoutActivityType/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim().slice(0, 40);
  return s ? s[0].toUpperCase() + s.slice(1) : 'Workout';
}
function zoneOf(avgHr, profile, date) {
  if (!avgHr) return null;
  let max = Number(profile?.hrMax) || 0;
  if (!max) {
    const b = profile?.birthDate ? Date.parse(profile.birthDate) : NaN;
    const age = isFinite(b) ? (Date.parse(date) - b) / 31557600000 : Number(profile?.age) || 35;
    max = 208 - 0.7 * age;
  }
  const rest = Number(profile?.hrRest) || 0;
  const f = rest ? (avgHr - rest) / (max - rest) : avgHr / max;
  return f < 0.6 ? 1 : f < 0.7 ? 2 : f < 0.8 ? 3 : f < 0.9 ? 4 : 5;
}
function readWorkouts(raw, ctx, issues) {
  const v = unpack(raw);
  const out = [];
  for (let w of (Array.isArray(v) ? v : [v])) {
    w = unpack(w);
    if (!w || typeof w !== 'object' || Array.isArray(w)) { issues.push('Workout: not a dictionary, ignored'); continue; }
    const type = pick(w, ['type', 'activity', 'activitytype', 'workouttype', 'workoutactivitytype', 'name', 'sport']);
    const startRaw = pick(w, ['start', 'startdate', 'date', 'begin', 'time']);
    const start = parseWhen(startRaw, ctx.tz);
    if (!start) { issues.push(`Workout: missing or unreadable start "${String(startRaw ?? '').slice(0, 40)}"`); continue; }
    const end = parseWhen(pick(w, END_KEYS), ctx.tz);
    // duration: explicit minutes/seconds keys, a duration value with units, or end − start
    let min = null;
    const dm = pick(w, ['minutes', 'mins', 'durationminutes']), ds = pick(w, ['seconds', 'secs', 'durationseconds']);
    if (dm != null) min = parseNum(dm)?.n ?? null;
    else if (ds != null) min = (parseNum(ds)?.n ?? NaN) / 60;
    else {
      const d = parseDuration(pick(w, ['duration', 'length', 'elapsed', 'timeelapsed', 'totaltime']));
      if (d?.sec != null) min = d.sec / 60;
      else if (d) min = /^s/.test(d.unit) ? d.n / 60 : /^h/.test(d.unit) ? d.n * 60 : /^m/.test(d.unit) ? d.n : d.n > 600 ? d.n / 60 : d.n;
    }
    if ((min == null || !isFinite(min)) && start.ms != null && end?.ms != null) min = (end.ms - start.ms) / 6e4;
    if (!(min >= 1 && min <= 1440)) { issues.push(`Workout on ${start.date}: duration ${min == null ? 'missing' : r(min, 1) + ' min out of range'}, ignored`); continue; }
    // distance in km; bare numbers are in the user's units
    let km = null;
    const dr = pick(w, ['distance', 'totaldistance', 'km', 'miles', 'dist']);
    if (dr != null && dr !== '') {
      const p = parseNum(dr);
      const u = (p?.unit || String(pick(w, ['distanceunit']) || '')).toLowerCase();
      if (p) km = /^km|kilom/.test(u) ? p.n : /^mi/.test(u) ? p.n * KM_MI : /^m$|^met/.test(u) ? p.n / 1000 : /^y/.test(u) ? p.n * 0.0009144 : ctx.metric ? p.n : p.n * KM_MI;
      if (km != null && !(km > 0 && km <= 1000)) { if (km !== 0) issues.push(`Workout on ${start.date}: distance out of range, left out`); km = null; }
    }
    const ep = parseNum(pick(w, ['kcal', 'calories', 'activeenergy', 'activekcal', 'energy', 'totalenergyburned', 'activecalories', 'value']));
    let kcal = ep ? (/kj/.test(ep.unit) ? ep.n / 4.184 : ep.n) : null;
    if (kcal != null && !(kcal > 0 && kcal <= 5000)) { if (kcal !== 0) issues.push(`Workout on ${start.date}: calories out of range, left out`); kcal = null; }
    let hr = parseNum(pick(w, ['avghr', 'averagehr', 'averageheartrate', 'avgheartrate', 'heartrate', 'hr']))?.n ?? null;
    if (hr != null && !(hr >= 30 && hr <= 230)) { issues.push(`Workout on ${start.date}: heart rate out of range, left out`); hr = null; }
    const name = workoutName(type);
    out.push({
      key: start.ms != null ? String(start.ms) : `${start.date}|${String(startRaw)}`,
      date: start.date, start: start.ms, end: end?.ms ?? (start.ms != null ? start.ms + min * 6e4 : null), name, minutes: r(min, 1), km, kcal: kcal != null ? Math.round(kcal) : null, avgHr: hr != null ? Math.round(hr) : null,
      kind: /strength|weight|functional|core|cross ?training/i.test(name) ? 'strength' : /hiit|high intensity|interval/i.test(name) ? 'hiit' : 'cardio',
      modality: MODALITY.find(([re]) => re.test(name))?.[1] || name,
      source: String(pick(w, SOURCE_KEYS) ?? '').slice(0, 60),
    });
  }
  return out;
}

// ---------- merge into the user's data ----------
/**
 * Applies a Shortcut payload to the user's synced data in place.
 * Re-sending the same day updates that day's value; nothing is duplicated. Records the user deleted stay deleted.
 * Returns { changed, counts: { metric: n saved }, unchanged, issues: [..] }.
 */
export function applyHealth(data, body, { now = Date.now(), todayFor } = {}) {
  const issues = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { changed: 0, counts: {}, unchanged: 0, issues: ['Send a JSON dictionary'] };
  const tz = Number(data?.settings?.tz) || 0;
  const metric = data?.profile?.units === 'metric';
  const top = parseWhen(body.date ?? body.day, tz);
  if ((body.date ?? body.day) != null && !top) issues.push(`Unreadable date "${String(body.date ?? body.day).slice(0, 40)}"`);
  const ctx = { tz, metric, date: top?.date || (todayFor ? todayFor(tz) : new Date(now - tz * 6e4).toISOString().slice(0, 10)), units: {} };
  // "weightUnit": "lb", "waterUnit": "fl oz", "energyUnit": "kJ", "distanceUnit": "mi"
  for (const [k, v] of Object.entries(body)) {
    const m = /^(.*?)units?$/i.exec(k);
    if (!m || !m[1]) continue;
    const base = KEYMAP[norm(m[1])] || norm(m[1]);
    if (base === 'energy') for (const e of ['active', 'resting', 'dietary']) ctx.units[e] = String(v);
    else if (METRICS[base]) ctx.units[base] = String(v);
    else if (base === 'distance') ctx.distanceUnit = String(v);
  }

  const counts = {}; let changed = 0, unchanged = 0, deleted = 0;
  const coll = c => (data[c] && typeof data[c] === 'object' ? data[c] : (data[c] = {}));
  // write one record unless it's identical or was deleted by the user
  const save = (c, id, rec, same) => {
    const cur = coll(c)[id];
    if (cur?.del) { deleted++; return false; }
    if (cur && same(cur)) { unchanged++; return false; }
    coll(c)[id] = { ...(cur || {}), ...rec, id: c === 'workouts' || c === 'vo2tests' ? id : rec.id, u: now };
    if (coll(c)[id].id === undefined) delete coll(c)[id].id;
    changed++; return true;
  };
  const bump = k => { counts[k] = (counts[k] || 0) + 1; };

  const seen = new Set();
  const nextDay = d => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  for (const [k, raw] of Object.entries(body)) {
    const m = KEYMAP[norm(k)];
    if (!m || raw == null || raw === '' || seen.has(m)) continue;
    seen.add(m);
    if (m === 'workouts') {
      const list = readWorkouts(raw, { ...ctx, metric: ctx.distanceUnit ? /km|kilo/i.test(ctx.distanceUnit) : metric }, issues);
      const day0 = localToday(raw, [...list.map(w => w.date), ...Object.keys(coll('steps'))], data, now);
      for (const w of list) {
        const id = 'ah-' + crypto.createHash('sha1').update(w.key).digest('hex').slice(0, 14);
        const zone = w.kind === 'strength' ? null : zoneOf(w.avgHr, data.profile, w.date) || 2;
        const rec = {
          date: w.date, name: w.name, kind: w.kind, minutes: w.minutes, modality: w.modality,
          distance: w.km != null ? r(metric ? w.km : w.km / KM_MI, 2) : null, distanceKm: w.km != null ? r(w.km, 3) : null,
          kcal: w.kcal, avgHr: w.avgHr, rpe: null, zoneMin: zone ? { [zone]: w.minutes } : {},
          src: 'health', source: w.source || 'Apple Health', health: { start: w.start, end: w.end },
        };
        // the day its calories count (see cardioCals in calc.js): its own, or the next one when it arrives after the day is over
        if (!coll('workouts')[id]) { if (w.date >= day0) rec.kday = w.date; else if (nextDay(w.date) === day0) rec.kday = day0; }
        if (save('workouts', id, rec, c => c.date === rec.date && c.minutes === rec.minutes && c.kcal === rec.kcal && c.distanceKm === rec.distanceKm && c.avgHr === rec.avgHr && c.name === rec.name)) bump('workouts');
      }
      continue;
    }
    const days = aggregate(m, readMetric(m, raw, ctx, issues), issues);
    const day0 = m === 'steps' ? localToday(raw, Object.keys(days), data, now) : null;
    for (const [date, { n, source }] of Object.entries(days)) {
      let ok = false;
      if (m === 'steps') {
        // `live` is the last count that arrived on the day itself (at time `at`), `done` means it came in after the day was over.
        // The calorie target needs both: today's extra steps count today, the rest is settled the next day.
        const v = Math.round(n), over = date < day0;
        ok = save('steps', date, { date, n: v, src: 'health', source: undefined, ...(over ? { done: true } : { live: v, at: now }) }, c => c.n === v && c.src === 'health' && (over ? c.done : c.live === v));
      }
      else if (m === 'weight') { const v = r(n, 2); ok = save('weights', date, { date, kg: v, src: 'health' }, c => Math.abs((c.kg || 0) - v) < 0.005); }
      else if (m === 'bodyfat') { const v = r(n, 1); ok = save('bodyfat', date, { date, pct: v, src: 'health' }, c => Math.abs((c.pct || 0) - v) < 0.05); }
      else if (m === 'water') {
        // water logged in ProFactor and in Health: keep the larger day total so neither side's sips are lost
        const cur = coll('water')[date];
        const v = Math.max(Math.round(n), cur && !cur.del ? cur.ml || 0 : 0);
        ok = save('water', date, { date, ml: v, src: 'health' }, c => c.ml === v);
      }
      else if (m === 'vo2') { const v = r(n, 1); ok = save('vo2tests', 'ah-vo2-' + date, { date, method: 'watch', vo2: v, inputs: { vo2: v }, src: 'health' }, c => c.vo2 === v); }
      else {
        // daily Health values with no ProFactor tracker of their own: one record per day
        const v = m === 'sleep' ? r(n, 2) : m === 'hrv' ? r(n, 1) : Math.round(n);
        const cur = coll('health')[date];
        ok = save('health', date, { ...(cur && !cur.del ? cur : {}), date, [m]: v, ...(source ? { source } : {}) }, c => c[m] === v);
      }
      if (ok) bump(m);
    }
  }
  if (!seen.size) issues.push('No Health values found. Expected keys like steps, activeEnergy, weight, workouts');
  if (deleted) issues.push(`${deleted} value${deleted === 1 ? '' : 's'} you deleted in ProFactor ${deleted === 1 ? 'was' : 'were'} left deleted`);
  return { changed, counts, unchanged, issues: issues.slice(0, 30) };
}

/** Food logged on one day (what a Shortcut writes into Health as dietary samples). */
export function dayNutrition(data, date) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, saturatedFat: 0 };
  const K = { calories: 'cal', protein: 'p', carbs: 'c', fat: 'f', fiber: 'fiber', sugar: 'sugar', sodium: 'sodium', saturatedFat: 'satfat' };
  let n = 0;
  for (const e of Object.values(data?.entries || {})) {
    if (!e || e.del || e.date !== date) continue;
    n++;
    for (const [k, s] of Object.entries(K)) t[k] += Number(e.n?.[s]) || 0;
  }
  for (const k of Object.keys(t)) t[k] = k === 'calories' || k === 'sodium' ? Math.round(t[k]) : r(t[k], 1);
  return { date, entries: n, ...t };
}
