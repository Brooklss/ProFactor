// UI plumbing: event-action registry, bottom sheets, toasts, confirm dialogs.
import { esc, haptic } from './util.js';

// ---- desktop layout: wide screens get a sidebar and multi-column pages; phones keep their own markup ----
export const DESK_MQ = matchMedia('(min-width: 1024px)');
export const isDesk = () => DESK_MQ.matches;
/** Side-by-side columns (desktop only). Pass the HTML for each column; `cls` picks the width ratio. */
export const dcols = (cols, cls = '') => `<div class="dcols ${cls}">${cols.map(c => `<div class="dcol">${c}</div>`).join('')}</div>`;
/** Masonry flow of cards in two columns (desktop only). */
export const dflow = html => `<div class="dflow">${html}</div>`;

// ---- actions: A(fn) returns an id to put in data-a / data-in / data-ch attributes ----
let seq = 0;
const acts = new Map();
let collector = null;
export function A(fn) {
  const id = 'a' + (++seq);
  acts.set(id, fn);
  if (collector) collector.push(id);
  return id;
}
/** Render html into el, freeing the actions registered by its previous render. */
export function mount(el, renderFn) {
  if (el._acts) for (const id of el._acts) acts.delete(id);
  const prev = collector;
  collector = [];
  let html;
  try { html = renderFn(); } finally { el._acts = collector; collector = prev; }
  el.innerHTML = html;
  if (isDesk()) requestAnimationFrame(() => unstretchCharts(el));
  return el;
}
/** Charts are drawn 340 units wide and stretched to their card. On wide desktop cards that would pull text and dots
 *  sideways, so counter-scale them (desktop only; phones are close to 1:1 already). */
