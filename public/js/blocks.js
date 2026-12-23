// Specialization blocks: a few weeks of extra sets for one or two lagging muscles while the rest is held.
// Pure functions (no app state). What the plan rests on:
//   more weekly sets, more growth, with smaller returns as sets go up (Pelland 2026, PMID 41343037)
//   raising sets from what you already do beats a fixed number (Scarpelli 2022, PMID 32108724), but trained men who added 30 or 60% on top of plenty
//   didn't grow more (De Souza 2025, PMID 39665246), so the jump is moderate and stops around 22
//   a third of the usual sets kept muscle size for 32 weeks in 20 to 35 year olds, not in 60 to 75 year olds (Bickel 2011, PMID 21131862). The rest gets half, or three quarters from 60
// The exact ramps are our own.
export const FOCUS_MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs', 'Traps', 'Forearms'];
export const LENGTHS = [4, 6, 8];
export const MAX_FOCUS = 2;
const TOP = 22;

/** Weekly sets for a focus muscle: one number per week, then the easy week. base: hard sets a week before the block. */
export function ramp(base, weeks) {
  const peak = Math.max(Math.round(base), Math.min(TOP, Math.round(Math.max(base * 1.5, base + 4, 10))));
  const start = Math.min(peak, Math.round(Math.max(base * 1.2, base + 2, Math.min(base + 4, 8))));
  const out = Array.from({ length: weeks }, (_, i) => Math.round(start + (peak - start) * Math.min(1, i / Math.max(1, weeks - 2))));
  return [...out, Math.max(2, Math.round(peak / 2))];
}
/** Share of the usual sets for muscles that are only being held. */
export const holdShare = age => (age >= 60 ? 0.75 : 0.5);
/** Sets of one exercise while its muscle is held: half (or three quarters), but at least 2 when there were 2 or more. */
export const holdSets = (n, share) => Math.min(n, Math.max(Math.min(n, 2), Math.round(n * share)));

/** Where a block is on a day. days: whole days since it started. Week weeks+1 is the easy week; after it the block is over. */
export function blockWeek(days, weeks) {
  const week = Math.floor(days / 7) + 1;
  return { week, easy: week === weeks + 1, over: week > weeks + 1, dayOfWeek: days % 7 };
}

/**
 * Sets for a focus muscle in today's workout.
 * target: this week's sets. done: already done this week. planned: sets the workout has. later: sets this muscle has in the workouts still to come this week.
 * Never fewer than planned, and never more than 12 in one day, where extra sets stop paying off.
 */
export function setsToday({ target, done, planned, later = 0 }) {
  const left = target - done;
  if (left <= planned) return planned;
  const share = planned / Math.max(1, planned + later);
  return Math.max(planned, Math.min(12, Math.ceil(left * share - 0.25)));
}

/**
 * Turn a planned workout into its version for this block.
 * ex: [{ n, muscle, sets: number, locked }]. locked: a program's fixed sets or a lift held back by an injury, left alone.
 * focus: { muscle: { target, done, later } }. share: how much the rest keeps (1 = as usual). easy: the easy week.
 * Returns [{ n, sets, d }] in the same order, with d = change in sets.
 */
export function blockSets(ex, { focus, share = 0.5, easy = false }) {
  const out = ex.map(e => {
    if (e.locked || e.muscle === 'Cardio') return { n: e.n, sets: e.sets };
    if (focus[e.muscle]) return { n: e.n, sets: easy ? Math.max(1, Math.ceil(e.sets / 2)) : e.sets };
    return { n: e.n, sets: e.muscle === 'Full body' ? e.sets : holdSets(e.sets, share) };
  });
  if (!easy) for (const [m, f] of Object.entries(focus)) {
    const at = ex.map((e, i) => i).filter(i => ex[i].muscle === m && !ex[i].locked);
    if (!at.length) continue;
    const planned = ex.filter(e => e.muscle === m).reduce((a, e) => a + e.sets, 0);
    let add = setsToday({ ...f, planned }) - planned;
    // hand them out one at a time to the exercise with the fewest sets; more than 5 of one exercise gets stale
    while (add > 0) {
      const i = at.filter(k => out[k].sets < Math.max(5, ex[k].sets)).sort((a, b) => out[a].sets - out[b].sets || b - a)[0];
      if (i == null) break;
      out[i].sets++; add--;
    }
  }
  return out.map((o, i) => ({ ...o, d: o.sets - ex[i].sets }));
}

/**
 * How far behind each muscle looks, from the log. stats: { muscle: { sets, ratio, far, trend } }
 *   sets: hard sets a week. ratio: strength against what the other lifts predict (1 = in line). far: only loosely related lifts to go by. trend: change in est. max over 12 weeks (%).
 * Returns [{ m, score, why: [] }], most behind first. It's a hint: the mirror knows better.
 */
const LOW_SETS = new Set(['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Calves']); // the others get plenty from compound lifts
export function lagging(stats) {
  const trends = Object.values(stats).map(s => s.trend).filter(t => t != null).sort((a, b) => a - b);
  const mid = trends.length >= 3 ? trends[Math.floor(trends.length / 2)] : null;
  return Object.entries(stats).map(([m, s]) => {
    let score = 0; const why = [];
    const line = s.far ? 0.8 : 0.88;
    if (s.ratio != null && s.ratio < line) { score += Math.min(2, 0.8 + (line - s.ratio) * 6); why.push(`about ${Math.round((1 - s.ratio) * 100)}% weaker than your other lifts suggest`); }
    if (mid != null && s.trend != null && s.trend < mid - 4) { score += Math.min(1, (mid - s.trend) / 12); why.push('getting stronger slower than the rest'); }
    if (LOW_SETS.has(m) && s.sets < 8) { score += (8 - s.sets) / 8; why.push(s.sets < 0.5 ? 'no direct sets lately' : 'few sets a week'); }
    return { m, score: Math.round(score * 100) / 100, why };
  }).sort((a, b) => b.score - a.score || FOCUS_MUSCLES.indexOf(a.m) - FOCUS_MUSCLES.indexOf(b.m));
}
