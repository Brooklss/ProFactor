// Muscle recovery map: which muscles you trained recently (still recovering) and which are rested.
// Built from your workout history: each working set adds fatigue to its muscle, fading over ~72 hours.
import { A, sheet, sheetHead, icon } from '../ui.js';
import { esc } from '../util.js';
import { index, exInfo } from '../lift.js';
import { hardSets } from '../intensity.js';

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
      const n = hardSets(e.sets);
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
const COLORS = { worked: 'var(--danger)', recovering: 'var(--warn)', fresh: 'var(--ok)', idle: 'var(--muscle-idle)' };
const colorOf = r => r.hours == null ? COLORS.idle : COLORS[state(r)];

// ---------- anatomical figure ----------
// Shapes are point lists for the figure's left half (viewer's left), drawn as smooth closed curves and mirrored.
const W = 120;
const mir = pts => pts.map(([x, y]) => [W - x, y]);
const f1 = n => Math.round(n * 10) / 10;
function smooth(pts) {
  const n = pts.length; let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]} ${p2[1]}`;
  }
  return d + 'Z';
}
// half outline running from the centre line at the top to the centre line at the bottom → one symmetric shape
const sym = half => smooth([...half, ...mir(half).reverse().slice(1, -1)]);
const pair = pts => [smooth(pts), smooth(mir(pts))];
// thin division lines inside a muscle group (left side given, mirrored automatically)
const mirD = d => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f1(W - x)} ${y}`);
const lines = ds => ds.flatMap(d => [d, mirD(d)]);

