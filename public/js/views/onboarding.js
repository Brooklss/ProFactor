// First-run setup.
import { S, setSingle, put, add, batch, getAuth, sync, isOnboarded } from '../store.js';
import { A, seg, toast, icon } from '../ui.js';
import { esc, num, r0, r1, today, toKg, kgTo, wUnit } from '../util.js';
import { ACTIVITY, DIETS, PROTEIN_LEVELS, initialTdee, macrosFor, goalDelta, calorieFloor, ageOf } from '../calc.js';
import { authHTML } from './friends.js';
import { rateAdvice } from './settings.js';

const o = {
  step: 0, units: 'imperial', name: '', sex: 'male', birthDate: '', ft: 5, inch: 9, cm: 175, weight: '', bf: '', activity: 'moderate',
  goal: 'lose', rate: 0.5, target: '', diet: 'balanced', protein: 'moderate',
};
const rerender = () => window.dispatchEvent(new Event('pf:render'));
const next = () => { o.step++; rerender(); window.scrollTo(0, 0); };
const back = () => { o.step = Math.max(0, o.step - 1); rerender(); };

function profileFromForm() {
  const heightCm = o.units === 'metric' ? Number(o.cm) : (Number(o.ft) * 12 + Number(o.inch)) * 2.54;
  return { name: o.name.trim(), units: o.units, sex: o.sex, birthDate: o.birthDate, heightCm, activity: o.activity, weightKg: toKg(Number(o.weight), o.units) };
}

export function renderOnboarding() {
  const steps = [welcome, about, body, goal, diet, summary];
  const dots = `<div class="ob-dots">${steps.map((_, i) => `<i class="${i <= o.step ? 'on' : ''}"></i>`).join('')}</div>`;
  return `<div class="onboard">${o.step > 0 ? `<div class="row between"><button class="icon-btn" data-a="${A(back)}">${icon('chevL')}</button>${dots}<span style="width:40px"></span></div>` : ''}${steps[o.step]()}</div>`;
}

