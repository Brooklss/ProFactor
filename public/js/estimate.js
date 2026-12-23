// Starting weights for exercises you have never done, worked out from the related lifts you have done.
// Pure math (no app state), so it can be tested on its own. Weights in kg, logged the way the app logs them:
// total weight on a barbell or stack, one dumbbell for dumbbell lifts.
//
// Every exercise has a family (movement) and a size: its usual one-rep max as a share of a bench press max.
// Only the ratio between two sizes matters: (your lift) × (new size / size of that lift).
// Measured in studies:
//   dumbbell bench 17% under barbell, Smith 3% under (Saeterbakken 2011, PMID 21225489)
//   incline bench about 20% under flat, narrow grip 6–11% under (Saeterbakken 2017, PMID 28713459)
//   seated dumbbell press about equal to a standing barbell press (Saeterbakken 2013, PMID 23096062)
//   curls, triceps extension and dumbbell press from bench (Wong 2013, PMID 24149723, read as both dumbbells together)
//   lunge, step-up, leg extension, deadlift from squat (Ebben 2008, PMID 18978614); leg curl, single-leg RDL (Ebben 2010, PMID 20072071)
//   leg press from squat, rounded down (Willardson 2004, PMID 15320657); trap bar 8% over straight bar (Swinton 2011, PMID 21659894)
// The rest are our own round numbers. People and machines differ, so every estimate starts light and corrects after the first set.
const TABLE = `
press|1|Bench Press (Barbell);0.8|Incline Bench Press (Barbell);1|Decline Bench Press (Barbell);0.415|Bench Press (Dumbbell);0.34|Incline Bench Press (Dumbbell);0.97|Bench Press (Smith Machine);0.95|Chest Press (Machine);0.92|Close Grip Bench Press;0.9|Larsen Press;0.9|Spoto Press;0.93|Floor Press (Barbell);1.2|Chest Dip;1|Push Up
fly|0.2|Chest Fly (Dumbbell);0.2|Cable Fly;0.65|Pec Deck (Machine)
ohp|0.6|Overhead Press (Barbell);0.31|Seated Shoulder Press (Dumbbell);0.65|Shoulder Press (Machine);0.27|Arnold Press (Dumbbell);0.75|Push Press;0.5|Z Press;0.7|Viking Press;0.45|Landmine Press
delt|0.14|Lateral Raise (Dumbbell);0.1|Lateral Raise (Cable);0.3|Lateral Raise (Machine);0.15|Front Raise (Dumbbell);0.45|Upright Row (Barbell);0.07|Y Raise;0.08|Lu Raise;0.08|Cuban Press
rear|0.13|Rear Delt Fly (Dumbbell);0.4|Reverse Fly (Machine);0.37|Face Pull (Cable)
row|0.8|Bent Over Row (Barbell);0.75|Pendlay Row (Barbell);0.42|Dumbbell Row;0.8|Seated Cable Row;0.75|T-Bar Row;0.75|Chest Supported Row (Machine);0.65|Seal Row;0.4|Meadows Row;0.46|Kroc Row
lat|0.85|Lat Pulldown (Cable);0.85|Close Grip Lat Pulldown;0.35|Straight Arm Pulldown;0.36|Pullover (Dumbbell);0.7|Pullover (Machine);1|Pull Up;1.05|Chin Up;1|Weighted Pull Up
trap|1.3|Shrug (Barbell);0.5|Shrug (Dumbbell);0.6|Kelso Shrug
bi|0.42|Bicep Curl (Barbell);0.18|Bicep Curl (Dumbbell);0.42|EZ Bar Curl;0.2|Hammer Curl (Dumbbell);0.4|Preacher Curl (Machine);0.37|Preacher Curl (EZ Bar);0.15|Incline Curl (Dumbbell);0.4|Bicep Curl (Cable);0.15|Concentration Curl;0.13|Bayesian Curl (Cable);0.15|Spider Curl;0.35|Drag Curl;0.14|Zottman Curl;0.22|Waiter Curl
fore|0.3|Reverse Curl (Barbell);0.12|Wrist Curl (Dumbbell)
tri|0.45|Triceps Pushdown (Cable);0.38|Triceps Rope Pushdown;0.36|Overhead Triceps Extension (Cable);0.32|Overhead Triceps Extension (Dumbbell);0.4|Skullcrusher (EZ Bar);0.09|Triceps Kickback (Dumbbell);0.5|JM Press;0.12|Tate Press;1.2|Triceps Dip
squat|1.4|Squat (Barbell);1.12|Front Squat (Barbell);0.5|Goblet Squat;1.4|Hack Squat (Machine);3.2|Leg Press (Machine);1.3|Smith Machine Squat;1.1|Pendulum Squat (Machine);1.4|Belt Squat (Machine);1.28|Safety Bar Squat;1|Zercher Squat;1.22|Pause Squat (Barbell);1.28|Box Squat (Barbell)
lunge|0.34|Bulgarian Split Squat;0.35|Lunge (Dumbbell);0.3|Walking Lunge;0.32|Step Up (Dumbbell)
quad|0.75|Leg Extension (Machine)
hinge|1.6|Deadlift (Barbell);1.6|Sumo Deadlift (Barbell);1.73|Trap Bar Deadlift;1.2|Romanian Deadlift (Barbell);0.48|Romanian Deadlift (Dumbbell);1.15|Stiff Leg Deadlift (Barbell);0.25|Single Leg RDL (Dumbbell);1.45|Deficit Deadlift;1.85|Rack Pull;1.35|Snatch Grip Deadlift;0.65|Good Morning (Barbell)
ham|0.5|Lying Leg Curl (Machine);0.55|Seated Leg Curl (Machine)
glute|1.8|Hip Thrust (Barbell);1.7|Hip Thrust (Machine);0.2|Cable Kickback;0.7|Cable Pull Through;0.8|Reverse Hyperextension
hip|0.8|Hip Abduction (Machine);0.8|Hip Adduction (Machine)
calf|1.6|Standing Calf Raise (Machine);1|Seated Calf Raise (Machine);2.4|Calf Press (Leg Press);1.6|Donkey Calf Raise
oly|1|Power Clean;0.95|Hang Clean;1|Clean and Jerk;0.8|Snatch (Barbell);0.75|Clean and Press;0.75|Thruster (Barbell)`;
const norm = s => String(s || '').trim().toLowerCase();
const KNOWN = new Map();
for (const line of TABLE.trim().split('\n')) {
  const i = line.indexOf('|'), f = line.slice(0, i);
  for (const p of line.slice(i + 1).split(';')) { const [k, n] = p.split('|'); KNOWN.set(norm(n), { f, k: +k }); }
}

