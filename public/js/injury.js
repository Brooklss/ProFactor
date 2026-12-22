// Injury mode, the model: which exercises load a sore area, what to do instead, how light to go, and how to build back up.
// Pure functions (no app state). It never diagnoses anything: it only works from the movements the user says hurt.
// Rating pain 0–10 and training on while it stays low follows the pain-monitoring idea (Silbernagel 2007, PMID 17307888).
// The cut-offs, the lighter weights and the ramp back are our own cautious numbers, not taken from a study.
import { profileOf } from './estimate.js';
export const kindOf = info => profileOf(info)?.f;

/** Movements, in the words people use for what hurts. */
export const MOVES = {
  overhead: 'Pressing overhead', press: 'Bench and push-ups', stretch: 'Flyes and dips', raise: 'Side and front raises', pull: 'Rows and pulldowns', hang: 'Pull-ups and hanging',
  curl: 'Curls', extend: 'Triceps work', grip: 'Heavy gripping', wrist: 'Weight on bent wrists', shrug: 'Shrugs', hinge: 'Deadlifts and bending over', spine: 'Weight on your back',
  squat: 'Squats and leg press', lunge: 'Lunges and step-ups', legext: 'Leg extensions', legcurl: 'Leg curls', hip: 'Hip thrusts', hipout: 'Inner and outer thigh', calf: 'Calf raises',
  core: 'Crunches and twisting', jump: 'Running and jumping',
};
/** Sore areas and the movements that load each one. sided: ask left / right. */
export const AREAS = {
  neck: { label: 'Neck', moves: ['shrug', 'overhead', 'spine', 'pull'] },
  shoulder: { label: 'Shoulder', sided: true, moves: ['overhead', 'press', 'stretch', 'raise', 'pull', 'hang'] },
  elbow: { label: 'Elbow', sided: true, moves: ['curl', 'extend', 'press', 'pull', 'hang', 'grip'] },
  wrist: { label: 'Wrist or hand', sided: true, moves: ['wrist', 'grip', 'press', 'curl', 'hang'] },
  chest: { label: 'Chest or ribs', moves: ['press', 'stretch', 'core', 'overhead'] },
  upperback: { label: 'Upper back', moves: ['pull', 'hang', 'hinge', 'shrug', 'spine'] },
  lowback: { label: 'Lower back', moves: ['hinge', 'spine', 'squat', 'lunge', 'core'] },
  hip: { label: 'Hip or groin', sided: true, moves: ['squat', 'lunge', 'hinge', 'hip', 'hipout', 'jump'] },
  thigh: { label: 'Thigh', sided: true, moves: ['squat', 'lunge', 'legext', 'hinge', 'legcurl', 'jump'] },
  knee: { label: 'Knee', sided: true, moves: ['squat', 'lunge', 'legext', 'legcurl', 'jump'] },
  calf: { label: 'Calf or Achilles', sided: true, moves: ['calf', 'jump', 'lunge'] },
  ankle: { label: 'Ankle or foot', sided: true, moves: ['jump', 'calf', 'lunge', 'squat'] },
};
/** light: share of your usual weight for a lift that hurts, while it heals. */
export const SEVERITY = {
  mild: { label: 'Mild', desc: 'I notice it, but I can train', light: 0.7 },
  moderate: { label: 'Moderate', desc: 'Some lifts really hurt', light: 0.5 },
  severe: { label: 'Severe', desc: 'Even daily things hurt', light: 0.4 },
};
export const injuryName = i => { const a = AREAS[i.area]; return `${a?.sided && i.side && i.side !== 'both' ? i.side + ' ' : ''}${(a?.label || 'injury').toLowerCase()}`; };