function welcome() {
  if (o.signin) return `<h1 class="ob-title">Sign in</h1>${authHTML()}<button class="btn ghost block mt" data-a="${A(() => { o.signin = false; rerender(); })}">Back</button>
    ${getAuth() ? `<p class="muted small center">Signed in. ${isOnboarded() ? '' : 'No saved profile found on the server, so let’s set one up.'}</p><button class="btn block" data-a="${A(() => { o.signin = false; next(); })}">Continue setup</button>` : ''}`;
  return `<div class="ob-hero"><div class="logo-big">P</div><h1 class="ob-title">ProFactor</h1>
    <p class="ob-sub">A coach that learns your real metabolism, adjusts your macros every week, tracks every lift with progressive overload, and lets you compete with friends.</p></div>
    <ul class="ob-feats"><li>${icon('fire', 18)} Adaptive expenditure from your own data</li><li>${icon('target', 18)} Weekly check-ins that update your targets</li><li>${icon('barcode', 18)} Fast logging: search, barcode, AI, recipes</li><li>${icon('dumbbell', 18)} Strength log with PRs & overload tips</li><li>${icon('heart', 18)} HIIT programs & VO2 max tracking</li><li>${icon('trophy', 18)} Challenges & leaderboards with friends</li></ul>
    <button class="btn block big" data-a="${A(next)}">Get started</button>
    <button class="btn ghost block mt" data-a="${A(() => { o.signin = true; rerender(); })}">I have an account</button>`;
}
function about() {
  return `<h1 class="ob-title">About you</h1><p class="muted">Used to estimate your starting metabolism.</p>
    <label class="field"><span>First name</span><input class="input" value="${esc(o.name)}" data-in="${A(el => { o.name = el.value; })}"></label>
    <label class="field"><span>Units</span>${seg([{ v: 'imperial', label: 'lb · ft/in' }, { v: 'metric', label: 'kg · cm' }], o.units, v => { o.units = v; rerender(); })}</label>
    <label class="field"><span>Sex</span>${seg([{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }], o.sex, v => { o.sex = v; rerender(); })}</label>
    <label class="field"><span>Birth date</span><input class="input" type="date" value="${o.birthDate}" max="${today()}" data-ch="${A(el => { o.birthDate = el.value; })}"></label>
    ${o.units === 'metric' ? `<label class="field"><span>Height (cm)</span><input class="input" type="number" inputmode="decimal" value="${o.cm}" data-in="${A(el => { o.cm = el.value; })}"></label>`
      : `<div class="grid2"><label class="field"><span>Height (ft)</span><input class="input" type="number" inputmode="numeric" value="${o.ft}" data-in="${A(el => { o.ft = el.value; })}"></label><label class="field"><span>(in)</span><input class="input" type="number" inputmode="numeric" value="${o.inch}" data-in="${A(el => { o.inch = el.value; })}"></label></div>`}
    <button class="btn block big mt" data-a="${A(() => { if (!o.birthDate) return toast('Add your birth date'); next(); })}">Continue</button>`;
}
function body() {
  return `<h1 class="ob-title">Your body</h1>
    <label class="field"><span>Current weight (${wUnit(o.units)})</span><input class="input big-num" type="number" inputmode="decimal" step="0.1" value="${esc(o.weight)}" data-in="${A(el => { o.weight = el.value; })}"></label>
    <label class="field"><span>Body fat % (optional, improves accuracy)</span><input class="input" type="number" inputmode="decimal" value="${esc(o.bf)}" data-in="${A(el => { o.bf = el.value; })}"></label>
    <div class="field"><span>Activity level</span>${Object.entries(ACTIVITY).map(([k, a]) => `<button class="choice ${o.activity === k ? 'on' : ''}" data-a="${A(() => { o.activity = k; rerender(); })}"><b>${a.label}</b><span>${a.desc}</span></button>`).join('')}</div>
    <p class="muted small">This only sets your starting point. ProFactor learns your true expenditure from your logs within 2–3 weeks.</p>
    <button class="btn block big mt" data-a="${A(() => { const w = Number(o.weight); if (!(w > 25 && w < 1000)) return toast('Enter your weight'); next(); })}">Continue</button>`;
}
function goal() {
  const kg = toKg(Number(o.weight), o.units);
  return `<h1 class="ob-title">Your goal</h1>
    ${seg([{ v: 'lose', label: 'Lose fat' }, { v: 'maintain', label: 'Maintain' }, { v: 'gain', label: 'Build muscle' }], o.goal, v => { o.goal = v; o.rate = v === 'gain' ? 0.25 : 0.5; rerender(); })}
    ${o.goal !== 'maintain' ? `<label class="field mt"><span>Goal weight (${wUnit(o.units)})</span><input class="input" type="number" inputmode="decimal" value="${esc(o.target)}" data-in="${A(el => { o.target = el.value; })}"></label>
      <label class="field"><span>Rate: <b>${num(o.rate, 2)}%</b> of body weight per week ≈ <b>${num(kgTo(o.rate / 100 * kg, o.units), 2)} ${wUnit(o.units)}/wk</b></span>
      <input type="range" min="${o.goal === 'gain' ? 0.1 : 0.2}" max="${o.goal === 'gain' ? 0.75 : 1.25}" step="0.05" value="${o.rate}" data-ch="${A(el => { o.rate = Number(el.value); rerender(); })}"></label>
      <p class="muted small">${rateAdvice(o.goal, o.rate)}</p>` : '<p class="muted mt">Targets will track your expenditure to keep your weight steady while you improve body composition and fitness.</p>'}
    <button class="btn block big mt" data-a="${A(next)}">Continue</button>`;
}
function diet() {
  return `<h1 class="ob-title">How you like to eat</h1>
    <div class="field"><span>Diet style</span>${Object.entries(DIETS).map(([k, d]) => `<button class="choice ${o.diet === k ? 'on' : ''}" data-a="${A(() => { o.diet = k; rerender(); })}"><b>${d.label}</b><span>${d.desc}</span></button>`).join('')}</div>
    <label class="field"><span>Protein intake</span>${seg(Object.entries(PROTEIN_LEVELS).map(([k, l]) => ({ v: k, label: l.label })), o.protein, v => { o.protein = v; rerender(); })}</label>
    <p class="muted small">Moderate to high protein helps keep muscle while dieting and build it while gaining.</p>
    <button class="btn block big mt" data-a="${A(next)}">See my plan</button>`;
}
function summary() {
  const p = profileFromForm();
  const kg = p.weightKg;
  const bf = Number(o.bf) || null;
  const tdee = initialTdee({ ...p }, kg);
  const plan = { goal: o.goal, ratePct: o.goal === 'maintain' ? 0 : o.rate, diet: o.diet, protein: o.protein };
  const cal = Math.max(calorieFloor(p), tdee + goalDelta(plan, kg));
  const m = macrosFor(cal, kg, plan, p);
  return `<h1 class="ob-title">Your starting plan</h1>
    <div class="card pad center"><div class="muted small">Daily calories</div><div class="vo2-big">${num(m.cal)}</div>
    <div class="macro-split mt"><div><div class="mval p">${m.p} g</div><div class="mlab">Protein</div></div><div><div class="mval c">${m.c} g</div><div class="mlab">Carbs</div></div><div><div class="mval f">${m.f} g</div><div class="mlab">Fat</div></div></div></div>
    <div class="card pad"><div class="row between"><span>Estimated expenditure</span><b>${num(tdee)} kcal</b></div>
    <div class="row between"><span>Daily ${cal < tdee ? 'deficit' : 'surplus'}</span><b>${num(Math.abs(cal - tdee))} kcal</b></div></div>
    <p class="muted small">Log your food and weigh in most mornings. Each week your check-in recalculates expenditure from real results and adjusts these numbers.</p>
    <button class="btn block big mt" data-a="${A(() => {
      batch(() => {
        setSingle('profile', p);
        setSingle('plan', { ...plan, program: 'coached', checkinDay: new Date().getDay(), startDate: today(), startWeightKg: kg, targetWeightKg: o.target ? toKg(Number(o.target), o.units) : null, initialTdee: tdee });
        put('weights', today(), { date: today(), kg });
        if (bf) put('bodyfat', today(), { date: today(), pct: bf });
        add('checkins', { date: today(), tdee, trendKg: kg, targets: { cal: m.cal, p: m.p, c: m.c, f: m.f }, initial: true });
      });
      if (getAuth()) sync();
      toast('You’re all set!');
    })}">Start tracking</button>`;
}
