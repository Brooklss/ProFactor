// Choosing a goal type (cut, recomp, maingain, bulk...) and keeping an eye on it. The types themselves are in goals.js.
import { S, setSingle, add } from '../store.js';
import { A, sheet, sheetHead, toast, icon, seg } from '../ui.js';
import { esc, num, r0, r1, today, dayDiff, toKg, kgTo, wUnit } from '../util.js';
import { PROTEIN_LEVELS, currentWeight, recommendTargets, buildCheckin, goalDelta, goalPerWeek } from '../calc.js';
import { PHASES, GROUPS, DEFAULT_PHASE, phasesIn, phaseOf, phasePlan, goalAdvice, proteinFor, strengthVerdict } from '../goals.js';
import { cutCheck } from '../lift.js';

/** The choices themselves. st: { phase, rate, target }. Used by Settings and by first-run setup. */
export function goalPickerHTML(st, { kg, u, update, labels = GROUPS }) {
  const ph = PHASES[st.phase], pick = id => { st.phase = id; st.rate = PHASES[id].rate; update(); };
  const plan = phasePlan(st.phase, st.rate), wk = Math.abs(goalPerWeek(plan, kg));
  const capped = ph.cap && Math.abs(goalDelta(plan, kg)) >= ph.cap - 0.5;
  return `${seg(labels, ph.group, v => pick(DEFAULT_PHASE[v]))}
    <div class="mt">${phasesIn(ph.group).map(p => `<button class="choice ${p.id === st.phase ? 'on' : ''}" aria-pressed="${p.id === st.phase}" data-a="${A(() => pick(p.id))}"><b>${p.label}</b><span>${p.desc}${p.rate ? ` · about ${p.rate}% a week` : ''}</span></button>`).join('')}</div>
    <p class="small">${goalAdvice(st.phase, st.rate)}</p>
    ${ph.group === 'maintain' ? '' : `<label class="field"><span>Goal weight (${wUnit(u)}), optional</span><input class="input" type="number" inputmode="decimal" value="${esc(st.target)}" data-in="${A(el => { st.target = el.value; })}"></label>
      <label class="field"><span>Pace: ${num(st.rate, 2)}% of body weight a week, about ${num(kgTo(wk, u), 2)} ${wUnit(u)}${capped ? ` (held at ${ph.cap} kcal a day)` : ''}</span>
        <input type="range" min="${ph.min}" max="${ph.max}" step="0.05" value="${st.rate}" data-ch="${A(el => { st.rate = Number(el.value); update(); })}"></label>`}`;
}

export function openGoal(parent) {
  const p = S().profile, plan = { ...S().plan }, u = p.units || 'imperial', was = phaseOf(plan) || 'maintain';
  const st = { phase: was, rate: plan.ratePct ?? PHASES[was].rate, target: plan.targetWeightKg ? r1(kgTo(plan.targetWeightKg, u)) : '', protein: true };
  const manual = plan.program === 'manual';
  sheet(sh => {
    const kg = currentWeight() || p.weightKg, up = proteinFor(st.phase, plan.protein || 'moderate');
    const next = { ...plan, ...phasePlan(st.phase, st.rate), ...(up && st.protein ? { protein: up } : {}) };
    const t = recommendTargets(today(), next), diff = r0(t.cal - t.tdee);
    return `${sheetHead('Goal', sh)}<div class="pad">
      ${goalPickerHTML(st, { kg, u, update: () => sh.update() })}
      ${up ? `<div class="row-btn">${icon('bolt', 18)}<span class="grow">Raise protein to ${PROTEIN_LEVELS[up].label.toLowerCase()}<div class="muted tiny">${t.p ? `${st.protein ? t.p : recommendTargets(today(), { ...next, protein: up }).p} g a day suits this goal better` : ''}</div></span><input type="checkbox" class="toggle" ${st.protein ? 'checked' : ''} data-ch="${A(el => { st.protein = el.checked; sh.update(); })}"></div>` : ''}
      <div class="card"><div class="row between"><span>${manual ? 'Coach would set' : 'New daily target'}</span><b>${num(t.cal)} kcal</b></div>
        <div class="muted small">${Math.abs(diff) < 15 ? 'The same as you burn' : `${num(Math.abs(diff))} ${diff < 0 ? 'under' : 'over'} what you burn`} · ${t.p} g protein</div></div>
      ${manual ? '<p class="muted small">You’re on manual targets, so your calories won’t change by themselves. Switch to Coached under Program to use this.</p>' : ''}
      <button class="btn block mt" data-a="${A(() => {
        const cur = S().plan, target = Number(st.target);
        setSingle('plan', { ...cur, ...phasePlan(st.phase, st.rate), ...(up && st.protein ? { protein: up } : {}),
          phaseStart: st.phase === phaseOf(cur) && cur.phaseStart ? cur.phaseStart : today(), targetWeightKg: target > 0 ? toKg(target, u) : null });
        add('checkins', buildCheckin()); toast(manual ? 'Goal saved. Your manual targets stay the same' : `${PHASES[st.phase].label}: new targets set`); sh.close(); parent?.update();
      })}">Save goal</button></div>`;
  }, { full: true });
}

/** Things worth saying about the current goal type: a mini cut that ran long, or strength slipping on a cut. Empty when all is quiet. */
export function goalNoteHTML() {
  const plan = S().plan, id = phaseOf(plan), out = [];
  if (!id || !plan.phaseStart) return '';
  const weeks = Math.floor(dayDiff(plan.phaseStart, today()) / 7), max = PHASES[id].weeks;
  const card = (ic, title, text, color = '') => `<button class="card inj-card press" style="width:100%;text-align:left" data-a="${A(() => openGoal())}"><div class="card-head"><h3${color ? ` style="color:${color}"` : ''}>${icon(ic, 18)} ${title}</h3>${icon('chevR', 16)}</div><div class="small muted">${text}</div></button>`;
  if (max && weeks >= max) out.push(card('clock', `${PHASES[id].label}: ${weeks} weeks in`, `Time to stop. Switch to maintaining for a while, or start gaining.`));
  if (PHASES[id].group === 'lose') {
    const c = cutCheck(), v = c && strengthVerdict(c.pct);
    if (v && (id === 'keep' || v.tone !== 'ok')) out.push(card('dumbbell', `Strength ${c.pct > 0 ? '+' : ''}${num(c.pct, 1)}% on this cut`, `${v.msg} From ${c.lifts.length} lift${c.lifts.length === 1 ? '' : 's'}.`, v.tone === 'bad' ? 'var(--warn)' : ''));
  }
  return out.join('');
}
