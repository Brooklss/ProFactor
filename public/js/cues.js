// Which set comes next in a workout and how to write it in a notification, and which sounds a countdown makes when.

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

// ---------- when each sound plays, in seconds from now: for the track that plays with the phone locked ----------
const lead = end => [3, 2, 1].map(n => ({ at: end - n, name: 'tick' }));
const ahead = list => list.filter(c => c.at >= 0);
/** A rest with this many seconds left, out of total. */
export const restCues = (left, total = left) => ahead([...(total >= 25 ? [{ at: left - 10, name: 'soon' }] : []), ...lead(left), { at: left, name: 'rest' }]);
/** A timed set of sec seconds, after this many to get ready. */
export const countCues = (sec, ready = 0) => ahead([...(ready ? lead(ready) : []), { at: ready, name: 'go' }, ...(sec >= 40 ? [{ at: ready + sec / 2, name: 'half' }] : []),
  ...(sec >= 25 ? [{ at: ready + sec - 10, name: 'soon' }] : []), ...lead(ready + sec), { at: ready + sec, name: 'time' }]);
/** A whole interval session. phases: [{ sec, kind }] */
export function phaseCues(phases) {
  const out = []; let t = 0;
  phases.forEach((p, i) => {
    out.push({ at: t, name: p.kind === 'work' ? 'go' : 'easy' });
    t += p.sec;
    if (p.sec >= 60 && phases[i + 1]) out.push({ at: t - 10, name: 'soon' });
    out.push(...lead(t).filter(c => c.at > t - p.sec));
  });
  return [...out, { at: t, name: 'finish' }];
}
/** The same session as notifications: one for each change still to come. end: when the current phase ends (ms). */
export function phasePushes(phases, idx, end, name, len) {
  const out = [], kind = p => (p.kind === 'work' ? 'Go' : 'Ease off');
  for (let i = idx + 1, at = end; i <= phases.length; at += (phases[i]?.sec || 0) * 1000, i++) {
    const p = phases[i], now = `${kind(phases[i - 1])}: ${phases[i - 1].label}`;
    out.push(p ? { at, now, next: `Next: ${p.label}`, title: `${kind(p)}: ${p.label}`, body: `${len(p.sec)}${p.cue ? ` · ${p.cue}` : ''}`, url: '/#train' } : { at, now, next: 'The last part', title: `${name} is done`, body: 'Open ProFactor to save it.', url: '/#train' });
  }
  return out;
}