export function unstretchCharts(root = document) {
  for (const svg of root.querySelectorAll('svg.chart')) {
    const vb = svg.viewBox.baseVal, w = svg.clientWidth, h = svg.clientHeight;
    if (!vb?.width || !w || !h) continue;
    svg.style.setProperty('--tx', ((h / vb.height) / (w / vb.width)).toFixed(4));
  }
}
DESK_MQ.addEventListener('change', () => { if (!isDesk()) document.querySelectorAll('svg.chart').forEach(s => s.style.removeProperty('--tx')); });
{ let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => isDesk() && unstretchCharts(), 120); }); }
function dispatch(attr, e) {
  const t = e.target.closest(`[${attr}]`);
  if (!t) return;
  const fn = acts.get(t.getAttribute(attr));
  if (fn) { if (attr === 'data-a') { e.preventDefault(); haptic(); } fn(t, e); }
}
document.addEventListener('click', e => dispatch('data-a', e));
document.addEventListener('input', e => dispatch('data-in', e));
document.addEventListener('change', e => dispatch('data-ch', e));
document.addEventListener('submit', e => { e.preventDefault(); dispatch('data-submit', e); });
// Swipe left on an element with data-swipe (e.g. a set row) to run its action, like delete.
{
  let sw = null;
  document.addEventListener('touchstart', e => {
    const t = e.target.closest('[data-swipe]');
    if (!t || e.target.closest('input,select')) { sw = null; return; }
    sw = { t, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: false };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!sw) return;
    const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (!sw.on) { if (Math.abs(dy) > 10) { sw = null; return; } if (dx < -12) { sw.on = true; sw.t.classList.add('swiping'); } else return; }
    sw.dx = Math.min(0, dx);
    sw.t.style.transform = `translateX(${Math.max(sw.dx, -140)}px)`;
    sw.t.classList.toggle('swipe-arm', sw.dx < -80);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!sw) return;
    const { t, dx, on } = sw; sw = null;
    t.style.transform = ''; t.classList.remove('swiping', 'swipe-arm');
    if (on && dx < -80) { const fn = acts.get(t.getAttribute('data-swipe')); if (fn) { haptic(); fn(t); } }
  });
}
// Usability: select number fields on focus so you can type over them; Escape closes the top sheet;
// Enter in a workout set moves weight -> reps -> completes the set.
document.addEventListener('focusin', e => { const t = e.target; if (t.matches?.('.set-in, input[type=number], input[inputmode=decimal], input[inputmode=numeric]')) setTimeout(() => { try { t.select(); } catch { } }, 0); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && stack.length) { stack[stack.length - 1].close(); return; }
  if (e.key === 'Enter' && e.target.matches?.('.set-in')) {
    e.preventDefault();
    const row = e.target.closest('tr'); const ins = [...row.querySelectorAll('.set-in')];
    const i = ins.indexOf(e.target);
    if (i < ins.length - 1) ins[i + 1].focus(); else { e.target.blur(); row.querySelector('.set-ok')?.click(); }
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-enter]')) { e.preventDefault(); const fn = acts.get(e.target.getAttribute('data-enter')); fn?.(e.target, e); } });

// ---- sheets ----
const stack = [];
/**
 * Open a bottom sheet. render(sheet) returns inner HTML; call sheet.update() to re-render.
 * opts: { full: bool, onClose, title }
 */
export function sheet(render, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-bg"></div><div class="sheet ${opts.full ? 'full' : ''}"><div class="grab"></div><div class="sheet-body"></div></div>`;
  document.body.appendChild(wrap);
  const body = wrap.querySelector('.sheet-body');
  const s = {
    el: wrap, body, state: opts.state || {},
    update() { const st = body.scrollTop; mount(body, () => render(s)); body.scrollTop = st; s.afterRender?.(); },
    close() {
      if (s.closed) return; s.closed = true;
      wrap.classList.remove('open');
      if (body._acts) for (const id of body._acts) acts.delete(id);
      setTimeout(() => wrap.remove(), 260);
      stack.splice(stack.indexOf(s), 1);
      opts.onClose?.();
      s.onClose?.();
    },
  };
  wrap.querySelector('.sheet-bg').addEventListener('click', () => s.close());
  // swipe down to close from the grab handle area
  let y0 = null;
  const sh = wrap.querySelector('.sheet');
  sh.addEventListener('touchstart', e => { if (body.scrollTop <= 0 && e.target.closest('.grab, .sheet-head')) y0 = e.touches[0].clientY; }, { passive: true });
  sh.addEventListener('touchmove', e => { if (y0 != null) { const dy = e.touches[0].clientY - y0; if (dy > 0) sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
  sh.addEventListener('touchend', e => { if (y0 != null) { const dy = e.changedTouches[0].clientY - y0; sh.style.transform = ''; y0 = null; if (dy > 90) s.close(); } });
  stack.push(s);
  // First render runs after the caller has its handle (render functions close over it).
  queueMicrotask(() => { if (!s.closed) s.update(); });
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  return s;
}
export const closeAllSheets = () => [...stack].reverse().forEach(s => s.close());
export const topSheet = () => stack[stack.length - 1];
export function sheetHead(title, s, right = '') {
  return `<div class="sheet-head"><button class="icon-btn" data-a="${A(() => s.close())}" aria-label="Close">${icon('x')}</button><h2>${esc(title)}</h2><div class="sheet-right">${right}</div></div>`;
}

// ---- toast ----
let toastTimer;
export function toast(msg, undo, { label = 'Undo', ms } = {}) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button data-a="${A(() => { undo(); t.classList.remove('show'); })}">${esc(label)}</button>` : ''}`;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms || (undo ? 4500 : 2600));
}
window.addEventListener('pf:toast', e => toast(e.detail));

export function confirmBox(message, { ok = 'OK', danger = false } = {}) {
  return new Promise(resolve => {
    const s = sheet(sh => `<div class="pad"><p class="confirm-msg">${esc(message)}</p>
      <div class="row gap"><button class="btn ghost grow" data-a="${A(() => { resolve(false); sh.close(); })}">Cancel</button>
      <button class="btn grow ${danger ? 'danger' : ''}" data-a="${A(() => { resolve(true); sh.close(); })}">${esc(ok)}</button></div></div>`,
      { onClose: () => resolve(false) });
    return s;
  });
}
export function promptBox(title, { value = '', placeholder = '', type = 'text', ok = 'Save' } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet(sh => `<div class="pad"><h3>${esc(title)}</h3>
      <input class="input" id="pb-in" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''}>
      <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => sh.close())}">Cancel</button>
      <button class="btn grow" data-a="${A(() => { done = true; resolve(sh.body.querySelector('#pb-in').value); sh.close(); })}">${esc(ok)}</button></div></div>`,
      { onClose: () => { if (!done) resolve(null); } });
    setTimeout(() => s.body.querySelector('#pb-in')?.focus(), 300);
  });
}

