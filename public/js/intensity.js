// Drop sets and partials: how much each counts for, which lifts suit them, and what to do with them next time.
// Pure functions (no app state). A set is { w (kg), r, t, p }:
//   t: 'n' normal, 'w' warm-up, 'd' drop (a lighter set straight after the last one), 'f' failure
//   r: full reps. p: partials, the short reps done in the stretched half after the last full rep. "10 + 4" is { r: 10, p: 4 }
// One rule for partials: each counts as half a rep, because it covers about half the distance. A set with them is still one set,
// and only full reps count for records and estimated maxes.
// What the numbers rest on:
//   drop-set workouts grew as much as normal ones in a half to a third of the time (Sødal 2023, PMID 37523092); in Fink 2018 (PMID 28474868) one set
//   with three drops matched three normal sets. Half a set per drop is our own careful reading of that
//   partials in the stretch grew as much muscle as full reps in trained lifters (Wolf 2025, PMID 39959841), and adding them after failure grew
//   calves 9.6% against 6.7% in untrained men (Larsen 2025, PMC11847862). That makes them worth doing, not worth extra sets
import { profileOf } from './estimate.js';

export const DROP_VALUE = 0.5, PARTIAL_REP = 0.5;
/** Hard sets one logged set is worth. */
export const setValue = s => (s.t === 'w' ? 0 : s.t === 'd' ? DROP_VALUE : 1);
/** Hard sets in a list of sets, to one decimal. */
export const hardSets = sets => Math.round((sets || []).reduce((a, s) => a + setValue(s), 0) * 10) / 10;
/** Show hard sets the way people count them: whole or half. */
export const fmtSets = n => String(Math.round(n * 2) / 2);
/** Reps in a set: full ones, plus half a rep for each partial. */
export const repsOf = s => (s.r || 0) + PARTIAL_REP * (s.p || 0);
/** Weight moved in a set (kg). */
export const setLoad = s => (s.w > 0 ? s.w * repsOf(s) : 0);
/** A set with no full reps at all, only partials. */
export const partialsOnly = s => s.p > 0 && !(s.r > 0);
/** There used to be a second kind, a set type for "lengthened partials". The same set, written the one way: no full reps, and that many partials. */
export const oldPartials = s => (s.t === 'l' ? { ...s, t: 'n', r: 0, p: (s.r || 0) + (s.p || 0) } : s);

/** Weight for a drop: about 20% lighter (studies use 20 to 25%), on a step the equipment has. Null when there is nothing lighter. */
export function dropWeight(w, step) {
  if (!(w > step * 1.001)) return null;
  const d = Math.min(Math.round(w * 0.8 / step), Math.ceil(w / step - 1.001)) * step;
  return d > 0 ? d : null;
}

/** Was the set at i pushed past failure (partials after it, or a drop straight after it)? */
export const isPushed = (sets, i) => sets[i].t !== 'w' && sets[i].t !== 'd' && (sets[i].p > 0 || sets[i + 1]?.t === 'd');
export const pushedCount = sets => (sets || []).filter((_, i) => isPushed(sets, i)).length;
/**
 * Sets that show real strength that day: full reps, not a drop, and not done tired after an earlier set was pushed past failure.
 * Used to decide when to add weight, so a drop on set 1 doesn't make sets 2 and 3 look like a bad day.
 */
export function freshSets(sets) {
  const out = [];
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];
    if (s.t === 'w' || s.t === 'd' || partialsOnly(s)) continue;
    out.push(s);
    if (isPushed(sets, i)) break;
  }
  return out;
}

/** Lines up today's sets with the last session's: normal sets with normal sets, drops with the same set's drops. */
export function matchPrev(sets, last = []) {
  const roles = list => {
    let n = 0, w = 0, d = 0;
    return list.map(s => {
      const k = s.t === 'w' ? `w${w++}` : s.t === 'd' ? `d${n}.${d++}` : `n${n++}`;
      if (s.t !== 'd') d = 0;
      return k;
    });
  };
  const find = new Map();
  roles(last).forEach((k, i) => find.set(k, last[i]));
  // drops are matched by the working set they follow; if that set had none last time, use the last drops of that session
  const lastDrops = last.filter(s => s.t === 'd').slice(-3);
  let dn = 0;
  return roles(sets).map((k, i) => {
    dn = sets[i].t === 'd' ? dn + 1 : 0;
    return find.get(k) || (k[0] === 'd' ? lastDrops[dn - 1] : null) || null;
  });
}