// ---------- which movements an exercise uses ----------
const FAMILY = {
  press: ['press'], fly: ['stretch'], ohp: ['overhead'], delt: ['raise'], rear: ['pull'], row: ['pull'], lat: ['pull'], trap: ['shrug', 'grip'], bi: ['curl'], fore: ['grip', 'wrist'], tri: ['extend'],
  squat: ['squat'], lunge: ['lunge'], quad: ['legext'], hinge: ['hinge', 'grip'], ham: ['legcurl'], glute: ['hip'], hip: ['hipout'], calf: ['calf'], oly: ['overhead', 'hinge', 'spine', 'squat', 'grip', 'wrist', 'jump'],
};
const EXTRA = [ // anything the name gives away on top of the family
  [/push[- ]?ups?\b/i, ['press', 'wrist']], [/\bdips?\b/i, ['press', 'stretch', 'extend']], [/handstand/i, ['overhead', 'wrist']], [/burpee/i, ['jump', 'press', 'wrist']],
  [/pull[- ]?ups?\b|chin[- ]?ups?\b|muscle[- ]?up|rope climb|hanging|dead ?hang|toes to bar/i, ['pull', 'hang', 'grip']], [/hanging|leg raise|knee raise/i, ['core']], [/inverted row|body ?weight.*row/i, ['pull', 'grip']],
  [/muscle[- ]?up|close[- ]?grip bench|jm press|diamond/i, ['press', 'extend']], [/overhead (tri|cable tri|ext)|overhead.*tricep/i, ['overhead', 'extend']], [/pull[- ]?over/i, ['stretch', 'overhead']], [/y raise|lu raise|cuban/i, ['raise', 'overhead']],
  [/bent[- ]?over|pendlay|t-?bar|meadows|long bar row/i, ['hinge', 'grip']], [/kroc|dumbbell row|farmer|carry|yoke|sandbag|plate pinch|wrist roller/i, ['grip']],
  [/(barbell|smith|bar|box|pause|safety|speed|olympic|stance).*squat|squat.*(barbell|smith|bar)|hack squat|pendulum|good ?morning|yoke|carry|farmer|thruster/i, ['spine']],
  [/front.*squat|zercher|thruster/i, ['squat', 'spine', 'wrist']], [/overhead squat/i, ['overhead', 'spine', 'wrist']], [/external rot|internal rot|rotator/i, ['raise']], [/barbell.*(lunge|step|split)/i, ['spine']], [/overhead press|military|push press|standing.*press/i, ['spine']],
  [/squat|pistol|sissy|cossack|reverse nordic|wall sit/i, ['squat']], [/sissy|reverse nordic/i, ['legext']], [/lunge|step[- ]?up|split squat|stair|sled/i, ['lunge']],
  [/^(?!.*reverse).*nordic|glute[- ]?ham/i, ['legcurl', 'hinge']], [/back ext|hyperext|swing|jefferson|tire flip|atlas|stone|rowing machine|ski erg|pull[- ]?through/i, ['hinge']],
  [/tire flip|atlas|stone|sandbag/i, ['squat', 'spine', 'grip']], [/glute bridge|frog pump|kick ?back.*(leg|glute)|cable kick ?back/i, ['hip']], [/copenhagen/i, ['core', 'hipout']],
  [/calf|tibialis|calves/i, ['calf']], [/crunch|plank|ab wheel|roll[- ]?out|twist|woodchop|chop|pallof|sit[- ]?up|dragon flag|l-?sit|hollow|dead bug|side bend|get[- ]?up|slam/i, ['core']],
  [/ab wheel|roll[- ]?out|get[- ]?up|slam/i, ['overhead']], [/neck/i, ['shrug']], [/\brun|jog|sprint|jump|skipping|\bhik/i, ['jump']], [/battle rope/i, ['raise', 'grip']], [/rowing machine|ski erg|band pull/i, ['pull']],
];
const BY_MUSCLE = {
  Chest: ['press'], Back: ['pull'], Shoulders: ['overhead', 'raise'], Biceps: ['curl'], Triceps: ['extend'], Quads: ['squat'], Hamstrings: ['hinge', 'legcurl'], Glutes: ['hip'], Calves: ['calf'], Abs: ['core'],
  Traps: ['shrug'], Forearms: ['grip', 'wrist'], 'Full body': ['hinge', 'squat', 'overhead', 'spine', 'jump'],
};
/** Movements an exercise loads. info: { name, muscle, equip }. */
export function movesOf(info) {
  const n = info.name || '';
  if (/landmine/i.test(n) && /press|jammer/i.test(n)) return new Set(['press']); // the angled press, kinder than straight overhead
  const p = profileOf({ ...info, equip: info.equip === 'Bodyweight' ? 'Other' : info.equip });
  const out = new Set(p ? FAMILY[p.f] : []);
  for (const [re, ms] of EXTRA) if (re.test(n)) ms.forEach(m => out.add(m));
  const free = info.equip === 'Barbell' || info.equip === 'Dumbbell' || info.equip === 'Kettlebell';
  if (free && (p?.f === 'row' || (p?.f === 'lunge' && info.equip !== 'Barbell'))) out.add('grip');
  if (!out.size) (BY_MUSCLE[info.muscle] || []).forEach(m => out.add(m));
  return out;
}
/**
 * How an exercise sits with a list of injuries.
 * 'avoid': it uses a movement the user marked as painful (every movement of the area when severe). 'watch': it loads the area another way.
 */
export function riskOf(info, injuries) {
  let watch = null;
  if (!injuries.length) return null;
  const ms = movesOf(info);
  for (const inj of injuries) {
    const area = AREAS[inj.area]; if (!area) continue;
    const hurts = inj.sev === 'severe' ? area.moves : inj.moves || [];
    const hit = hurts.filter(m => ms.has(m));
    if (hit.length) return { level: 'avoid', inj, moves: hit };
    if (!watch && area.moves.some(m => ms.has(m))) watch = { level: 'watch', inj, moves: [] };
  }
  return watch;
}

// ---------- swaps ----------
const NEARBY = { Quads: ['Glutes', 'Hamstrings'], Glutes: ['Hamstrings', 'Quads'], Hamstrings: ['Glutes', 'Quads'], Chest: ['Triceps', 'Shoulders'], Shoulders: ['Chest', 'Triceps'], Triceps: ['Chest'], Biceps: ['Back'], Back: ['Biceps'], Traps: ['Back'], 'Full body': ['Back', 'Quads', 'Chest'] };
/**
 * Exercises that train the same muscle without a movement that hurts, best first.
 * library: exercise infos in order of how common they are. used: names (lower case) already in the workout, kinds: their lift families. done: Map(name lower case -> times done).
 */