const SKIN = {
  neck: [sym([[60, 30], [53, 31], [52, 42], [60, 44]])],
  torso: [sym([[60, 40], [49, 41], [37, 45], [31, 51], [32, 62], [36, 78], [38, 96], [41, 110], [39, 122], [38, 134], [46, 142], [60, 145]])],
  upper: pair([[35, 46], [28, 49], [23, 58], [21, 74], [21, 90], [24, 98], [31, 97], [34, 86], [36, 70], [37, 54]]),
  fore: pair([[23, 95], [18, 104], [15, 117], [14, 130], [18, 135], [22, 132], [27, 117], [31, 102], [30, 95]]),
  hand: pair([[14, 133], [11, 140], [12, 150], [16, 154], [20, 149], [21, 139], [19, 133]]),
  thigh: pair([[39, 128], [36, 146], [36, 166], [39, 186], [46, 194], [54, 190], [57, 172], [59, 152], [59, 143], [48, 138]]),
  shin: pair([[40, 188], [37, 204], [38, 224], [41, 243], [48, 245], [51, 228], [54, 208], [54, 192], [47, 194]]),
  foot: pair([[41, 242], [36, 251], [40, 256], [49, 255], [50, 247], [48, 243]]),
};
const FRONT = [
  ['Traps', pair([[54, 38], [46, 43], [38, 46], [47, 47], [55, 44]])],
  ['Shoulders', pair([[38, 46], [31, 48], [26, 55], [25, 65], [29, 67], [33, 60], [37, 53], [41, 49]])],
  ['Chest', pair([[58.5, 48], [48, 47], [40, 50], [35, 57], [37, 67], [45, 71], [53, 70], [58.5, 66]])],
  ['Biceps', pair([[30, 64], [26, 68], [23, 78], [23, 89], [26, 94], [30, 91], [33, 81], [34, 69]])],
  ['Forearms', pair([[24, 97], [20, 105], [17, 116], [16, 127], [19, 129], [23, 120], [27, 108], [29, 99]])],
  ['Abs', pair([[51, 72], [42, 71], [38, 80], [39, 96], [42, 110], [48, 116], [50, 100], [50, 84]])],
  ['Abs', [[52, 73, 7, 9], [52, 84, 7, 9.5], [52, 95.5, 7, 9.5], [52.5, 107, 6.5, 13]].flatMap(([x, y, w, h]) => [`M${x + 1.5} ${y}h${w - 3}q1.5 0 1.5 1.5v${h - 3}q0 1.5 -1.5 1.5h-${w - 3}q-1.5 0 -1.5 -1.5v-${h - 3}q0 -1.5 1.5 -1.5Z`, `M${W - x - 1.5} ${y}h-${w - 3}q-1.5 0 -1.5 1.5v${h - 3}q0 1.5 1.5 1.5h${w - 3}q1.5 0 1.5 -1.5v-${h - 3}q0 -1.5 -1.5 -1.5Z`])],
  ['Quads', pair([[40, 133], [37, 146], [36.5, 164], [39, 180], [44, 190], [50, 192], [55, 189], [58, 178], [59, 160], [59.5, 146], [56, 140], [48, 137]]),
    lines(['M44 140C45 160 46 175 47.5 189', 'M53 141C54.5 156 53.5 168 52 178', 'M52 178C53.5 185 57 184 58 176', 'M56.5 141C55.8 150 56.2 158 58.8 163'])],
  ['Calves', [...pair([[40, 196], [38, 208], [39, 222], [42, 232], [46, 226], [47, 212], [46, 200], [44, 195]]), ...pair([[49, 197], [48, 208], [49, 222], [52, 218], [53.5, 205], [52, 197]])]],
];
const BACK = [
  ['Traps', [sym([[60, 33], [54, 37], [44, 44], [37, 47], [46, 51], [53, 60], [56, 72], [60, 84]])]],
  ['Shoulders', pair([[38, 46], [31, 48], [26, 55], [25, 64], [29, 66], [34, 59], [39, 52]])],
  ['Back', [...pair([[45, 50], [39, 52], [36, 59], [43, 60], [50, 63], [52, 57]]),
    ...pair([[52, 64], [43, 59], [36, 62], [37, 77], [41, 92], [49, 104], [55, 100], [57, 88], [56, 74]]),
    ...pair([[57, 88], [54, 96], [53, 110], [55, 121], [58.5, 122], [58.5, 104], [58.5, 92]])]],
  ['Triceps', pair([[31, 60], [26, 64], [23, 75], [23, 89], [27, 95], [31, 91], [34, 79], [34, 65]])],
  ['Forearms', pair([[24, 97], [20, 105], [17, 116], [16, 127], [19, 129], [23, 120], [27, 108], [29, 99]])],
  ['Glutes', pair([[59, 121], [49, 120], [41, 125], [38, 135], [40, 147], [48, 152], [56, 149], [59, 142]])],
  ['Hamstrings', pair([[39, 150], [37, 166], [39, 182], [44, 190], [50, 191], [55, 190], [58, 182], [58.5, 164], [58, 152], [49, 150]]), lines(['M48.8 153C48.4 166 49 178 49.6 190'])],
  ['Calves', pair([[41, 194], [38, 204], [39, 216], [43, 225], [49, 228], [54, 224], [56, 212], [55, 200], [52, 194], [47, 192]]), lines(['M48 195C47.4 205 48 216 48.6 226'])],
];
function figure(rec, side) {
  const skin = Object.values(SKIN).flat().map(d => `<path d="${d}"/>`).join('');
  const parts = (side === 'front' ? FRONT : BACK).map(([m, ds, ln]) => {
    const r = rec[m], fill = colorOf(r);
    const op = r.hours == null ? 1 : state(r) === 'fresh' ? 0.85 : Math.min(1, 0.7 + r.load * 0.4);
    return `<g fill="${fill}" fill-opacity="${f1(op)}"><title>${m}</title>${ds.map(d => `<path d="${d}"/>`).join('')}${(ln || []).map(d => `<path class="ln" d="${d}"/>`).join('')}</g>`;
  }).join('');
  return `<svg viewBox="0 6 120 254" class="body-fig" role="img" aria-label="${side} muscles"><g class="skin">${skin}<ellipse cx="60" cy="18" rx="10.5" ry="13"/></g><g class="mus">${parts}</g></svg>`;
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
      <div class="legend center"><span><i style="background:var(--danger)"></i>Just worked</span><span><i style="background:var(--warn)"></i>Recovering</span><span><i style="background:var(--ok)"></i>Ready</span><span><i style="background:var(--muscle-idle)"></i>Not this week</span></div>
      <div class="card mt">${rows.map(x => `<div class="row between recov-row"><span><i class="dot" style="background:${COLORS[x.st] || COLORS.idle}"></i>${x.m}</span><span class="muted small">${lbl[x.st]} · ${hoursText(x.r.hours)}${x.r.sets ? ` · ${Math.round(x.r.sets)} sets` : ''}</span></div>`).join('')}</div>
      <p class="muted tiny center">Muscles usually need 48–72 hours after hard training. Based on your logged sets.</p></div>`;
  }, { full: true });
}
