// Muscle recovery map: which muscles you trained recently (still recovering) and which are rested.
// Built from your workout history: each working set adds fatigue to its muscle, fading over ~72 hours.
import { A, sheet, sheetHead, icon } from '../ui.js';
import { esc } from '../util.js';
import { index, exInfo, isWork } from '../lift.js';

const RECOVER_H = 72;
const MAP = ['Chest', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Traps', 'Back', 'Glutes', 'Quads', 'Hamstrings', 'Calves'];
// muscles that compound lifts also work (half credit)
const ALSO = [
  [/bench|push.?up|dip|chest press|fly/i, ['Triceps', 'Shoulders']],
  [/overhead press|shoulder press|military|push press/i, ['Triceps']],
  [/row|pull.?up|chin.?up|pulldown|pull.?down/i, ['Biceps', 'Forearms']],
  [/squat|lunge|leg press|step.?up|split/i, ['Glutes']],
  [/deadlift|rdl|good morning|hip thrust/i, ['Hamstrings', 'Glutes', 'Back']],
  [/shrug|farmer|carry/i, ['Forearms', 'Traps']],
];

/** { muscle: { load 0..1+, hours since last hit, sets in the last 4 days } } */
export function recovery(now = Date.now()) {
  const out = Object.fromEntries(MAP.map(m => [m, { load: 0, hours: null, sets: 0 }]));
  for (const l of index().lifts.slice(-30)) {
    const t = l.end || l.start || Date.parse(l.date + 'T18:00:00');
    const h = (now - t) / 36e5;
    if (h < 0 || h > 24 * 7) continue;
    for (const e of l.ex || []) {
      const n = (e.sets || []).filter(isWork).length;
      if (!n) continue;
      const add = (m, f) => {
        if (m === 'Full body') { ['Quads', 'Back', 'Chest', 'Shoulders'].forEach(x => add(x, f * 0.5)); return; }
        const r = out[m]; if (!r) return;
        if (h <= 96) r.sets += n * f;
        r.load += n * f * Math.max(0, 1 - h / RECOVER_H) / 6; // ~6 hard sets = fully worked
        if (r.hours == null || h < r.hours) r.hours = h;
      };
      add(exInfo(e.n).muscle, 1);
      for (const [re, ms] of ALSO) if (re.test(e.n)) ms.forEach(m => add(m, 0.5));
    }
  }
  return out;
}
const state = r => r.load >= 0.55 ? 'worked' : r.load >= 0.15 ? 'recovering' : 'fresh';
const COLORS = { worked: 'var(--danger)', recovering: 'var(--warn)', fresh: 'var(--ok)', idle: 'var(--line)' };
const colorOf = r => r.hours == null ? COLORS.idle : COLORS[state(r)];

// a simple, stylised front/back figure; each shape is tagged with its muscle
function figure(rec, side) {
  const c = m => colorOf(rec[m]);
  const sh = (m, d) => `<path d="${d}" fill="${c(m)}"><title>${m}</title></path>`;
  const el = (m, x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c(m)}"><title>${m}</title></ellipse>`;
  const base = `<circle cx="50" cy="14" r="10" fill="var(--card2)"/>`;
  const limbsL = side === 'front'
    ? el('Shoulders', 26, 40, 8, 7) + el('Shoulders', 74, 40, 8, 7) + el('Biceps', 20, 60, 6, 12) + el('Biceps', 80, 60, 6, 12)
    : el('Shoulders', 26, 40, 8, 7) + el('Shoulders', 74, 40, 8, 7) + el('Triceps', 20, 60, 6, 12) + el('Triceps', 80, 60, 6, 12);
  const fore = el('Forearms', 16, 86, 5, 12) + el('Forearms', 84, 86, 5, 12);
  const torso = side === 'front'
    ? sh('Traps', 'M40 28 L60 28 L66 34 L34 34 Z') + sh('Chest', 'M34 36 h15 v16 q-8 4 -15 -2 Z') + sh('Chest', 'M51 36 h15 v14 q-7 6 -15 2 Z') + sh('Abs', 'M38 56 h24 v30 q-12 6 -24 0 Z')
    : sh('Traps', 'M38 28 L62 28 L60 44 L50 50 L40 44 Z') + sh('Back', 'M33 36 L40 46 L50 52 L60 46 L67 36 L64 70 Q50 82 36 70 Z') + sh('Glutes', 'M36 86 q14 -8 28 0 v12 q-14 8 -28 0 Z');
  const legs = side === 'front'
    ? el('Quads', 41, 116, 8, 20) + el('Quads', 59, 116, 8, 20) + el('Calves', 41, 160, 5, 14) + el('Calves', 59, 160, 5, 14)
    : el('Hamstrings', 41, 120, 8, 18) + el('Hamstrings', 59, 120, 8, 18) + el('Calves', 41, 160, 6, 15) + el('Calves', 59, 160, 6, 15);
  return `<svg viewBox="0 0 100 182" class="body-fig" role="img" aria-label="${side} muscles">${base}${torso}${limbsL}${fore}${legs}</svg>`;
}

const hoursText = h => h == null ? 'not this week' : h < 24 ? `${Math.max(1, Math.round(h))} h ago` : `${Math.round(h / 24)} d ago`;

/** Card for Today / Train. compact: only when you trained this week. */
export function recoveryCardHTML(compact = false) {
  const rec = recovery();
  const hit = MAP.filter(m => rec[m].hours != null);
  if (compact && !hit.length) return '';
  const worked = MAP.filter(m => rec[m].hours != null && state(rec[m]) !== 'fresh');
  const ready = MAP.filter(m => !worked.includes(m));
  return `<button class="card recov press" data-a="${A(openRecovery)}">
    <div class="recov-figs">${figure(rec, 'front')}${figure(rec, 'back')}</div>
    <div class="grow"><div class="card-head" style="margin:0"><h3>Recovery</h3>${icon('chevR', 16)}</div>
      ${worked.length ? `<div class="small"><b style="color:var(--warn)">Recovering:</b> ${esc(worked.join(', '))}</div>` : ''}
      <div class="small"><b style="color:var(--ok)">Ready:</b> ${esc(ready.slice(0, 6).join(', '))}${ready.length > 6 ? '…' : ''}</div></div></button>`;
}

export function openRecovery() {
  sheet(s => {
    const rec = recovery();
    const rows = MAP.map(m => ({ m, r: rec[m], st: rec[m].hours == null ? 'idle' : state(rec[m]) })).sort((a, b) => b.r.load - a.r.load);
    const lbl = { worked: 'Just worked', recovering: 'Recovering', fresh: 'Ready', idle: 'Rested' };
    return `${sheetHead('Muscle recovery', s)}<div class="pad">
      <div class="recov-big">${figure(rec, 'front')}${figure(rec, 'back')}</div>
      <div class="legend center"><span><i style="background:var(--danger)"></i>Just worked</span><span><i style="background:var(--warn)"></i>Recovering</span><span><i style="background:var(--ok)"></i>Ready</span><span><i style="background:var(--line)"></i>Not this week</span></div>
      <div class="card mt">${rows.map(x => `<div class="row between recov-row"><span><i class="dot" style="background:${COLORS[x.st] || COLORS.idle}"></i>${x.m}</span><span class="muted small">${lbl[x.st]} · ${hoursText(x.r.hours)}${x.r.sets ? ` · ${Math.round(x.r.sets)} sets` : ''}</span></div>`).join('')}</div>
      <p class="muted tiny center">Muscles usually need 48–72 hours after hard training. Based on your logged sets.</p></div>`;
  }, { full: true });
}