/** Exercises where a guessed number would be meaningless or unsafe (assistance, carries, core, throws, rehab work, body weight only). */
const SKIP = /assist|\bbands?\b|carry|walk\b|farmer|sled|yoke|stone|sandbag|slam|ball\b|turkish|get[- ]?up|swing|crunch|pallof|chop|twist|neck (curl|resist|press)|head harness|rotation|jefferson|svend|roller|roll[- ]?out|overhead.*squat|sissy|pistol|stretch|jump|sprint|throw|chains?\b|side bend|sit[- ]?up|(leg|knee|knee\/hip) raise|suspended|inverted|body ?weight|\bdips?\b|straight raise/i;
// For exercises outside the table (custom ones and the big library): pattern -> family, size by equipment.
const RULES = [
  [/front.*squat/i, 'squat', { Dumbbell: 0.35, any: 1.1 }], [/snatch|clean|jerk|thruster/i, 'oly', { Barbell: 0.8 }],
  [/shrug/i, 'trap', { Dumbbell: 0.5, any: 1.2 }], [/calf|calves/i, 'calf', { Barbell: 1.2, Dumbbell: 0.45, any: 1.3 }], [/leg press/i, 'squat', { any: 3 }],
  [/leg ext|knee ext/i, 'quad', { any: 0.75 }], [/leg curl|ham(string)? curl/i, 'ham', { Dumbbell: 0.2, any: 0.5 }],
  [/adduct|abduct/i, 'hip', { any: 0.7 }], [/hip thrust|glute bridge|hip raise|hip lift/i, 'glute', { Dumbbell: 0.7, Cable: 0.7, any: 1.6 }],
  [/leg(ged)?\b.*kick ?back|glute.*kick ?back/i, 'glute', { Cable: 0.2, Machine: 0.5 }],
  [/split squat|lunge|step[- ]?up/i, 'lunge', { Barbell: 0.75, Smith: 0.75, Dumbbell: 0.32, any: 0.6 }],
  [/good ?morning/i, 'hinge', { any: 0.6 }], [/(one|single)[- ]leg.*(deadlift|\brdl\b)/i, 'hinge', { Dumbbell: 0.25, any: 1.1 }],
  [/romanian|\brdl\b|stiff[- ]?leg/i, 'hinge', { Dumbbell: 0.46, Cable: 0.7, any: 1.15 }], [/deadlift|rack pull/i, 'hinge', { Dumbbell: 0.55, Cable: 0.7, any: 1.5 }],
  [/squat/i, 'squat', { Dumbbell: 0.45, any: 1.25 }],
  [/upright/i, 'delt', { Dumbbell: 0.2, any: 0.42 }], [/face ?pull|rear.*\brows?\b/i, 'rear', { Dumbbell: 0.15, any: 0.35 }],
  [/rear|reverse (\w+ )?(fly|flye|pec)/i, 'rear', { Dumbbell: 0.12, Cable: 0.12, any: 0.35 }],
  [/\b(lateral|side|front|delt)\b.*raise|raise.*\b(lateral|front)\b/i, 'delt', { Dumbbell: 0.14, Cable: 0.1, any: 0.28 }],
  [/pull[- ]?over|straight[- ]?arm/i, 'lat', { Dumbbell: 0.34, any: 0.4 }], [/pull[- ]?down/i, 'lat', { any: 0.8 }],
  [/\brows?\b|bench pull/i, 'row', { Dumbbell: 0.4, any: 0.72 }],
  [/wrist|finger|reverse.*curl/i, 'fore', { Dumbbell: 0.12, any: 0.28 }], [/curl/i, 'bi', { Dumbbell: 0.16, any: 0.38 }],
  [/kick ?back/i, 'tri', { Dumbbell: 0.09, any: 0.12 }], [/^(?!.*(one|single)[- ]arm).*overhead.*tri/i, 'tri', { Dumbbell: 0.3, any: 0.36 }],
  [/tricep|push[- ]?down|skull|french|lying ext/i, 'tri', { Dumbbell: 0.13, any: 0.38 }], [/close[- ]?grip.*(bench|press)/i, 'press', { Dumbbell: 0.36, any: 0.9 }],
  [/\bfly|flye|crossover|pec deck|butterfly/i, 'fly', { Dumbbell: 0.18, Cable: 0.18, any: 0.6 }],
  [/shoulder press|overhead press|military|arnold|push press|press behind/i, 'ohp', { Dumbbell: 0.29, Cable: 0.3, any: 0.58 }],
  [/incline.*(press|bench)/i, 'press', { Dumbbell: 0.33, Cable: 0.4, any: 0.78 }], [/bench|chest press|floor press|decline.*press|dumbbell press/i, 'press', { Dumbbell: 0.4, Cable: 0.5, any: 0.92 }],
];
/** { f: family, k: size, sure: from the table } or null when no sensible estimate exists. */
export function profileOf({ name, equip, muscle }) {
  const hit = KNOWN.get(norm(name));
  if (hit) return { ...hit, sure: true };
  if (SKIP.test(name)) return null;
  const eq = equip && equip !== 'Other' ? equip : /dumbbell|\bdb\b/i.test(name) ? 'Dumbbell' : /kettlebell|\bkb\b/i.test(name) ? 'Kettlebell' : /cable|rope/i.test(name) ? 'Cable' : /barbell|\bbb\b|ez[- ]?bar/i.test(name) ? 'Barbell' : 'Other';
  if (eq === 'Bodyweight' || eq === 'Band') return null;
  const hand = eq === 'Dumbbell' || eq === 'Kettlebell';
  // "Standing Dumbbell Press" is a shoulder press when it is filed under shoulders
  const rule = muscle === 'Shoulders' && /press/i.test(name) ? ['', 'ohp', { Dumbbell: 0.29, Cable: 0.3, any: 0.58 }] : RULES.find(([re]) => re.test(name));
  if (!rule) return null;
  let k = rule[2][hand ? 'Dumbbell' : eq] ?? rule[2].any;
  if (!k) return null;
  // one limb on a stack or landmine moves about half; dumbbell sizes are already one hand
  if (/(one|single)[- ](arm|leg|hand)|unilateral/i.test(name) && !hand) k *= 0.5;
  return { f: rule[1], k, sure: false };
}

