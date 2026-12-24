// Drop sets and partials in the workout logger: counting partials, the "go further" hint, and how sets are counted.
import { A, sheet, sheetHead, icon, toast } from '../ui.js';
import { esc, wUnit } from '../util.js';
import { buzz } from '../fx.js';
import { fmtLoad, U, pushOn } from '../lift.js';
import { S, setSingle } from '../store.js';
import { repsOf } from '../intensity.js';

/** Letter shown for a set, or null for a normal numbered one. */
export const setLetter = t => ({ w: 'W', d: 'D', f: 'F' }[t] || null);
const isMain = x => x.t !== 'w' && x.t !== 'd';

// ---------- partials ----------
// They are counted in the workout itself: the "Partials" button turns into − 4 + in the same place, and the number shows in the set's reps box.
let counting = null, touched = null; // the set being counted, and the set you typed in or finished last
export const countingIn = e => (e.sets.includes(counting) ? counting : null);
export const stopCounting = () => { counting = null; };
export const touchSet = st => { touched = st; };
/** Partials on a set: the ones done, or the ones planned while the set is still to do. */
export const partialsOf = st => st.p || (st.done ? 0 : st.tp) || 0;
export function setPartials(st, n) {
  const key = st.done || st.r != null ? 'p' : 'tp';
  delete st.p; delete st.tp;
  if (n > 0) st[key] = Math.min(20, n);
}
/** Starts counting on a set; one that has none yet gets a first guess straight away. */
export function countPartials(st, guess) { if (!partialsOf(st)) setPartials(st, guess); counting = st; buzz('light'); }
/** The set you mean: the one you just typed in or finished, else the last one done, else the last one (as a plan). */
export function partialsTarget(e) {
  const main = e.sets.filter(isMain), done = main.filter(x => x.done);
  return main.includes(touched) ? touched : done[done.length - 1] || main[main.length - 1] || null;
}
/** The reps box, with the partials next to the number: 10 +4. */
export function repsBox(st, input, count) {
  const p = partialsOf(st);
  return `<div class="reps${p ? ' has-p' : ''}${st === counting ? ' on' : ''}">${input}${p ? `<button class="set-p${st.p ? '' : ' plan'}" aria-label="${p} partial${p === 1 ? '' : 's'}. Change" data-a="${A(count)}">+${p}</button>` : ''}</div>`;
}
/** − 4 +, in the place of the buttons under the sets. */
export function countHTML(e, st, save) {
  const p = partialsOf(st), n = e.sets.filter(isMain).indexOf(st) + 1, to = v => A(() => { setPartials(st, v); buzz('light'); save(); });
  return `<div class="par"><span class="grow"><b>Partials</b> <span class="muted">${n ? `set ${n}` : 'drop'}</span></span>
      <button class="icon-btn" aria-label="One less" ${p ? '' : 'disabled'} data-a="${to(p - 1)}">${icon('minus', 18)}</button><b class="par-n">${p}</b><button class="icon-btn" aria-label="One more" data-a="${to(p + 1)}">${icon('plus', 18)}</button>
      <button class="icon-btn par-ok" aria-label="Close" data-a="${A(() => { stopCounting(); save(); })}">${icon('check', 18)}</button></div>
    <div class="par-note"><button class="grow" data-a="${A(openSetInfo)}">${p && st.r > 0 ? `${st.r} full + ${p} partial${p === 1 ? '' : 's'} count as <b>${repsOf({ r: st.r, p })} reps</b>` : 'Short reps after your last full one. Each counts as half a rep'} ${icon('info', 12)}</button>${p ? `<button data-a="${A(() => { setPartials(st, 0); stopCounting(); save(); })}">Remove</button>` : ''}</div>`;
}

/** Puts a drop straight after the last working set you've done, or after the very last one (atEnd). */
export function addDrop(e, blank, atEnd = false) {
  const work = e.sets.map((x, i) => i).filter(i => e.sets[i].t !== 'w');
  const done = atEnd ? [] : work.filter(i => e.sets[i].done);
  let at = done.length ? done[done.length - 1] : work.length ? work[work.length - 1] : e.sets.length - 1;
  while (e.sets[at + 1]?.t === 'd') at++;
  e.sets.splice(at + 1, 0, blank('d'));
}

/** The "go further on the last set" row under an exercise. fin: from finisher(). */
export function finisherHTML(e, fin, { add }) {
  if (!fin) return '';
  const u = U(), wu = wUnit(u);
  const title = fin.kind === 'drop' ? `After the last set, drop to ${fmtLoad(fin.w)} ${wu}${fin.r ? ` × ${fin.r}` : ''}` : fin.kind === 'partials' ? `After the last set, add ${fin.p} partials` : 'Go easier on the extras';
  return `<div class="lx-fin">${icon('bolt', 14)}<span class="grow"><b>${title}</b><br>${esc(fin.msg)}</span>${fin.kind === 'less' ? '' : `<button class="chip mini" data-a="${A(add)}">Add</button>`}</div>`;
}

/** How each kind of set counts, and why. */
export function openSetInfo() {
  const row = (t, name, sub, v) => `<div class="list-row"><span class="set-type ${t}">${setLetter(t) || '1'}</span><span class="grow"><b>${name}</b><br><span class="muted small">${sub}</span></span><b>${v}</b></div>`;
  const link = (href, text) => `<a class="link" href="${href}" target="_blank" rel="noopener">${text}</a>`;
  sheet(s => `${sheetHead('How sets are counted', s)}<div class="pad menu">
    <h3 style="margin:0 0 8px">Weekly sets</h3>
    <div class="card">${row('n', 'Normal or failure set', 'With or without partials', '1')}
      ${row('d', 'Each drop', 'Lighter weight straight after, no rest', '½')}
      ${row('w', 'Warm-up', 'Not counted', '0')}</div>
    <h3 style="margin:20px 0 6px">Partials</h3>
    <p class="small" style="margin-top:0">Partials are the short reps you squeeze out after your last full rep, in the stretched half: the bottom of a curl or calf raise, the top of a pulldown.</p>
    <p class="small">Each one counts as half a rep. So 10 reps + 4 partials counts as 12 reps, in your total reps and the weight you’ve moved. Records and estimated maxes only look at full reps.</p>
    <p class="small">When you go past failure, the tired sets after it don’t decide whether you’re ready for more weight.</p>
    <h3 style="margin:20px 0 0">Where this comes from</h3>
    <ul class="inj-list small"><li>In trained lifters, partials in the stretch grew as much muscle as full reps (${link('https://peerj.com/articles/18904/', 'Wolf 2025')}).</li>
      <li>Partials after failure grew calves a bit more than stopping at failure: 9.6% against 6.7% (${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC11847862/', 'Larsen 2025')}). That’s one study in untrained men.</li>
      <li>Drop sets grew as much as normal sets, in a half to a third of the time for some plans (${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC10390395/', 'Sødal 2023')}).</li></ul>
    <p class="muted small">Half a set for a drop and half a rep for a partial are ProFactor’s own careful estimates.</p>
    <div class="row-btn">${icon('bolt', 18)}<span class="grow">Suggest drops and partials</span><input type="checkbox" class="toggle" ${pushOn() ? 'checked' : ''} data-ch="${A(el => { const st = S().settings; setSingle('settings', { ...st, gym: { ...(st.gym || {}), push: el.checked } }); toast(el.checked ? 'Suggestions on' : 'Suggestions off'); })}"></div></div>`, { full: true });
}
