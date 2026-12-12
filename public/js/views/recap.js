// End-of-workout recap: animated stats, XP + levels, PRs, and a shareable image card.
import { S, get, getAuth } from '../store.js';
import { A, sheet, icon, toast } from '../ui.js';
import { esc, num, prettyDate, wUnit } from '../util.js';
import { index, prsFor, setPRs, liftVolume, liftSets, liftReps, liftMinutes, exInfo, isWork, e1rm, fmtLoad, setText, U, muscleColor } from '../lift.js';
import { sound, buzz } from '../fx.js';

// ---------- XP + levels (just for fun) ----------
export const xpFor = l => Math.round(40 + liftSets(l) * 6 + liftVolume(l) / 50 + prsFor(l.id).length * 50);
const levelOf = xp => Math.floor(Math.sqrt(xp / 120)) + 1;
const xpAt = lv => 120 * (lv - 1) ** 2;
const TITLES = ['Rookie', 'Iron Novice', 'Gym Regular', 'Plate Collector', 'Barbell Knight', 'Iron Warrior', 'Strength Hunter', 'Steel Titan', 'Legend', 'Mythic Lifter'];
const titleOf = lv => TITLES[Math.min(TITLES.length - 1, Math.floor((lv - 1) / 3))];

const THINGS = [[150000, 'blue whale', 'blue whales', '🐋'], [6000, 'elephant', 'elephants', '🐘'], [1500, 'car', 'cars', '🚗'], [500, 'horse', 'horses', '🐎'], [400, 'grand piano', 'grand pianos', '🎹'], [100, 'fridge', 'fridges', '🧊'], [20, 'dog', 'dogs', '🐕']];
export function funFact(kg) {
  const t = THINGS.find(([w]) => kg >= w * 1.2) || THINGS[THINGS.length - 1];
  const n = kg / t[0];
  return { emoji: t[3], text: `That’s about ${n >= 10 ? num(n) : num(n, 1)} ${n >= 0.95 && n < 1.05 ? t[1] : t[2]}` };
}

function stats(l) {
  const lifts = index().lifts;
  const i = lifts.findIndex(x => x.id === l.id);
  const before = lifts.slice(0, i).reduce((a, x) => a + xpFor(x), 0);
  const gained = xpFor(l);
  const prs = prsFor(l.id);
  const muscles = {};
  for (const e of l.ex || []) { const m = exInfo(e.n).muscle; muscles[m] = (muscles[m] || 0) + e.sets.filter(isWork).length; }
  return { nth: i + 1, before, gained, after: before + gained, prs, muscles: Object.entries(muscles).sort((a, b) => b[1] - a[1]), vol: liftVolume(l), sets: liftSets(l), reps: liftReps(l), min: liftMinutes(l) };
}

/** Count numbers up from 0 when the sheet appears. */
function animateCounts(root) {
  const els = [...root.querySelectorAll('[data-count]')];
  const t0 = performance.now(), dur = 1100;
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    for (const el of els) { const to = +el.dataset.count, dec = +el.dataset.dec || 0; el.textContent = num(to * e, dec); }
    if (k < 1) (document.hidden ? setTimeout : requestAnimationFrame)(step, 16);
  };
  step();
}