// How much one family tells you about another (same family = 1, not listed = nothing).
const REL = {};
for (const [a, b, r] of [['press', 'fly', 0.6], ['press', 'ohp', 0.6], ['press', 'tri', 0.5], ['press', 'bi', 0.3], ['press', 'delt', 0.3], ['press', 'row', 0.3], ['press', 'lat', 0.3],
  ['ohp', 'delt', 0.5], ['ohp', 'tri', 0.45], ['fly', 'delt', 0.25], ['delt', 'rear', 0.5], ['row', 'lat', 0.8], ['row', 'rear', 0.5], ['lat', 'rear', 0.35], ['row', 'bi', 0.5], ['lat', 'bi', 0.5],
  ['row', 'trap', 0.4], ['hinge', 'trap', 0.5], ['hinge', 'row', 0.3], ['bi', 'fore', 0.5], ['bi', 'tri', 0.3], ['squat', 'lunge', 0.7], ['squat', 'quad', 0.6], ['squat', 'hinge', 0.5], ['squat', 'glute', 0.45],
  ['squat', 'ham', 0.4], ['squat', 'calf', 0.35], ['squat', 'hip', 0.25], ['lunge', 'quad', 0.4], ['lunge', 'glute', 0.4], ['lunge', 'hinge', 0.4], ['quad', 'ham', 0.45], ['quad', 'calf', 0.3], ['quad', 'hip', 0.3],
  ['hinge', 'glute', 0.6], ['hinge', 'ham', 0.5], ['glute', 'hip', 0.3], ['glute', 'ham', 0.35]]) { REL[a + b] = r; REL[b + a] = r; }