// ---- icons (simple inline SVG strokes) ----
const P = {
  x: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chevL: 'M15 18l-6-6 6-6',
  chevR: 'M9 6l6 6-6 6',
  chevD: 'M6 9l6 6 6-6',
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  heart: 'M12 20s-7-4.4-9-9a5 5 0 019-3 5 5 0 019 3c-2 4.6-9 9-9 9z',
  users: 'M16 20v-1a4 4 0 00-4-4H6a4 4 0 00-4 4v1M9 11a4 4 0 100-8 4 4 0 000 8zM22 20v-1a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  barcode: 'M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14',
  bolt: 'M13 2L3 14h9l-1 8 10-12h-9z',
  spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  scale: 'M5 21h14a2 2 0 002-2l-1.5-12A2 2 0 0017.5 5h-11a2 2 0 00-2 2L3 19a2 2 0 002 2zM12 9l2 3',
  drop: 'M12 2.7s6 6.3 6 11.3a6 6 0 01-12 0c0-5 6-11.3 6-11.3z',
  walk: 'M13 4a2 2 0 100-4 2 2 0 000 4zM9 22l2-7 3 3v6M6 12l3-5 4 1 3 4M10 13l-2 9',
  fire: 'M12 22a7 7 0 007-7c0-4-3-6-4-9-1 3-3 4-4 4 0-2-1-5-3-7-1 4-3 7-3 12a7 7 0 007 7z',
  clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  key: 'M15 3a6 6 0 11-5.3 8.8L3 18.5V21h3v-2h2v-2h2.5l.7-.7A6 6 0 0115 3zM16.5 7.5h.01',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  edit: 'M11 4H4v16h16v-7M18.5 2.5a2.1 2.1 0 013 3L12 15l-4 1 1-4z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  check: 'M4 12l5 5L20 6',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  skip: 'M5 4l10 8-10 8zM19 5v14',
  back: 'M19 20L9 12l10-8zM5 19V5',
  camera: 'M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2zM12 17a4 4 0 100-8 4 4 0 000 8z',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3a3 3 0 01-3 5M7 5H4a3 3 0 003 5',
  chat: 'M21 12a8 8 0 01-11.6 7.2L3 21l1.8-5.4A8 8 0 1121 12z',
  target: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z',
  lung: 'M12 3v9M12 12l-3 2M12 12l3 2M8 7C5 7 3 12 3 16s1 5 3 5 3-2 3-4v-6M16 7c3 0 5 5 5 9s-1 5-3 5-3-2-3-4v-6',
  ruler: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 10a2 2 0 100-4 2 2 0 000 4z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  moon: 'M21 13A9 9 0 1111 3a7 7 0 0010 10z',
  info: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01',
  sync: 'M21 12a9 9 0 01-15.5 6.2M3 12A9 9 0 0118.5 5.8M21 4v5h-5M3 20v-5h5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  dumbbell: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  medal: 'M12 22a6 6 0 100-12 6 6 0 000 12zM8 2l4 8 4-8M12 13v5',
  timer: 'M12 22a8 8 0 100-16 8 8 0 000 16zM12 10v4M9 2h6',
  bell: 'M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0',
  volume: 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13',
  mute: 'M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  mic: 'M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v3',
  tool: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z',
  calc: 'M6 2h12a2 2 0 012 2v16a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zM8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4',
  link: 'M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7',
  bandage: 'M10 10h.01M10 14h.01M14 10h.01M14 14h.01M6 6v12M18 6v12M4 6h16a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z',
  layers: 'M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
};
export const iconPath = name => P[name] || P.dots;
export function icon(name, size = 22, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[name] || P.dots}"/></svg>`;
}

/** Segmented control. options: [{v,label}] */
export function seg(options, value, onPick, cls = '') {
  return `<div class="seg ${cls}">${options.map(o => `<button class="${o.v === value ? 'on' : ''}" data-a="${A(() => onPick(o.v))}">${esc(o.label)}</button>`).join('')}</div>`;
}
