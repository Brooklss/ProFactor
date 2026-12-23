// Drop sets and lengthened partials in the workout logger: the partials counter, the "go further" hint, and how sets are counted.
import { A, sheet, sheetHead, icon, toast } from '../ui.js';
import { esc, wUnit } from '../util.js';
import { buzz, sound } from '../fx.js';
import { fmtLoad, U, pushOn } from '../lift.js';
import { S, setSingle } from '../store.js';

/** Letter shown for a set, or null for a normal numbered one. */
export const setLetter = t => ({ w: 'W', d: 'D', f: 'F', l: 'L' }[t] || null);
const isMain = x => x.t !== 'w' && x.t !== 'd' && x.t !== 'l';

/** Minus / number / plus. */
const stepper = (v, set, max = 20) => `<div class="stepper"><button class="icon-btn filled" aria-label="Fewer" ${v <= 0 ? 'disabled' : ''} data-a="${A(() => set(Math.max(0, v - 1)))}">${icon('minus', 18)}</button><b>${v}</b><button class="icon-btn filled" aria-label="More" data-a="${A(() => set(Math.min(max, v + 1)))}">${icon('plus', 18)}</button></div>`;

/** Count the short reps done after the last full rep of a set. */
export function openPartials(e, st, save) {
  let v = st.p ?? st.tp ?? 4;
  const n = e.sets.filter(isMain).indexOf(st) + 1;
  sheet(s => `${sheetHead('Partials', s)}<div class="pad">
    <p class="muted" style="margin-top:0">How many short reps did you add after the last full rep${n ? ` of set ${n}` : ''}? Stay in the stretched half: the bottom of a curl or calf raise, the top of a pulldown.</p>
    ${stepper(v, x => { v = x; buzz('light'); s.update(); })}
    <button class="btn block mt" data-a="${A(() => { if (v > 0) st.p = v; else { delete st.p; delete st.tp; } s.close(); save(); })}">${v > 0 ? `Save ${v} partial${v === 1 ? '' : 's'}` : 'No partials'}</button>
    <button class="btn ghost block mt" data-a="${A(() => { s.close(); openSetInfo(); })}">How these count</button></div>`);
}
/** The last working set done (or the one before it's a drop): where partials belong. */
export function partialsTarget(e) {
  const done = e.sets.filter(x => isMain(x) && x.done);
  return done[done.length - 1] || null;
}

/** Puts a drop straight after the last working set you've done, or after the very last one (atEnd). */
export function addDrop(e, blank, atEnd = false) {
  const work = e.sets.map((x, i) => i).filter(i => e.sets[i].t !== 'w');
  const done = atEnd ? [] : work.filter(i => e.sets[i].done);
  let at = done.length ? done[done.length - 1] : work.length ? work[work.length - 1] : e.sets.length - 1;
  while (e.sets[at + 1]?.t === 'd') at++;
  e.sets.splice(at + 1, 0, blank('d'));
  sound('add');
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
    <p class="muted" style="margin-top:0">Weekly sets per muscle count hard sets, so a drop isn’t worth as much as a fresh set.</p>
    <div class="card">${row('n', 'Normal or failure set', 'Full reps', '1')}
      ${row('l', 'Lengthened partials', 'Every rep short, in the stretched half', '1')}
      ${row('d', 'Each drop', 'Lighter weight straight after, no rest', '½')}
      ${row('n', 'Partials after a set', '0.1 for each one', 'up to +½')}
      ${row('w', 'Warm-up', 'Not counted', '0')}</div>
    <p class="small">In the weight you’ve moved, partials count half, since they cover about half the distance. Sets of only partials don’t set records or estimated maxes.</p>
    <p class="small">When you go past failure, the tired sets after it don’t decide whether you’re ready for more weight. Next time you get a target to beat: the drop weight and reps, or one more partial.</p>
    <h3>Where this comes from</h3>
    <ul class="inj-list small"><li>In trained lifters, partials in the stretch grew as much muscle as full reps (${link('https://peerj.com/articles/18904/', 'Wolf 2025')}).</li>
      <li>Drop sets grew as much as normal sets, in a half to a third of the time for some plans (${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC10390395/', 'Sødal 2023')}).</li>
      <li>Partials after failure grew calves a bit more than stopping at failure: 9.6% against 6.7% (${link('https://pmc.ncbi.nlm.nih.gov/articles/PMC11847862/', 'Larsen 2025')}). That’s one study in untrained men.</li></ul>
    <p class="muted small">The ½ and 0.1 values are ProFactor’s own careful estimates from these studies.</p>
    <div class="row-btn">${icon('bolt', 18)}<span class="grow">Suggest drops and partials</span><input type="checkbox" class="toggle" ${pushOn() ? 'checked' : ''} data-ch="${A(el => { const st = S().settings; setSingle('settings', { ...st, gym: { ...(st.gym || {}), push: el.checked } }); toast(el.checked ? 'Suggestions on' : 'Suggestions off'); })}"></div></div>`, { full: true });
}