// A bench press says a lot about lateral raises; lateral raises say little about a bench press.
const SMALL = new Set(['fly', 'delt', 'rear', 'trap', 'bi', 'fore', 'tri', 'quad', 'ham', 'calf', 'hip']);
const relOf = (to, from) => (to === from ? 1 : (REL[to + from] || 0) * (SMALL.has(from) && !SMALL.has(to) ? 0.5 : 1));
const varies = eq => eq === 'Machine' || eq === 'Cable' || eq === 'Smith';

/**
 * Estimated one-rep max for an exercise never done before.
 * target: { name, equip, muscle }; done: [{ name, equip, muscle, best (recent e1RM, kg), days (since last done) }].
 * Returns { best, raw (before the cut below), rel (0–1, closeness of the lifts used), from: [names], f } or null when nothing related was logged.
 * `best` is already cut for uncertainty: 5% from close relatives, up to 25% from distant or old ones.
 */
export function estimateMax(target, done) {
  const t = profileOf(target);
  if (!t) return null;
  const all = [];
  for (const d of done) {
    if (!(d.best > 0) || norm(d.name) === norm(target.name)) continue;
    const p = profileOf(d);
    const rel = p ? relOf(t.f, p.f) : 0;
    if (!rel) continue;
    let w = rel * (p.sure ? 1 : 0.7) * (d.days > 180 ? 0.4 : d.days > 60 ? 0.7 : 1);
    if (varies(d.equip)) w *= 0.8; // stacks and sleds feel different from gym to gym
    if (d.equip === target.equip) w *= 1.15;
    all.push({ name: d.name, rel, w, v: d.best * t.k / p.k * (d.days > 180 ? 0.85 : d.days > 60 ? 0.93 : 1) });
  }
  if (!all.length) return null;
  all.sort((a, b) => b.w - a.w);
  const use = all.filter(x => x.w >= all[0].w * 0.6).slice(0, 3); // distant lifts don't water down close ones
  const sum = use.reduce((a, x) => a + x.w, 0);
  const raw = Math.exp(use.reduce((a, x) => a + x.w * Math.log(x.v), 0) / sum);
  const rel = use[0].rel;
  const cut = (rel >= 1 ? 0.05 : rel >= 0.5 ? 0.1 : 0.15) + (varies(target.equip) ? 0.05 : 0) + (t.sure ? 0 : 0.05);
  return { best: raw * (1 - cut), raw, rel, from: use.map(x => x.name), f: t.f };
}

/** Weight that gives `reps` reps with `left` reps still in the tank (Epley). */
export const weightFor = (max, reps, left = 2) => max / (1 + (reps + left) / 30);
/** Middle of a rep range: the reps to aim for on a first try. */
export const midReps = range => Math.round((range.lo + range.hi) / 2);
/** Small muscles and calves suit lighter, longer sets. */
export const defaultRange = f => (['delt', 'rear', 'calf', 'fore', 'hip', 'fly'].includes(f) ? { lo: 12, hi: 15 } : { lo: 8, hi: 12 });
/** Lifts held with a single dumbbell or with one arm at a time: no "each hand" note. */
export const oneDumbbell = name => /goblet|overhead tri|pull[- ]?over|waiter|concentration|one[- ]?arm|single[- ]?arm|\brows?\b/i.test(name);
/** Share of body weight moved by a body-weight lift (about two thirds in a push-up; our round number). */
export const BODY_SHARE = { 'pull up': 1, 'chin up': 1, 'weighted pull up': 1, 'chest dip': 1, 'triceps dip': 1, 'push up': 0.65 };
export const bodyShare = name => BODY_SHARE[norm(name)] || 0;
