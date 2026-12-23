// SVG chart kit: smooth line/area charts with touch scrubbing, bars, rings, donuts,
// calendar heatmaps and sparklines. All charts scale to their container width.
import { esc, shortDate, num } from './util.js';

const W = 340;
let gid = 0;

function niceRange(min, max, pad = 0.08) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  return [min - span * pad, max + span * pad];
}
function ticks(min, max, n = 4) {
  const step0 = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
// Monotone cubic interpolation: smooth without overshooting the data.
function smoothPath(pts) {
  if (pts.length < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / ((pts[i + 1][0] - pts[i][0]) || 1e-6));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let path = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (pts[i + 1][0] - pts[i][0]) / 3;
    path += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + m[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - m[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return path;
}
const attrJSON = o => esc(JSON.stringify(o));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dms = s => Date.parse(s + 'T12:00:00');
const dstrOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const monLabel = (d, withYear) => MON[d.getMonth()] + (withYear ? ` '${String(d.getFullYear()).slice(2)}` : '');
/**
 * Date ticks spread evenly in TIME (not by point count), so labels never bunch up.
 * Short ranges: ~4 day labels ("Dec 4"); long ranges (> ~4 months): month starts ("Mar", "Jan '26").
 */
export function dateTicks(a, b, max = 4) {
  const t0 = dms(a), t1 = dms(b), days = Math.round((t1 - t0) / 864e5);
  if (days <= 0) return [{ x: a, label: shortDate(a) }];
  if (days > 120) {
    const crossYear = new Date(t0).getFullYear() !== new Date(t1).getFullYear();
    const ms = [];
    for (let d = new Date(t0); d <= new Date(t1); d.setDate(1), d.setMonth(d.getMonth() + 1)) { const m = new Date(d.getFullYear(), d.getMonth(), 1, 12); if (m.getTime() >= t0 - 864e5) ms.push(m); }
    const step = Math.ceil(ms.length / (max + 1));
    const picked = ms.filter((_, i) => i % step === 0);
    return picked.map((m, i) => ({ x: dstrOf(m.getTime()), label: monLabel(m, crossYear && (days > 400 || m.getMonth() === 0 || i === 0 || picked.slice(0, i).some(q => q.getMonth() === m.getMonth()))) }));
  }
  const n = Math.min(max, days + 1);
  return Array.from({ length: n }, (_, i) => { const x = dstrOf(t0 + Math.round(i * days / (n - 1 || 1)) * 864e5); return { x, label: shortDate(x) }; });
}

/**
 * series: [{ points: [{x: 'YYYY-MM-DD' | number, y}], color, dots?, area?, width?, dash?, label, line?, smooth? }]
 * opts: { height, xLabels, yFmt, tipFmt, target: {y, color, label}, band, zero, empty, lastLabel }
 */
export function lineChart(series, opts = {}) {
  const H = opts.height || 180;
  const padL = 6, padR = 34, padT = 12, padB = 22;
  const all = series.flatMap(s => s.points).filter(p => p.y != null && isFinite(p.y));
  if (!all.length) return `<div class="chart-empty">${esc(opts.empty || 'No data yet')}</div>`;
  const xsRaw = [...new Set(all.map(p => p.x))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const isDate = typeof xsRaw[0] === 'string';
  const xVal = x => isDate ? Date.parse(x) : x;
  const xMin = xVal(xsRaw[0]), xMax = xVal(xsRaw[xsRaw.length - 1]);
  const ys = all.map(p => p.y);
  if (opts.target) ys.push(opts.target.y);
  if (opts.band) ys.push(opts.band.lo, opts.band.hi);
  let [yMin, yMax] = niceRange(Math.min(...ys), Math.max(...ys), 0.12);
  if (opts.zero) yMin = Math.min(0, yMin);
  const X = x => padL + (xMax === xMin ? (W - padL - padR) / 2 : (xVal(x) - xMin) / (xMax - xMin) * (W - padL - padR));
  const Y = y => padT + (1 - (y - yMin) / (yMax - yMin)) * (H - padT - padB);
  const yFmt = opts.yFmt || (v => num(v, Math.abs(yMax - yMin) < 10 ? 1 : 0));
  const tipFmt = opts.tipFmt || yFmt;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img"><defs>`;
  const ids = series.map(() => 'g' + (++gid));
  series.forEach((s, i) => { svg += `<linearGradient id="${ids[i]}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".28"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`; });
  svg += '</defs>';
  for (const t of ticks(yMin, yMax)) svg += `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${W - padR + 5}" y="${Y(t) + 3}" class="ylab">${yFmt(t)}</text>`;
  if (opts.band) svg += `<rect x="${padL}" width="${W - padL - padR}" y="${Y(opts.band.hi)}" height="${Math.max(0, Y(opts.band.lo) - Y(opts.band.hi))}" fill="${opts.band.color}" opacity="0.12" rx="4"/>`;
  if (opts.target) svg += `<line x1="${padL}" x2="${W - padR}" y1="${Y(opts.target.y)}" y2="${Y(opts.target.y)}" stroke="${opts.target.color || 'var(--muted)'}" stroke-dasharray="3 4" stroke-width="1.3"/>${opts.target.label ? `<text x="${padL + 2}" y="${Y(opts.target.y) - 5}" class="tlab">${esc(opts.target.label)}</text>` : ''}`;
  if (isDate) {
    for (const t of dateTicks(xsRaw[0], xsRaw[xsRaw.length - 1])) {
      const px = X(t.x); if (px < padL - 1 || px > W - padR + 1) continue;
      svg += `<text x="${px}" y="${H - 5}" class="xlab" text-anchor="${px < padL + 18 ? 'start' : px > W - padR - 18 ? 'end' : 'middle'}">${esc(opts.xLabels ? opts.xLabels(t.x) : t.label)}</text>`;
    }
  }
  series.forEach((s, i) => {
    const pts = s.points.filter(p => p.y != null && isFinite(p.y)).map(p => [X(p.x), Y(p.y)]);
    if (!pts.length) return;
    const path = s.smooth === false ? pts.map((p, j) => `${j ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('') : smoothPath(pts);
    if (s.area) svg += `<path d="${path}L${pts[pts.length - 1][0]},${H - padB}L${pts[0][0]},${H - padB}Z" fill="url(#${ids[i]})"/>`;
    if (s.line !== false) svg += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.4}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
    if (s.dots) for (const p of pts) svg += `<circle cx="${p[0]}" cy="${p[1]}" r="${s.r || 2.4}" fill="${s.dotColor || s.color}" opacity="${s.dotOpacity || 0.6}"/>`;
  });
  if (opts.lastLabel !== false) {
    const s = series.find(x => x.line !== false) || series[0];
    const p = s.points.filter(q => q.y != null).at(-1);
    if (p) svg += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="4.5" fill="${s.color}" stroke="var(--card)" stroke-width="2.5"/>`;
  }
  svg += `<line class="cursor" x1="0" x2="0" y1="${padT}" y2="${H - padB}"/></svg>`;
  // scrub data: one stop per x
  const stops = xsRaw.map(x => ({
    px: X(x) / W, l: isDate ? shortDate(x) : String(x),
    r: series.filter(s => s.label || series.length === 1).map(s => { const p = s.points.find(q => q.x === x && q.y != null); return p ? { c: s.color, t: `${s.label ? esc(s.label) + ' ' : ''}<b>${esc(tipFmt(p.y))}</b>`, py: Y(p.y) / H } : null; }).filter(Boolean),
  })).filter(s => s.r.length);
  return `<div class="chart-wrap" style="--h:${H}px" data-scrub="${attrJSON(stops)}">${svg}<div class="tip"></div><div class="tipdot"></div></div>${legend(series)}`;
}

function legend(series) {
  const named = series.filter(s => s.label);
  if (named.length < 2) return '';
  return `<div class="legend">${named.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
}

/** bars: [{x, y, color?, dim?}], opts: {height, target, yFmt, labels, stack: [{key,color,label}], tipFmt} */
export function barChart(bars, opts = {}) {
  const H = opts.height || 160;
  const padL = 4, padR = 34, padT = 10, padB = 20;
  if (!bars.length || bars.every(b => !(opts.stack ? opts.stack.some(s => b[s.key]) : b.y))) return `<div class="chart-empty">${esc(opts.empty || 'No data yet')}</div>`;
  const vals = bars.map(b => opts.stack ? opts.stack.reduce((a, s) => a + (b[s.key] || 0), 0) : b.y);
  const yMax = Math.max(...vals, opts.target || 0) * 1.12 || 1;
  const Y = y => padT + (1 - y / yMax) * (H - padT - padB);
  const bw = (W - padL - padR) / bars.length;
  const tipFmt = opts.tipFmt || (v => num(v));
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
  for (const t of ticks(0, yMax, 3)) svg += `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}" class="grid"/><text x="${W - padR + 5}" y="${Y(t) + 3}" class="ylab">${(opts.yFmt || (v => num(v)))(t)}</text>`;
  const stops = [];
  let autoL = null;
  const isDates = bars.length && typeof bars[0].x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bars[0].x);
  if ((opts.labels === undefined || opts.labels === 'auto') && isDates) {
    // label bars where a tick date falls (ticks spread in time), at most one label per bar
    autoL = new Map();
    const xs = bars.map(b => b.x), ticks2 = dateTicks(xs[0], xs[xs.length - 1], 5);
    const long = dms(xs[xs.length - 1]) - dms(xs[0]) > 120 * 864e5;
    for (const t of ticks2) {
      let j = xs.findIndex(x => x >= t.x); if (j < 0) j = xs.length - 1;
      if (!long && bars.length > 1 && j > 0 && Math.abs(dms(xs[j - 1]) - dms(t.x)) < Math.abs(dms(xs[j]) - dms(t.x))) j--;
      if (![...autoL.keys()].some(k => Math.abs(k - j) * bw < 34)) autoL.set(j, long ? t.label : shortDate(xs[j]));
    }
  }
  bars.forEach((b, i) => {
    const gap = Math.min(bw * 0.3, 6);
    const x = padL + i * bw + gap / 2, w = bw - gap;
    const rad = Math.min(4, w / 2);
    if (opts.stack) {
      let acc = 0; const segs = opts.stack.filter(s => b[s.key]);
      segs.forEach((s, j) => {
        const v = b[s.key];
        const top = j === segs.length - 1;
        svg += top ? barPath(x, Y(acc + v), w, Y(acc) - Y(acc + v), rad, s.color) : `<rect x="${x}" y="${Y(acc + v)}" width="${w}" height="${Y(acc) - Y(acc + v)}" fill="${s.color}"/>`;
        acc += v;
      });
    } else if (b.y > 0) svg += barPath(x, Y(b.y), w, Y(0) - Y(b.y), rad, b.color || opts.color || 'var(--accent)', b.dim ? 0.35 : 1);
    const l = autoL ? autoL.get(i) : typeof opts.labels === 'function' ? opts.labels(b.x, i) : '';
    if (l) { const cx = x + w / 2; svg += `<text x="${cx}" y="${H - 5}" class="xlab" text-anchor="${cx < padL + 16 ? 'start' : cx > W - padR - 16 ? 'end' : 'middle'}">${esc(l)}</text>`; }
    const label = b.label != null ? String(b.label) : typeof b.x === 'string' && /^\d{4}-/.test(b.x) ? shortDate(b.x) : String(b.x);
    stops.push({ px: (x + w / 2) / W, l: esc(label), r: opts.stack ? opts.stack.filter(s => b[s.key]).map(s => ({ c: s.color, t: `${esc(s.label || s.key)} <b>${esc(tipFmt(b[s.key]))}</b>` })) : [{ c: b.color || opts.color || 'var(--accent)', t: `<b>${esc(tipFmt(b.y))}</b>` }] });
  });
  if (opts.target) svg += `<line x1="${padL}" x2="${W - padR}" y1="${Y(opts.target)}" y2="${Y(opts.target)}" stroke="var(--text)" stroke-dasharray="3 4" opacity="0.45"/>`;
  svg += `<line class="cursor" x1="0" x2="0" y1="${padT}" y2="${H - padB}"/></svg>`;
  return `<div class="chart-wrap" style="--h:${H}px" data-scrub="${attrJSON(stops.filter(s => s.r.length))}">${svg}<div class="tip"></div></div>` + (opts.stack ? `<div class="legend">${opts.stack.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label || s.key)}</span>`).join('')}</div>` : '');
}
function barPath(x, y, w, h, r, color, op = 1) {
  if (h <= 0) return '';
  r = Math.min(r, h);
  return `<path d="M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z" fill="${color}" opacity="${op}"/>`;
}

/** Ring progress with center text. */
export function ring(value, goal, { size = 150, stroke = 12, color = 'var(--accent)', center = '', sub = '', track = 'var(--track)' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(value / goal, 1) : 0;
  const over = goal > 0 && value > goal * 1.05;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${over ? 'var(--warn)' : color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-arc"/>
    ${center ? `<text x="50%" y="${sub ? '47%' : '54%'}" text-anchor="middle" dominant-baseline="middle" class="ring-main" style="font-size:${Math.round(size * 0.2)}px">${center}</text>` : ''}
    ${sub ? `<text x="50%" y="66%" text-anchor="middle" class="ring-sub">${sub}</text>` : ''}
  </svg>`;
}

export function miniBar(value, goal, color, kind = 'target') {
  const pct = goal > 0 ? Math.min(100, value / goal * 100) : 0;
  const over = kind === 'max' && value > goal;
  return `<div class="minibar"><div style="width:${pct}%;background:${over ? 'var(--warn)' : color}"></div></div>`;
}

/** Horizontal distribution bar. parts: [{v, color, label}] */
export function splitBar(parts) {
  const tot = parts.reduce((a, p) => a + p.v, 0) || 1;
  return `<div class="splitbar">${parts.map(p => p.v > 0 ? `<div style="flex:${p.v / tot};background:${p.color}" title="${esc(p.label)}"></div>` : '').join('')}</div>`;
}

/** Donut chart. parts: [{v, color, label}] */
export function donut(parts, { size = 132, stroke = 18, center = '', sub = '' } = {}) {
  const tot = parts.reduce((a, p) => a + p.v, 0);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let off = 0, arcs = '';
  if (tot > 0) for (const p of parts) {
    if (p.v <= 0) continue;
    const len = p.v / tot * c;
    arcs += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="${stroke}" stroke-dasharray="${Math.max(0, len - 2)} ${c}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    off += len;
  }
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>${arcs}
    ${center ? `<text x="50%" y="${sub ? '46%' : '53%'}" text-anchor="middle" dominant-baseline="middle" class="ring-main" style="font-size:${Math.round(size * 0.17)}px">${center}</text>` : ''}
    ${sub ? `<text x="50%" y="64%" text-anchor="middle" class="ring-sub">${sub}</text>` : ''}</svg>`;
}

/** Tiny trend line for tiles. */
export function sparkline(vals, color = 'var(--accent)', { w = 100, h = 32 } = {}) {
  const v = vals.filter(x => x != null && isFinite(x));
  if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const pts = v.map((y, i) => [i / (v.length - 1) * w, h - 3 - (y - min) / span * (h - 6)]);
  const id = 'sp' + (++gid);
  const path = smoothPath(pts);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".25"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${path}L${w},${h}L0,${h}Z" fill="url(#${id})"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>`;
}

/**
 * Calendar heatmap: one square per day, weeks as columns, Monday on top.
 * days: map date -> value; opts: { weeks, color, end, label(d, v), legend: [lowText, highText], binary }
 */
/**
 * Calendar heatmap (weeks as columns, Mon..Sun as rows). Tap a day to see its detail.
 * days: { 'YYYY-MM-DD': value }   opts.start/end: range shown (default: last 17 weeks)
 * opts.detail(date, value) -> text shown when a day is tapped. Long ranges scroll sideways (newest visible first).
 */
export function heatmap(days, { weeks = 17, start, end, color = 'var(--ok)', label, detail, legend, binary = false, raw = false, unit = '' } = {}) {
  const pad = n => String(n).padStart(2, '0');
  const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayS = ds(new Date());
  const endD = new Date((end && end < todayS ? end : todayS) + 'T12:00');
  const s0 = start ? new Date(start + 'T12:00') : new Date(endD.getTime() - (weeks - 1) * 7 * 864e5);
  while ((s0.getDay() + 6) % 7 !== 0) s0.setDate(s0.getDate() - 1);
  const lastCol = new Date(endD); while ((lastCol.getDay() + 6) % 7 !== 6) lastCol.setDate(lastCol.getDate() + 1);
  // levels by rank among active days in range, so the shades are evenly used and easy to tell apart
  const inRange = Object.entries(days).filter(([k, v]) => v > 0 && k >= ds(s0) && k <= ds(endD)).map(([, v]) => v).sort((x, y) => x - y);
  const lvlOf = v => {
    if (v <= 0) return 0; if (raw) return Math.min(4, v); if (binary || inRange.length < 4) return 4;
    const i = inRange.findIndex(x => x >= v); const q = (i < 0 ? inRange.length - 1 : i) / (inRange.length - 1);
    return q < 0.25 ? 1 : q < 0.5 ? 2 : q < 0.75 ? 3 : 4;
  };
  const cols = []; let active = 0, shown = -1;
  for (const d = new Date(s0); d <= lastCol;) {
    // a month is named over its first Monday, so the day right under a name always belongs to that month
    let cells = '', mLabel = '';
    const next = new Date(d); next.setDate(next.getDate() + 7);
    if (d.getMonth() !== shown && !(cols.length === 0 && next.getMonth() !== d.getMonth() && next <= lastCol)) { mLabel = d.toLocaleDateString(undefined, { month: 'short' }); shown = d.getMonth(); }
    for (let r = 0; r < 7; r++, d.setDate(d.getDate() + 1)) {
      const k = ds(d), v = days[k] || 0, fut = k > ds(endD);
      if (v > 0 && !fut) active++;
      const txt = fut ? '' : (detail ? detail(k, v) : label ? label(k, v) : `${k}: ${v}`);
      cells += fut ? '<i class="hm-c fut"></i>' : `<button class="hm-c l${lvlOf(v)}${k === todayS ? ' today' : ''}" data-t="${esc(txt)}" aria-label="${esc(txt)}"></button>`;
    }
    cols.push(`<div class="hm-col"><span class="hm-m">${mLabel}</span>${cells}</div>`);
  }
  const n = cols.length;
  const [lo, hi] = legend || ['Less', 'More'];
  return `<div class="heatmap2" style="--hc:${color};--w:${Math.min(n, 18)}">
    <div class="hm-wrap"><div class="hm-days"><span class="hm-m"></span>${['M', '', 'W', '', 'F', '', 'S'].map(l => `<i>${l}</i>`).join('')}</div>
    <div class="hm-scroll"><div class="hm-cols">${cols.join('')}</div></div></div>
    <div class="hm-detail muted small">${active ? 'Tap a day for details' : 'No activity in this range'}</div>
    <div class="hm-legend"><span><b style="color:var(--text)">${active}</b>&nbsp;active day${active === 1 ? '' : 's'}${unit}</span><span>${esc(lo)} ${binary ? `<i class="l0"></i><i class="l4"></i>` : [0, 1, 2, 3, 4].map(l => `<i class="l${l}"></i>`).join('')} ${esc(hi)}</span></div></div>`;
}
document.addEventListener('click', e => {
  const c = e.target.closest?.('.hm-c[data-t]'); if (!c) return;
  const h = c.closest('.heatmap2');
  h.querySelectorAll('.hm-c.sel').forEach(x => x.classList.remove('sel'));
  c.classList.add('sel');
  const out = h.querySelector('.hm-detail'); out.textContent = c.dataset.t; out.classList.remove('muted');
});

/** Categorical palette for series that need distinct colors. */
export const PALETTE = ['var(--blue)', 'var(--ok)', 'var(--c)', 'var(--p)', 'var(--purple)', 'var(--teal)', 'var(--warn)', 'var(--indigo)'];

// ---- touch / mouse scrubbing for .chart-wrap ----
function scrub(e) {
  const wrap = e.target.closest?.('.chart-wrap');
  if (!wrap) return;
  let stops = wrap._stops;
  if (!stops) { try { stops = wrap._stops = JSON.parse(wrap.dataset.scrub || '[]'); } catch { stops = wrap._stops = []; } }
  if (!stops.length) return;
  const rect = wrap.getBoundingClientRect();
  const cx = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) / rect.width;
  let best = stops[0];
  for (const s of stops) if (Math.abs(s.px - cx) < Math.abs(best.px - cx)) best = s;
  const svg = wrap.querySelector('svg');
  const cur = wrap.querySelector('.cursor');
  if (cur) { const x = best.px * 340; cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.style.opacity = 1; }
  const tip = wrap.querySelector('.tip');
  tip.innerHTML = `<div class="tip-d">${best.l}</div>${best.r.map(r => `<div><i style="background:${r.c}"></i>${r.t}</div>`).join('')}`;
  tip.style.opacity = 1;
  const tw = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(rect.width - tw, best.px * rect.width - tw / 2))}px`;
  const dot = wrap.querySelector('.tipdot');
  if (dot && best.r[0]?.py != null) { dot.style.left = `${best.px * rect.width}px`; dot.style.top = `${best.r[0].py * svg.getBoundingClientRect().height}px`; dot.style.background = best.r[0].c; dot.style.opacity = 1; }
}
function unscrub(e) {
  const wrap = e.target.closest?.('.chart-wrap');
  if (!wrap) return;
  wrap.querySelector('.tip').style.opacity = 0;
  const cur = wrap.querySelector('.cursor'); if (cur) cur.style.opacity = 0;
  const dot = wrap.querySelector('.tipdot'); if (dot) dot.style.opacity = 0;
}
document.addEventListener('pointermove', scrub, { passive: true });
document.addEventListener('pointerdown', scrub, { passive: true });
document.addEventListener('touchmove', scrub, { passive: true });
document.addEventListener('pointerleave', unscrub, true);
document.addEventListener('touchend', e => setTimeout(() => unscrub(e), 1400), { passive: true });
document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && !e.relatedTarget?.closest?.('.chart-wrap')) unscrub(e); });
