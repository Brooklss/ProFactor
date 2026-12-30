// Small shared helpers: DOM, formatting, dates, units.
// iPhones before iOS 15.4 and Android phones with an old browser don't have this one, and showed an empty screen
if (![].at) for (const T of [Array, String]) Object.defineProperty(T.prototype, 'at', { value(i) { return this[i < 0 ? this.length + i : i]; }, configurable: true, writable: true });
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sum = arr => arr.reduce((a, b) => a + (b || 0), 0);
export const avg = arr => arr.length ? sum(arr) / arr.length : 0;
export const r0 = v => Math.round(v || 0);
export const r1 = v => Math.round((v || 0) * 10) / 10;
export function num(v, d = 0) {
  if (v == null || !isFinite(v)) return '–';
  return Number(v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: 0 });
}

// ----- dates (always local calendar days, YYYY-MM-DD) -----
export function dstr(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
export const today = () => dstr();
export function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); }
export function dayDiff(a, b) { return Math.round((parseD(b) - parseD(a)) / 864e5); }
export function dateRange(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
export const weekday = s => parseD(s).getDay();
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function prettyDate(s, opts = {}) {
  const t = today();
  if (!opts.full) {
    if (s === t) return 'Today';
    if (s === addDays(t, -1)) return 'Yesterday';
    if (s === addDays(t, 1)) return 'Tomorrow';
  }
  return parseD(s).toLocaleDateString(undefined, { weekday: opts.noWeekday ? undefined : 'short', month: 'short', day: 'numeric', year: parseD(s).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}
export const shortDate = s => parseD(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export function timeStr(ts) { return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
export function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
export function mmss(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

// ----- units -----
export const KG_PER_LB = 0.45359237;
export function wUnit(units) { return units === 'metric' ? 'kg' : 'lb'; }
export function kgTo(kg, units) { return kg == null ? null : units === 'metric' ? kg : kg / KG_PER_LB; }
export function toKg(v, units) { return units === 'metric' ? v : v * KG_PER_LB; }
export function fmtW(kg, units, d = 1) { return kg == null ? '–' : `${num(kgTo(kg, units), d)} ${wUnit(units)}`; }
export function cmTo(cm, units) { return units === 'metric' ? cm : cm / 2.54; }
export function toCm(v, units) { return units === 'metric' ? v : v * 2.54; }
export const lenUnit = units => units === 'metric' ? 'cm' : 'in';
export function fmtHeight(cm, units) {
  if (!cm) return '–';
  if (units === 'metric') return `${r0(cm)} cm`;
  const inch = cm / 2.54; return `${Math.floor(inch / 12)}′ ${r0(inch % 12)}″`;
}
export const mlTo = (ml, units) => units === 'metric' ? ml : ml / 29.5735;
export const toMl = (v, units) => units === 'metric' ? v : v * 29.5735;
export const waterUnit = units => units === 'metric' ? 'ml' : 'fl oz';

export function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export function haptic() { try { navigator.vibrate?.(8); } catch { } }
