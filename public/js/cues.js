// What to announce during a workout: which set comes next, and how to say it out loud.

/** The next set to do: this exercise (or the next one in its superset round), then the ones after it, then any left over.
 *  from: position of the exercise you just did. Returns { e, st } or null when everything is done. */
export function nextSet(ex, from = -1) {
  const open = e => (e.stopped ? null : e.sets.find(x => !x.done));
  const doneN = e => e.sets.filter(x => x.done).length;
  const cur = ex[from], grp = cur?.sup ? ex.filter(e => e.sup === cur.sup) : cur ? [cur] : [];
  const e = grp.filter(open).sort((a, b) => doneN(a) - doneN(b))[0] || ex.slice(from + 1).find(open) || ex.find(open);
  return e ? { e, st: open(e) } : null;
}

/** "Bench Press (Barbell)" → "Bench Press" */
export const spokenName = n => String(n).replace(/\s*\([^)]*\)/g, '').trim();
const KIND = { W: 'Warm-up set', D: 'Drop set', L: 'Partials', F: 'Set to failure' };
/** "Set 3, 80 kilos for 8 reps". p: { label, w, r, type, unit } as shown in the set's row. */
export function spokenSet(p) {
  if (!p) return '';
  const r = String(p.r || ''), n = parseInt(r), load = p.w > 0 ? `${p.w} ${p.unit === 'metric' ? 'kilos' : 'pounds'}` : '';
  const reps = p.type === 'car' || !(n > 0) ? '' : p.type === 'dur' ? `${n} seconds` : `${n}${r.endsWith('+') ? ' or more' : ''} rep${n === 1 ? '' : 's'}`;
  const what = load && reps ? `${load} for ${reps}` : load || reps;
  return `${KIND[p.label] || `Set ${p.label}`}${what ? `, ${what}` : ''}.`;
}
/** The same for a notification: "Bench Press: set 3, 80 kg × 8" */
export function shownSet(name, p) {
  if (!p) return `Next: ${name}`;
  const load = p.w > 0 ? `${p.w} ${p.unit === 'metric' ? 'kg' : 'lb'}` : '', reps = p.type === 'car' || !p.r ? '' : p.type === 'dur' ? `${p.r}s` : load ? `${p.r}` : `${p.r} reps`;
  const what = [load, reps].filter(Boolean).join(' × ');
  return `${name}: ${KIND[p.label] ? KIND[p.label].toLowerCase() : `set ${p.label}`}${what ? `, ${what}` : ''}`;
}
