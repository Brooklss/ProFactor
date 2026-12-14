// Personal records: your best for every exercise on one page, with when you set it and how it's trending.
import { A, sheet, sheetHead, icon, seg } from '../ui.js';
import { esc, prettyDate, shortDate, wUnit } from '../util.js';
import { index, exInfo, fmtLoad, U, MUSCLES } from '../lift.js';
import { sparkline } from '../charts.js';

function recordsOf(h) {
  const at = f => { let bi = -1, bv = 0; h.forEach((x, i) => { const v = f(x); if (v > bv + 0.01) { bv = v; bi = i; } }); return bi >= 0 ? { v: bv, s: h[bi] } : null; };
  return { e1rm: at(x => x.best), top: at(x => x.top), reps: at(x => x.maxReps), sec: at(x => x.maxSec), vol: at(x => x.bestSetVol) };
}

export function openRecords(opts = {}) {
  const ui = { m: 'All', sort: 'recent', q: '' };
  const { exAva, openExercise } = opts;
  sheet(s => {
    const u = U(), wu = wUnit(u);
    const rows = [...index().byEx.values()].map(h => ({ n: h.name, h, info: exInfo(h.name), r: recordsOf(h) }))
      .filter(x => (x.r.e1rm || x.r.reps || x.r.sec) && (ui.m === 'All' || x.info.muscle === ui.m));
    const lastPR = x => Math.max(...['e1rm', 'top', 'reps', 'sec'].map(k => x.r[k]?.s.start || Date.parse(x.r[k]?.s.date || 0) || 0));
    rows.sort(ui.sort === 'best' ? (a, b) => (b.r.e1rm?.v || 0) - (a.r.e1rm?.v || 0) : ui.sort === 'az' ? (a, b) => a.n.localeCompare(b.n) : (a, b) => lastPR(b) - lastPR(a));
    const muscles = ['All', ...MUSCLES.filter(m => [...index().byEx.values()].some(h => exInfo(h.name).muscle === m))];
    const card = x => {
      const { e1rm, top, reps, sec } = x.r;
      const main = e1rm && e1rm.v > 0 ? `<b>${fmtLoad(e1rm.v)}</b><small> ${wu} e1RM</small>` : sec ? `<b>${sec.v}</b><small> s</small>` : `<b>${reps.v}</b><small> reps</small>`;
      const when = e1rm?.s || sec?.s || reps?.s;
      const series = x.h.map(h => h.best || h.maxReps || h.maxSec);
      return `<button class="card rec-card press" data-a="${A(() => openExercise?.(x.n))}">
        <div class="row gap">${exAva ? exAva(x.n) : ''}<div class="grow" style="min-width:0"><div class="fname">${esc(x.n)}</div><div class="fsub">${esc(x.info.muscle)} · ${x.h.length} session${x.h.length === 1 ? '' : 's'}</div></div>
          <div class="rec-main">${main}<div class="tiny muted">${when ? shortDate(when.date) : ''}</div></div></div>
        <div class="rec-sub">
          ${top && top.v > 0 ? `<span>Heaviest <b>${fmtLoad(top.v)} ${wu}</b></span>` : ''}
          ${e1rm?.s.bestSet ? `<span>Best set <b>${fmtLoad(e1rm.s.bestSet.w)} × ${e1rm.s.bestSet.r}</b></span>` : ''}
          ${reps && reps.v > 0 && !(top && top.v > 0) ? `<span>Most reps <b>${reps.v}</b></span>` : ''}
        </div>
        ${series.length > 2 ? sparkline(series, 'var(--ok)') : ''}</button>`;
    };
    return `${sheetHead('Personal records', s)}<div class="pad">
      ${seg([{ v: 'recent', label: 'Newest PRs' }, { v: 'best', label: 'Strongest' }, { v: 'az', label: 'A–Z' }], ui.sort, v => { ui.sort = v; s.update(); }, 'mini')}
      <div class="chip-row scroll">${muscles.map(m => `<button class="chip ${m === ui.m ? 'on' : ''}" data-a="${A(() => { ui.m = m; s.update(); })}">${m}</button>`).join('')}</div>
      ${rows.length ? rows.map(card).join('') : '<div class="empty">Records appear after you log workouts.</div>'}
      <p class="muted tiny center">e1RM = estimated one-rep max from your best set. Tap an exercise for its full history.</p></div>`;
  }, { full: true });
}