export function openRecap(id, { fresh = false } = {}) {
  const l = get('lifts', id); if (!l) return;
  const u = U(), wu = wUnit(u);
  const st = stats(l);
  const lvB = levelOf(st.before), lvA = levelOf(st.after);
  const pctB = (st.before - xpAt(lvA)) / (xpAt(lvA + 1) - xpAt(lvA)) * 100, pctA = (st.after - xpAt(lvA)) / (xpAt(lvA + 1) - xpAt(lvA)) * 100;
  const volU = u === 'metric' ? st.vol : st.vol * 2.20462;
  const fact = funFact(st.vol);
  const s = sheet(sh => `<div class="recap">
    <button class="icon-btn recap-x" aria-label="Close" data-a="${A(() => sh.close())}">${icon('x')}</button>
    <div class="recap-hero">
      <div class="recap-trophy">${st.prs.length ? '🏆' : '💪'}</div>
      <div class="recap-kicker">Workout #${st.nth} complete</div>
      <h2>${esc(l.title || 'Workout')}</h2>
      <div class="muted small">${prettyDate(l.date, { full: true })}</div>
    </div>
    <div class="recap-grid">
      <div class="rstat" style="--d:0"><span>Volume</span><b><i data-count="${Math.round(volU)}">0</i><small> ${wu}</small></b></div>
      <div class="rstat" style="--d:1"><span>Sets</span><b><i data-count="${st.sets}">0</i></b></div>
      <div class="rstat" style="--d:2"><span>Reps</span><b><i data-count="${st.reps}">0</i></b></div>
      <div class="rstat" style="--d:3"><span>Time</span><b><i data-count="${st.min}">0</i><small> min</small></b></div>
    </div>
    <div class="recap-fun" style="--d:4">${fact.emoji} ${esc(fact.text)} lifted!</div>
    <div class="recap-xp" style="--d:5">
      <div class="row between"><b>Level ${lvA} · ${titleOf(lvA)}</b><span class="xp-gain">+${st.gained} XP</span></div>
      <div class="xp-bar"><div style="--from:${lvA > lvB ? 0 : Math.max(0, pctB)}%;--to:${Math.min(100, pctA)}%"></div></div>
      <div class="muted tiny">${num(st.after - xpAt(lvA))} / ${num(xpAt(lvA + 1) - xpAt(lvA))} XP to level ${lvA + 1}</div>
      ${lvA > lvB ? `<div class="level-up">⬆️ Level up! You reached <b>level ${lvA}</b>${titleOf(lvA) !== titleOf(lvB) ? ` and the rank of <b>${titleOf(lvA)}</b>` : ''}</div>` : ''}
    </div>
    ${st.prs.length ? `<div class="recap-prs"><div class="section-label">${icon('medal', 14)} ${st.prs.length} personal record${st.prs.length === 1 ? '' : 's'}</div>
      ${st.prs.map((p, i) => `<div class="rpr" style="--d:${6 + i}"><span class="rpr-medal">🥇</span><span class="grow"><b>${esc(p.ex)}</b><div class="tiny muted">${esc(p.kind)}</div></span><b>${p.kind === 'Most reps' ? p.v : p.kind === 'Longest time' ? p.v + 's' : fmtLoad(p.v) + ' ' + wu}</b></div>`).join('')}</div>` : ''}
    <div class="section-label">Muscles worked</div>
    <div class="chip-row">${st.muscles.map(([m, n]) => `<span class="chip mini"><i class="zdot" style="background:${muscleColor(m)}"></i> ${esc(m)} · ${n}</span>`).join('')}</div>
    <div class="recap-actions">
      <button class="btn block" data-a="${A(() => shareRecap(l))}">${icon('upload', 16)} Share recap</button>
      <button class="btn ghost block" data-a="${A(() => sh.close())}">Done</button>
    </div></div>`, { full: true });
  requestAnimationFrame(() => animateCounts(s.body));
  setTimeout(() => animateCounts(s.body), 50);
  if (fresh) setTimeout(() => { if (st.prs.length || lvA > lvB) { sound('pr'); buzz('heavy'); } }, 650);
}

// ---------- shareable image ----------
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fit(g, text, max) { let t = String(text); while (g.measureText(t).width > max && t.length > 3) t = t.slice(0, -2) + '…'; return t; }

