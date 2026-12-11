// Shared "browse by period" UI: Week / Month / Year / All with arrows, comparison arrows and a month calendar.
import { A, icon, seg } from '../ui.js';
import { esc, num, today, addDays, dstr, shortDate } from '../util.js';

export function weekStartOf(d) { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return dstr(x); }

/** Date range for a period kind ('week'|'month'|'year'|'all') shifted back `off` periods. */
export function periodRange(kind, off = 0, first = '2000-01-01') {
  const t = today();
  if (kind === 'week') { const a = addDays(weekStartOf(t), -7 * off); return { a, b: addDays(a, 6), label: off === 0 ? 'This week' : off === 1 ? 'Last week' : `${shortDate(a)} – ${shortDate(addDays(a, 6))}` }; }
  if (kind === 'month') { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - off); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0); return { a: dstr(d), b: dstr(e), label: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }; }
  if (kind === 'year') { const y = new Date().getFullYear() - off; return { a: `${y}-01-01`, b: `${y}-12-31`, label: String(y) }; }
  return { a: first, b: t, label: 'All time' };
}
/** The previous period to compare with. For the period in progress, only the same number of days into it. */
export function prevRange(kind, off, R) {
  if (kind === 'all') return null;
  const P = periodRange(kind, off + 1);
  if (off === 0) return { ...P, b: addDays(P.a, Math.max(0, Math.round((Date.parse(today()) - Date.parse(R.a)) / 864e5))), partial: true };
  return P;
}
/** Clamp a range to [first data, today] for computing stats. */
export const clampRange = (R, first) => ({ a: R.a < first ? first : R.a, b: R.b > today() ? today() : R.b });

/** Period picker. st: object with { pk, poff } (mutated); first: earliest data date; onChange: re-render. */
export function periodHeader(st, first, onChange) {
  const kind = st.pk || 'month', off = st.poff || 0;
  const R = periodRange(kind, off, first);
  const canBack = kind !== 'all' && R.a > first;
  const go = d => { st.poff = Math.max(0, off + d); st.day = null; onChange(); };
  return `<div class="period-row">${seg([{ v: 'week', label: 'Week' }, { v: 'month', label: 'Month' }, { v: 'year', label: 'Year' }, { v: 'all', label: 'All' }], kind, k => { st.pk = k; st.poff = 0; st.day = null; onChange(); }, 'mini')}</div>
    ${kind !== 'all' ? `<div class="cal-nav"><button class="icon-btn filled" ${canBack ? '' : 'disabled style="opacity:.3"'} data-a="${A(() => canBack && go(1))}" aria-label="Previous">${icon('chevL', 18)}</button>
      <div class="cal-title">${esc(R.label)}</div>
      <button class="icon-btn filled" ${off ? '' : 'disabled style="opacity:.3"'} data-a="${A(() => off && go(-1))}" aria-label="Next">${icon('chevR', 18)}</button></div>` : ''}`;
}

/** ▲/▼ difference line. good: +1 if higher is better, -1 if lower is better, 0 neutral. */
export function delta(cur, prev, { fmt = v => num(v), good = 1 } = {}) {
  if (prev == null || cur == null || !isFinite(prev) || !isFinite(cur)) return '';
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return `<div class="delta">no change</div>`;
  const cls = good === 0 ? '' : (d > 0) === (good > 0) ? 'up-text' : 'down-text';
  return `<div class="delta ${cls}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</div>`;
}
export const compareNote = (kind, P) => P ? `<div class="muted tiny" style="margin-top:6px">▲▼ vs ${P.partial ? 'the same point last' : 'the previous'} ${kind}</div>` : '';

/**
 * Month/week calendar. dayInfo(d) -> { bg, fg, dot, title } or null; selected: date; onTap(d).
 */
export function calendar(R, kind, dayInfo, { selected, onTap, legend = '' } = {}) {
  const t = today();
  const start = weekStartOf(R.a), end = kind === 'week' ? R.b : addDays(weekStartOf(R.b), 6);
  let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const info = d <= t ? dayInfo(d) : null;
    const out = d < R.a || d > R.b;
    const cls = ['cal-day', info?.bg ? 'has' : '', d === t ? 'today' : '', d === selected ? 'sel' : '', out ? 'out' : ''].filter(Boolean).join(' ');
    const style = info?.bg ? `background:${info.bg};color:${info.fg || '#fff'}` : '';
    cells += `<button class="${cls}" style="${style}" ${info && onTap ? `data-a="${A(() => onTap(d))}"` : 'disabled'} title="${esc(info?.title || d)}">${+d.slice(8)}${info?.dot ? `<i class="cal-dot" style="background:${info.dot}"></i>` : ''}</button>`;
  }
  return `<div class="cal-grid">${cells}</div>${legend ? `<div class="hm-legend" style="flex-wrap:wrap;gap:8px 12px;justify-content:flex-start">${legend}</div>` : ''}`;
}
export const legendItem = (color, label, ring = false) => `<span><i style="${ring ? `background:transparent;box-shadow:inset 0 0 0 1.5px ${color}` : `background:${color}`}"></i> ${esc(label)}</span>`;

/** Rows of months (for Year / All views). rows: [{ m: 'YYYY-MM', bar: 0..1, right: html }] */
export function monthRows(rows, kind, onOpen) {
  const now = new Date();
  return rows.map(r => {
    const [y, mo] = r.m.split('-').map(Number);
    const off = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - mo);
    return `<button class="month-row" data-a="${A(() => onOpen(off))}"><span style="width:74px;font-weight:700">${new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short', year: kind === 'all' ? '2-digit' : undefined })}</span>
      <span class="mb"><div style="width:${Math.max(0, Math.min(1, r.bar)) * 100}%;${r.color ? `background:${r.color}` : ''}"></div></span><span style="min-width:96px;text-align:right" class="small">${r.right}</span></button>`;
  }).join('');
}
export function monthsIn(a, b) {
  const out = []; let [y, m] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  while (y < by || (y === by && m <= bm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

const weekLabel = w => { const t = weekStartOf(today()); return w === t ? 'This week' : w === addDays(t, -7) ? 'Last week' : `${shortDate(w)} – ${shortDate(addDays(w, 6))}`; };
/**
 * One summary row per week (newest first), with M–S dots for active days. Tap a week to open its sessions.
 * items: [{ date, ... }]; summary(list) -> html; row(item) -> html; open: open week start; onToggle(weekStart|null)
 */
export function weekRows(items, { open, onToggle, summary, row, color = 'var(--ok)' }) {
  const weeks = new Map();
  for (const it of items) { const w = weekStartOf(it.date); if (!weeks.has(w)) weeks.set(w, []); weeks.get(w).push(it); }
  return [...weeks].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([w, l]) => {
    const days = new Set(l.map(x => x.date)), isOpen = open === w;
    const dots = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((n, i) => `<i class="${days.has(addDays(w, i)) ? 'on' : ''}" style="--dc:${color}">${n}</i>`).join('');
    const sorted = [...l].sort((a, b) => (a.date < b.date ? -1 : 1));
    return `<div class="card week-card${isOpen ? ' open' : ''}"><button class="week-row" data-a="${A(() => onToggle(isOpen ? null : w))}">
      <div class="grow"><b>${esc(weekLabel(w))}</b><div class="muted small">${summary(l)}</div></div><span class="wdots">${dots}</span><span class="muted">${icon(isOpen ? 'chevD' : 'chevR', 16)}</span></button>
      ${isOpen ? `<div class="week-items">${sorted.map(row).join('')}</div>` : ''}</div>`;
  }).join('');
}
export const dayShort = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' });