const main = s => s.t !== 'w' && s.t !== 'd';
/**
 * A target for each of today's sets, going by that same set last time: [{ w, r } | null], null for warm-ups and drops.
 * sg: from suggest(). sg.up is how many reps to add to each set (0 = match it); without it there is a new weight, the same for every set.
 * sg.goal: the reps to reach before the weight goes up. help: on an assisted machine more weight makes it easier.
 */
export function setTargets(sets, last, sg, { step, round = x => x, help = false }) {
  const same = { w: sg.w ?? null, r: sg.r ?? null }, full = (last || []).filter(s => main(s) && s.r > 0), tail = full[full.length - 1];
  const prev = matchPrev(sets, last), top = (help ? Math.min : Math.max)(...full.map(s => s.w || 0));
  return sets.map((s, i) => {
    if (!main(s)) return null;
    if (!tail) return same;
    const p = prev[i]?.r > 0 ? prev[i] : tail; // a set you didn't have last time: the same as your last one then
    const easier = p.w > 0 && (help ? p.w > top + 0.01 : p.w < top - 0.01); // a back-off set, or a lighter one on the way up
    let up = sg.up;
    if (up == null) {
      if (!easier) return same;
      if (sg.kind === 'hold' || sg.kind === 'deload') return { w: Math.min(p.w, same.w), r: same.r };
      if (sg.kind !== 'add') return same;
      up = 1; // the heavy sets get a new weight; this one is still building up
    }
    if (p !== prev[i]) up = 0;
    if (!(p.w > 0)) return { w: null, r: p.r + up };
    if (!help && sg.w > 0 && sg.w < p.w) return { w: sg.w, r: p.r + up }; // told to go lighter
    if (!sg.goal || p.r < sg.goal) return { w: p.w, r: sg.goal ? Math.min(sg.goal, p.r + up) : p.r + up };
    if (!easier || !up) return { w: p.w, r: p.r }; // already there: keep it until the other sets are too
    // the easier set is ready before the heavy ones: one step harder, with just enough reps to beat last time
    if (help) return { w: Math.max(sg.w, round(p.w - step)), r: sg.range?.lo || p.r };
    const w = Math.min(sg.w, round(p.w + step)), beat = Math.floor(30 * (p.w * (1 + p.r / 30) / w - 1) + 1e-6) + 1;
    return { w, r: Math.min(sg.goal, Math.max(sg.range?.lo || 1, beat)) };
  });
}
/** Targets in a few words: "35 kg × 7, 6, 5", or "102.5 × 11, 10 · 100 kg × 9" when the weight changes. fmt: writes a weight. */
export function targetText(targets, unit, fmt = String) {
  const groups = [];
  for (const t of targets) {
    if (!t?.r) continue;
    const g = groups[groups.length - 1];
    if (g && (g.w || 0) === (t.w || 0)) g.r.push(t.r); else groups.push({ w: t.w, r: [t.r] });
  }
  const reps = r => (new Set(r).size === 1 ? r[0] : r.join(', '));
  return groups.map((g, i) => (g.w > 0 ? `${fmt(g.w)}${groups.slice(i + 1).some(x => x.w > 0) ? '' : ` ${unit}`} × ${reps(g.r)}` : `${reps(g.r)} reps`)).join(' · ');
}

const DROP_FAMS = new Set(['press', 'ohp', 'fly', 'delt', 'rear', 'row', 'bi', 'tri', 'fore', 'trap', 'calf']);
const SAFE_BAR = new Set(['bi', 'fore', 'calf', 'trap']);
/**
 * Which way of going past failure suits a lift. Only used for suggestions: anyone can log either on anything.
 * Drops need a weight that changes fast and a safe way to fail. Partials need a lift that gets hard at the top, so the stretched half still moves
 * (rows, pulldowns, raises, curls, calves). On presses and squats you fail in the stretch, so partials there would pin you.
 */