export async function recapImage(l) {
  const u = U(), wu = wUnit(u), st = stats(l), lv = levelOf(st.after);
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const font = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif`;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#111114'); bg.addColorStop(1, '#000'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.85, 120, 10, W * 0.85, 120, 600); glow.addColorStop(0, st.prs.length ? 'rgba(255,214,10,.28)' : 'rgba(10,132,255,.25)'); glow.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
  // header
  g.fillStyle = '#fff'; g.font = font(800, 34); g.fillText('PROFACTOR', 72, 100);
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = font(600, 30); g.textAlign = 'right'; g.fillText(prettyDate(l.date, { full: true }), W - 72, 100); g.textAlign = 'left';
  g.font = '96px serif'; g.fillText(st.prs.length ? '🏆' : '💪', 64, 225);
  g.fillStyle = 'rgba(255,255,255,.6)'; g.font = font(700, 32); g.fillText(`WORKOUT #${st.nth}`, 72, 278);
  g.fillStyle = '#fff'; g.font = font(900, 76); g.fillText(fit(g, l.title || 'Workout', W - 144), 72, 356);
  // stats
  const vol = u === 'metric' ? st.vol : st.vol * 2.20462;
  const tiles = [['VOLUME', `${num(vol)}`, wu], ['SETS', `${st.sets}`, ''], ['REPS', `${st.reps}`, ''], ['TIME', `${st.min || '–'}`, st.min ? 'min' : '']];
  tiles.forEach(([k, v, unit], i) => {
    const x = 72 + (i % 2) * 476, y = 396 + Math.floor(i / 2) * 156;
    roundRect(g, x, y, 460, 140, 32); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = font(700, 26); g.fillText(k, x + 34, y + 46);
    g.fillStyle = '#fff'; g.font = font(900, 60); g.fillText(v, x + 34, y + 112);
    if (unit) { const vw = g.measureText(v).width; g.fillStyle = 'rgba(255,255,255,.6)'; g.font = font(700, 30); g.fillText(unit, x + 44 + vw, y + 112); }
  });
  let y = 748;
  // PRs or top exercises
  const rows = st.prs.length ? st.prs.slice(0, 4).map(p => ['🥇', p.ex, `${p.kind === 'Most reps' ? p.v + ' reps' : p.kind === 'Longest time' ? p.v + 's' : fmtLoad(p.v) + ' ' + wu}`, p.kind])
    : (l.ex || []).slice(0, 4).map(e => { const w = e.sets.filter(isWork); const b = w.reduce((m, s) => (e1rm(s.w, s.r) > e1rm(m?.w, m?.r) ? s : m), w[0]); return ['•', e.n, b ? setText(b, exInfo(e.n).type, u) : '', `${w.length} sets`]; });
  g.fillStyle = st.prs.length ? '#ffd60a' : 'rgba(255,255,255,.6)'; g.font = font(800, 30);
  g.fillText(st.prs.length ? `${st.prs.length} PERSONAL RECORD${st.prs.length === 1 ? '' : 'S'}` : 'TOP EXERCISES', 72, y); y += 30;
  for (const [ic, name, val, sub] of rows) {
    roundRect(g, 72, y, W - 144, 88, 24); g.fillStyle = st.prs.length ? 'rgba(255,214,10,.10)' : 'rgba(255,255,255,.05)'; g.fill();
    g.font = st.prs.length ? '44px serif' : font(900, 40); g.fillStyle = '#fff'; g.fillText(ic, 100, y + 60);
    g.font = font(700, 34); g.fillText(fit(g, name, 560), 170, y + 46);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = font(600, 24); g.fillText(sub, 170, y + 76);
    g.fillStyle = '#fff'; g.font = font(800, 36); g.textAlign = 'right'; g.fillText(val, W - 104, y + 58); g.textAlign = 'left';
    y += 100;
  }
  // level + footer
  const fy = H - 128;
  g.fillStyle = 'rgba(255,255,255,.7)'; g.font = font(700, 30); g.fillText(`Level ${lv} · ${titleOf(lv)}  ·  +${st.gained} XP`, 72, fy);
  roundRect(g, 72, fy + 24, W - 144, 16, 8); g.fillStyle = 'rgba(255,255,255,.12)'; g.fill();
  const pct = Math.min(1, (st.after - xpAt(lv)) / (xpAt(lv + 1) - xpAt(lv)));
  roundRect(g, 72, fy + 24, Math.max(16, (W - 144) * pct), 16, 8); const xg = g.createLinearGradient(72, 0, W - 72, 0); xg.addColorStop(0, '#30d158'); xg.addColorStop(1, '#ffd60a'); g.fillStyle = xg; g.fill();
  const user = getAuth()?.user;
  g.fillStyle = 'rgba(255,255,255,.45)'; g.font = font(600, 26); g.fillText(funFact(st.vol).text + ' lifted', 72, fy + 82);
  if (user) { g.textAlign = 'right'; g.fillText('@' + user.username, W - 72, fy + 82); g.textAlign = 'left'; }
  return new Promise(res => c.toBlob(res, 'image/png'));
}

export async function shareRecap(l) {
  try {
    const blob = await recapImage(l);
    const file = new File([blob], `profactor-${l.date}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: l.title || 'Workout' }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('Image saved');
  } catch (e) { if (e?.name !== 'AbortError') toast('Could not share: ' + (e?.message || e)); }
}