export function swapsFor(info, injuries, library, { used = new Set(), kinds = new Set(), done = new Map(), max = 6 } = {}) {
  const from = profileOf(info)?.f, near = NEARBY[info.muscle] || [], weighted = info.type !== 'dur' && info.type !== 'car';
  const out = [];
  library.forEach((e, i) => {
    const key = e.name.toLowerCase();
    if (key === info.name.toLowerCase() || used.has(key) || /assist/i.test(e.name)) return;
    if (weighted ? e.type !== 'wr' && e.type !== 'bw' : e.type !== info.type) return;
    const same = e.muscle === info.muscle, close = near.includes(e.muscle);
    if (!same && !close) return;
    if (!same && info.muscle === 'Biceps' && e.name === 'Back Extension') return;
    const f = profileOf(e)?.f;
    if ((f === 'hip') !== (from === 'hip') || f === 'oly') return; // the thigh machines only stand in for each other
    const risk = riskOf(e, injuries);
    if (risk?.level === 'avoid') return;
    let s = same ? 3 : 0;
    if (!risk) s += 2.5;
    if (f && f === from) s += 1.5;
    if (kinds.has(f) && f !== from) s -= 3; // the workout already has one of these
    if (e.equip === 'Machine' || e.equip === 'Cable') s += 1; // steadier, easy to load light
    if (e.type === 'bw') s -= 1;
    const ms = movesOf(e);
    if (ms.has('spine') || (ms.has('hinge') && from !== 'hinge')) s -= risk ? 4 : 2; // heavy on the back: not what you reach for when something hurts
    const n = done.get(key) || 0;
    if (n) s += 1 + Math.min(1, n / 10);
    s -= i > 95 ? 3 : i / 100; // rare lifts last
    out.push({ name: e.name, s, risk });
  });
  return out.sort((a, b) => b.s - a.s).slice(0, max);
}

// ---------- how light, and the way back ----------
/** What a 0–10 pain score means for the next set. */
export function painAdvice(p, before = null) {
  if (p >= 6) return { tone: 'stop', msg: 'Stop this exercise for today.' };
  if (before != null && p >= 3 && p - before >= 2) return { tone: 'ease', msg: `Up from ${before}. Go lighter for the next set, and stop if it climbs again.` };
  if (p >= 4) return { tone: 'ease', msg: 'Go lighter or slower for the next set. Stop if it climbs.' };
  return { tone: 'ok', msg: 'Low enough to carry on. It should settle again by tomorrow.' };
}
/**
 * Weight for a lift that hurts, while it heals: a share of the weight before the injury, then guided by the last session's pain.
 * base: weight before (kg). last: { w, pain, full } from the latest session since the injury, or null.
 */
export function lightLoad({ base, last, sev, step }) {
  const start = base * (SEVERITY[sev]?.light || 0.5);
  if (!last || !(last.w > 0)) return Math.min(base, start);
  if (last.pain >= 6) return Math.min(base, last.w * 0.7);
  if (last.pain >= 4) return Math.min(base, last.w * 0.85);
  if (last.pain != null && last.pain <= 2 && last.full) return Math.min(base, last.w + step);
  return Math.min(base, last.w);
}
/** Weekly steps back to full weight (share of the weight before): longer for a longer or worse injury. */
export function easeSteps(days, sev) {
  if (sev === 'severe' || days >= 28) return [0.5, 0.65, 0.8, 0.9];
  if (sev === 'moderate' || days >= 14) return [0.6, 0.75, 0.9];
  return [0.8, 0.9];
}
/**
 * Which step a lift is on. sessions since healing: [{ day, pain }] with day = days since healing, oldest first. now: today, same scale.
 * One step up about a week after a low-pain session at the current step; a painful session goes one step back.
 */
export function easeStage(sessions, now) {
  let stage = 0, from = null;
  for (const s of sessions) {
    if (from != null && s.day - from >= 6) { stage++; from = null; }
    if (s.pain >= 4) { stage = Math.max(0, stage - 1); from = null; } else if (from == null) from = s.day;
  }
  return from != null && now - from >= 6 ? stage + 1 : stage;
}

// ---------- streak ----------
/** Weeks trained in a row up to this week. paused(week): an injury covers that week, so a gap there doesn't break the run (and doesn't count). */
export function weeksInRow(have, thisWeek, back, paused = () => false) {
  if (!have.size) return 0;
  const first = [...have].sort()[0];
  let w = thisWeek, n = 0;
  if (!have.has(w)) w = back(w);
  while (w >= first && (have.has(w) || paused(w))) { if (have.has(w)) n++; w = back(w); }
  return n;
}
/** Is any day of the week starting `week` inside an injury? (dates as YYYY-MM-DD) */
export const weekPaused = (injuries, week, weekEnd, today) => injuries.some(i => i.start <= weekEnd && (i.end || today) >= week);