export function suits(info) {
  const f = profileOf({ ...info, equip: info.equip === 'Bodyweight' ? 'Other' : info.equip })?.f, name = info.name || '', eq = info.equip;
  const stack = eq === 'Machine' || eq === 'Cable';
  if (/assist/i.test(name) || f === 'oly' || f === 'hinge') return { drop: false, partials: false };
  const drop = info.type === 'wr' && (stack ? !/crunch|chop|pallof|rotation/i.test(name) : eq === 'Dumbbell' ? DROP_FAMS.has(f) : (eq === 'Barbell' || eq === 'Smith') && SAFE_BAR.has(f));
  const partials = f === 'calf' || f === 'rear' || (f === 'trap' && eq !== 'Barbell') || f === 'ham' || f === 'quad'
    || (f === 'delt' && /raise/i.test(name)) || (f === 'row' && eq !== 'Barbell') || (f === 'lat' && !/pull[- ]?over/i.test(name))
    || ((f === 'fly' || f === 'tri') && stack) || (f === 'bi' && (stack || !/preacher/i.test(name)));
  return { drop: !!drop, partials: !!partials };
}

/**
 * What to do past failure on the last set next time, or null.
 * fit: from suits(). last, prev: the two latest sessions { sets, best }. top: the weight to use today (kg). step: smallest jump (kg).
 * why: a reason to start using one when last time had none: 'focus' (a muscle being specialized) or 'stuck' (few weekly sets, no progress).
 * fmt: writes a weight for the user.
 * Returns { kind: 'drop' | 'partials' | 'less', w, r, p, msg }.
 */
export function nextFinisher({ fit, last, prev = null, top, step, why = null, fmt = String }) {
  const n = last ? pushedCount(last.sets) : 0;
  if (n >= 2 && prev && last.best > 0 && prev.best > 0 && last.best < prev.best * 0.975)
    return { kind: 'less', msg: `You went past failure on ${n} sets last time and your best set dropped. Keep it to the last set, or skip it today.` };
  if (n) {
    const drops = [], sets = last.sets;
    for (let i = sets.length - 1; i >= 0 && !(drops.length && sets[i].t !== 'd'); i--) if (sets[i].t === 'd') drops.unshift(sets[i]);
    const w = drops.length ? dropWeight(top, step) : null;
    if (w) {
      const d = drops[0], more = drops.length > 1 ? ` You did ${drops.length} drops.` : '';
      const r = d.r > 0 ? (w <= d.w + 0.01 ? d.r + 1 : d.r) : null;
      return { kind: 'drop', w, r, msg: `Last time the drop was ${fmt(d.w)} × ${d.r || 0}.${more} ${r > (d.r || 0) ? 'Beat it by a rep.' : 'Match those reps with a bit more weight.'}` };
    }
    let p = 0;
    for (const s of sets) if (s.p > 0) p = s.p; // the last set that had them
    // one rule: a full rep is worth two partials, so progress comes from full reps and the partials stay the same
    if (p) return p > 8 ? { kind: 'partials', p: 8, msg: `${p} partials last time is plenty. Put the effort into one more full rep first.` } : { kind: 'partials', p, msg: `Same as last time. Go for one more full rep first: it’s worth two partials.` };
  }
  if (!why || !(fit.drop || fit.partials)) return null;
  const w = fit.drop ? dropWeight(top, step) : null;
  if (why === 'focus' && fit.partials) return { kind: 'partials', p: 4, msg: 'When full reps run out on the last set, add about 4 short ones in the stretched half.' };
  if (w) return { kind: 'drop', w, r: null, msg: why === 'stuck' ? 'Short on time? A drop counts as about half a set and takes a minute.' : 'On the last set, go to failure, drop the weight and go again without resting.' };
  return fit.partials ? { kind: 'partials', p: 4, msg: 'Short on time? Add about 4 short ones in the stretched half after your last full rep.' } : null;
}
