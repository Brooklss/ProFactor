// Which set comes next in a workout, and how to write it in a notification.

/** The next set to do: this exercise (or the next one in its superset round), then the ones after it, then any left over.
 *  from: position of the exercise you just did. Returns { e, st } or null when everything is done. */
export function nextSet(ex, from = -1) {
  const open = e => (e.stopped ? null : e.sets.find(x => !x.done));
  const doneN = e => e.sets.filter(x => x.done).length;
  const cur = ex[from], grp = cur?.sup ? ex.filter(e => e.sup === cur.sup) : cur ? [cur] : [];
  const e = grp.filter(open).sort((a, b) => doneN(a) - doneN(b))[0] || ex.slice(from + 1).find(open) || ex.find(open);
  return e ? { e, st: open(e) } : null;
}

const KIND = { W: 'Warm-up set', D: 'Drop set', F: 'Set to failure' };
/** "Bench Press: set 3, 80 kg × 8". p: { label, w, r, type, unit } as shown in the set's row. */
export function shownSet(name, p) {
  if (!p) return `Next: ${name}`;
  const load = p.w > 0 ? `${p.w} ${p.unit === 'metric' ? 'kg' : 'lb'}` : '', reps = p.type === 'car' || !p.r ? '' : p.type === 'dur' ? `${p.r}s` : load ? `${p.r}` : `${p.r} reps`;
  const what = [load, reps].filter(Boolean).join(' × ');
  return `${name}: ${KIND[p.label] ? KIND[p.label].toLowerCase() : `set ${p.label}`}${what ? `, ${what}` : ''}`;
}
