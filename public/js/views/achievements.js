// Badges computed from your data (no extra storage).
import { S, list } from '../store.js';
import { A, sheet, sheetHead } from '../ui.js';
import { esc, today, addDays, dateRange, sum } from '../util.js';
import { isLogged, firstDataDate, dayTotals, targetsOn, weightMap, trendOn, waterOn } from '../calc.js';

function maxRun(days, pred) { let best = 0, cur = 0; for (const d of days) { if (pred(d)) { cur++; best = Math.max(best, cur); } else cur = 0; } return best; }

export function computeBadges() {
  const days = dateRange(firstDataDate(), today());
  const streak = maxRun(days, isLogged);
  const entries = list('entries').length;
  const weighs = Object.keys(weightMap()).length;
  const ws = list('workouts');
  const hiit = ws.filter(w => w.kind === 'hiit').length;
  const cardioH = sum(ws.map(w => w.minutes || 0)) / 60;
  const tests = list('vo2tests').sort((a, b) => (a.date < b.date ? -1 : 1));
  const vo2Gain = tests.length > 1 ? tests.at(-1).vo2 - tests[0].vo2 : 0;
  const pRun = maxRun(days, d => isLogged(d) && dayTotals(d).p >= targetsOn(d).p * 0.95);
  const wRun = maxRun(days, d => waterOn(d) >= (S().settings.waterGoalMl || 2500));
  const wm = weightMap(); const wd = Object.keys(wm).sort();
  const lostPct = wd.length > 1 ? (trendOn(wd[0]) - trendOn(today())) / trendOn(wd[0]) * 100 : 0;
  const B = (id, emoji, name, desc, got, prog) => ({ id, emoji, name, desc, got, prog });
  return [
    B('first', '🍽️', 'First bite', 'Log your first food', entries > 0),
    B('s3', '🔥', 'Warming up', '3-day logging streak', streak >= 3, `${Math.min(streak, 3)}/3`),
    B('s7', '📆', 'One full week', '7-day logging streak', streak >= 7, `${Math.min(streak, 7)}/7`),
    B('s30', '🏅', 'Habit formed', '30-day logging streak', streak >= 30, `${Math.min(streak, 30)}/30`),
    B('s100', '💯', 'Centurion', '100-day logging streak', streak >= 100, `${Math.min(streak, 100)}/100`),
    B('e500', '📒', 'Meticulous', 'Log 500 foods', entries >= 500, `${Math.min(entries, 500)}/500`),
    B('w1', '⚖️', 'Baseline', 'First weigh-in', weighs > 0),
    B('w30', '📉', 'Data driven', '30 weigh-ins', weighs >= 30, `${Math.min(weighs, 30)}/30`),
    B('p7', '🥩', 'Protein pro', 'Hit protein 7 days in a row', pRun >= 7, `${Math.min(pRun, 7)}/7`),
    B('h7', '💧', 'Hydrated', 'Water goal 7 days in a row', wRun >= 7, `${Math.min(wRun, 7)}/7`),
    B('r1', '👩‍🍳', 'Home chef', 'Create a recipe', list('recipes').length > 0),
    B('hiit1', '⚡', 'Into the red', 'Finish a HIIT session', hiit >= 1),
    B('hiit20', '🫀', 'Engine builder', '20 HIIT sessions', hiit >= 20, `${Math.min(hiit, 20)}/20`),
    B('c25', '⏱️', 'Long haul', '25 hours of cardio', cardioH >= 25, `${Math.floor(Math.min(cardioH, 25))}/25`),
    B('vo2', '🫁', 'Bigger engine', 'Raise VO2 max by 3+', vo2Gain >= 3, tests.length > 1 ? `+${vo2Gain.toFixed(1)}/3` : ''),
    B('lose5', '🎯', 'Five percent', 'Trend weight down 5%', lostPct >= 5, `${Math.max(0, lostPct).toFixed(1)}/5%`),
  ];
}

export function achievementsHTML(compact = false) {
  const b = computeBadges();
  const got = b.filter(x => x.got);
  if (compact) {
    return `<div class="card" data-a="${A(openBadges)}"><div class="row between"><h3>Badges</h3><span class="muted small">${got.length}/${b.length}</span></div>
      <div class="badge-row">${b.slice(0, 16).map(x => `<span class="badge ${x.got ? '' : 'locked'}" title="${esc(x.name)}">${x.emoji}</span>`).join('')}</div></div>`;
  }
  return '';
}
function openBadges() {
  const b = computeBadges();
  sheet(sh => `${sheetHead('Badges', sh)}<div class="pad">${b.map(x => `<div class="list-row ${x.got ? '' : 'locked-row'}"><span class="badge big ${x.got ? '' : 'locked'}">${x.emoji}</span><div class="grow"><b>${esc(x.name)}</b><div class="muted small">${esc(x.desc)}</div></div><span class="muted small">${x.got ? '✓' : esc(x.prog || '')}</span></div>`).join('')}</div>`, { full: true });
}
