// Goal types: what each one means for your weight, calories, protein and lifting. Pure data and maths (no app state).
// A plan keeps `goal` (lose / maintain / gain) and `ratePct` as before; `phase` says which kind it is.
// Where the numbers come from:
//   losing 0.5 to 1% a week protects muscle (Helms 2014, PMID 24864135); athletes losing 0.7% a week gained lean mass, a faster group didn't (Garthe 2011, PMID 21558571)
//   to keep muscle, stay within about 500 kcal a day under what you burn (Murphy & Koehler 2022, PMID 34623696)
//   gaining 0.25 to 0.5% a week, slower when experienced; protein 1.6 to 2.2 g/kg (Iraki 2019, PMID 31247944)
//   a bigger surplus mostly added fat, not muscle, in trained lifters (Helms 2023, PMID 37914977)
export const PHASES = {
  keep: { group: 'lose', label: 'Cut, keep muscle', desc: 'Slower loss, high protein, heavy lifting', rate: 0.5, min: 0.25, max: 0.7, cap: 500, protein: 'high' },
  cut: { group: 'lose', label: 'Cut', desc: 'Steady fat loss', rate: 0.7, min: 0.2, max: 1, protein: 'high' },
  mini: { group: 'lose', label: 'Mini cut', desc: 'Fast and short: 2 to 6 weeks', rate: 1, min: 0.75, max: 1.25, weeks: 6, protein: 'high' },
  recomp: { group: 'maintain', label: 'Recomp', desc: 'Same weight, more muscle, less fat', rate: 0, protein: 'high' },
  maintain: { group: 'maintain', label: 'Maintain', desc: 'Keep your weight where it is', rate: 0, protein: 'moderate' },
  maingain: { group: 'gain', label: 'Maingain', desc: 'Just above maintenance, almost no fat', rate: 0.1, min: 0.05, max: 0.15, protein: 'high' },
  lean: { group: 'gain', label: 'Lean bulk', desc: 'Slow gain, little fat', rate: 0.25, min: 0.15, max: 0.35, protein: 'moderate' },
  bulk: { group: 'gain', label: 'Bulk', desc: 'The usual pace for building size', rate: 0.4, min: 0.25, max: 0.5, protein: 'moderate' },
  dirty: { group: 'gain', label: 'Dirty bulk', desc: 'Eat big, gain fast, more fat', rate: 0.75, min: 0.5, max: 1, protein: 'moderate' },
};
export const GROUPS = [{ v: 'lose', label: 'Lose' }, { v: 'maintain', label: 'Same weight' }, { v: 'gain', label: 'Gain' }];
export const phasesIn = group => Object.entries(PHASES).filter(([, p]) => p.group === group).map(([id, p]) => ({ id, ...p }));
/** What each side of the choice starts on. */
export const DEFAULT_PHASE = { lose: 'keep', maintain: 'recomp', gain: 'lean' };

/** Which goal type a plan is. Plans from before goal types existed are placed by their rate. */
export function phaseOf(plan) {
  if (!plan?.goal) return null;
  if (PHASES[plan.phase]?.group === plan.goal) return plan.phase;
  const r = plan.ratePct ?? 0.5;
  if (plan.goal === 'lose') return r > 1 ? 'mini' : 'cut';
  if (plan.goal === 'gain') return r < 0.15 ? 'maingain' : r <= 0.3 ? 'lean' : r <= 0.5 ? 'bulk' : 'dirty';
  return 'maintain';
}
export const clampRate = (id, r) => { const p = PHASES[id]; return p.min ? Math.min(p.max, Math.max(p.min, r)) : 0; };
/** The plan fields for a goal type. */
export const phasePlan = (id, rate = PHASES[id].rate) => ({ phase: id, goal: PHASES[id].group, ratePct: clampRate(id, rate) });
/** "Cut, keep muscle · 0.5%/wk" */
export function goalLabel(plan) {
  const id = phaseOf(plan);
  return id ? `${PHASES[id].label}${plan.goal === 'maintain' ? '' : ` · ${plan.ratePct ?? 0.5}%/wk`}` : '–';
}
/** One or two honest sentences about a goal type at a rate. */
export function goalAdvice(id, rate) {
  switch (id) {
    case 'keep': return 'Never more than 500 kcal a day under what you burn, the point where studies stop seeing muscle gains. The app also checks that your strength holds.';
    case 'cut': return rate <= 0.7 ? 'Around 0.7% a week is where athletes in one trial lost fat and still gained some muscle.' : 'Quicker, but muscle and training suffer more as you get close to 1% a week. Keep protein high and keep lifting.';
    case 'mini': return 'Hard to train well on for long. Keep it to 6 weeks at most, then switch to maintaining or gaining.';
    case 'recomp': return 'Calories match what you burn, with high protein. Works best if you’re new to lifting, coming back, or have fat to lose. The scale won’t show it, so watch your lifts and waist.';
    case 'maintain': return 'Your targets follow what you burn to keep your weight steady.';
    case 'maingain': return 'A small surplus you’ll hardly see on the scale from week to week. Good if you’re lean and want to stay that way. Judge it over months, by your lifts.';
    case 'lean': return 'Slow enough to keep fat gain low. The usual pick if you’ve lifted for a few years.';
    case 'bulk': return '0.25 to 0.5% a week is the range usually advised for new and intermediate lifters.';
    case 'dirty': return 'Honest warning: in trained lifters, gaining faster mostly added fat, not extra muscle. It suits people who are underweight or struggle to eat enough.';
    default: return '';
  }
}
const ORDER = ['low', 'moderate', 'high', 'extra'];
/** The protein level a goal type wants when the current one is lower, or null. */
export const proteinFor = (id, level = 'moderate') => (ORDER.indexOf(PHASES[id].protein) > ORDER.indexOf(level) ? PHASES[id].protein : null);
/**
 * How a cut that should keep muscle is going, from the change in estimated maxes since it began (percent).
 * Under 5% is inside normal day-to-day swings.
 */
export function strengthVerdict(pct) {
  if (pct == null) return null;
  return pct <= -5 ? { tone: 'bad', msg: 'That’s more than a bad day. Slow the cut down, check your protein, and keep the weights heavy.' }
    : pct < -2.5 ? { tone: 'watch', msg: 'A little down. Normal when eating less, but don’t cut any faster.' }
      : { tone: 'ok', msg: 'Holding up, a good sign you’re keeping your muscle.' };
}
