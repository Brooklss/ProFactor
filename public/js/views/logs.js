// Quick-log sheets: weight, body fat, measurements, water, steps, notes, check-in review, fasting.
import { S, list, get, put, del, setSingle, add } from '../store.js';
import { A, sheet, sheetHead, toast, icon, confirmBox, seg } from '../ui.js';
import { phone, stepSource } from '../steps.js';
import { onAndroid } from './android.js';
import { openHealth } from './health.js';
import { esc, num, r0, r1, today, prettyDate, kgTo, toKg, wUnit, mlTo, toMl, waterUnit, lenUnit, cmTo, toCm, mmss, timeStr, dayDiff, addDays } from '../util.js';
import { goalNoteHTML } from './goal.js';
import { buildCheckin, trendOn, latestCheckin, NKEYS, WATER_EVENTS, waterEvents, waterShiftKg, pauseEnd, waterNote } from '../calc.js';

const units = () => S().profile?.units || 'imperial';

export function openWeight(date = today()) {
  const u = units();
  const ex = get('weights', date);
  const bf = get('bodyfat', date);
  const st = { date, w: ex ? r1(kgTo(ex.kg, u)) : (trendOn(date) ? r1(kgTo(trendOn(date), u)) : ''), bf: bf?.pct ?? '' };
  const s = sheet(sh => {
    const recent = list('weights').sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10);
    return `${sheetHead('Log weight', sh)}<div class="pad">
      <div class="big-input"><input id="w-in" type="number" inputmode="decimal" step="0.1" value="${esc(st.w)}" data-in="${A(el => { st.w = el.value; })}"><span>${wUnit(u)}</span></div>
      <div class="grid2 mt"><label class="field"><span>Date</span><input class="input" type="date" value="${st.date}" data-ch="${A(el => { st.date = el.value || st.date; })}"></label>
      <label class="field"><span>Body fat % (optional)</span><input class="input" type="number" inputmode="decimal" step="0.1" value="${esc(st.bf)}" data-in="${A(el => { st.bf = el.value; })}"></label></div>
      <button class="btn block mt" data-a="${A(() => {
        const v = Number(st.w);
        if (!(v > 20 && v < 1000)) { toast('Enter a valid weight'); return; }
        put('weights', st.date, { date: st.date, kg: toKg(v, u) });
        if (st.bf !== '' && Number(st.bf) > 2) put('bodyfat', st.date, { date: st.date, pct: Number(st.bf) });
        toast('Weight logged'); sh.close();
      })}">Save</button>
      <p class="muted small mt">Weigh in daily if you can — first thing in the morning, after the bathroom. The trend line smooths out water swings, so daily noise won't throw off your numbers.</p>
      ${waterRowHTML(u, () => openWaterEvents(() => sh.update()))}
      <h3 class="mt">Recent</h3>
      ${recent.map(w => `<div class="list-row"><span>${prettyDate(w.date)}</span><b>${num(kgTo(w.kg, u), 1)} ${wUnit(u)}</b><button class="icon-btn" data-a="${A(() => { del('weights', w.date); sh.update(); })}">${icon('trash', 16)}</button></div>`).join('') || '<div class="empty">No weigh-ins yet</div>'}
    </div>`;
  });
  setTimeout(() => s.body.querySelector('#w-in')?.select(), 320);
  return s;
}

export function addWater(date, ml) {
  const cur = get('water', date)?.ml || 0;
  put('water', date, { date, ml: Math.max(0, cur + ml) });
}
export function openWater(date = today()) {
  const u = units();
  sheet(sh => {
    const cur = get('water', date)?.ml || 0;
    const goal = S().settings.waterGoalMl || 2500;
    const steps = u === 'metric' ? [250, 500, 750] : [236.6, 473.2, 709.8];
    return `${sheetHead('Water', sh)}<div class="pad center">
      <div class="water-big">${num(mlTo(cur, u))} <small>/ ${num(mlTo(goal, u))} ${waterUnit(u)}</small></div>
      <div class="minibar big"><div style="width:${Math.min(100, cur / goal * 100)}%;background:var(--water)"></div></div>
      <div class="row gap mt wrap center">${steps.map(ml => `<button class="btn ghost" data-a="${A(() => { addWater(date, ml); sh.update(); })}">+${num(mlTo(ml, u))} ${waterUnit(u)}</button>`).join('')}
      <button class="btn ghost" data-a="${A(() => { addWater(date, -steps[0]); sh.update(); })}">−${num(mlTo(steps[0], u))}</button></div>
    </div>`;
  });
}
export function openSteps(date = today()) {
  const st = { n: get('steps', date)?.n || '' };
  sheet(sh => `${sheetHead('Steps', sh)}<div class="pad">
    <div class="big-input"><input type="number" inputmode="numeric" value="${esc(st.n)}" data-in="${A(el => { st.n = el.value; })}"><span>steps</span></div>
    <button class="btn block mt" data-a="${A(() => { put('steps', date, { date, n: Math.max(0, Math.round(Number(st.n) || 0)) }); toast('Steps saved'); sh.close(); })}">Save</button>
    ${/health|part/.test(get('steps', date)?.src) ? `<p class="muted small mt">This count came from ${stepSource(get('steps', date))}. The next one replaces it.</p>`
      : onAndroid() ? (phone.on ? '' : `<button class="btn ghost block mt" data-a="${A(() => { sh.close(); openHealth(); })}">${icon('walk', 16)} Get steps from my phone</button>`)
        : '<p class="muted small mt">Tip: steps can arrive from Apple Health every day. Set it up in Settings › Connect Apple Health.</p>'}</div>`);
}

export const MEASURES = { waist: 'Waist', hips: 'Hips', chest: 'Chest', neck: 'Neck', arm: 'Arm', thigh: 'Thigh', calf: 'Calf' };
export function openMeasurements(date = today()) {
  const u = units();
  const ex = get('measurements', date) || {};
  const st = {}; for (const k in MEASURES) st[k] = ex[k] ? r1(cmTo(ex[k], u)) : '';
  sheet(sh => `${sheetHead('Body measurements', sh)}<div class="pad">
    <div class="grid2">${Object.entries(MEASURES).map(([k, l]) => `<label class="field"><span>${l} (${lenUnit(u)})</span><input class="input" type="number" inputmode="decimal" step="0.1" value="${esc(st[k])}" data-in="${A(el => { st[k] = el.value; })}"></label>`).join('')}</div>
    <button class="btn block mt" data-a="${A(() => {
      const rec = { date }; let any = false;
      for (const k in MEASURES) if (Number(st[k]) > 0) { rec[k] = toCm(Number(st[k]), u); any = true; }
      if (!any) { toast('Enter at least one measurement'); return; }
      put('measurements', date, rec); toast('Saved'); sh.close();
    })}">Save</button></div>`);
}

export function openNote(date) {
  const st = { t: get('notes', date)?.text || '' };
  sheet(sh => `${sheetHead('Day note', sh)}<div class="pad">
    <textarea class="input" rows="5" placeholder="How did today go? Sleep, stress, cravings, training…" data-in="${A(el => { st.t = el.value; })}">${esc(st.t)}</textarea>
    <button class="btn block mt" data-a="${A(() => { if (st.t.trim()) put('notes', date, { date, text: st.t.trim() }); else del('notes', date); sh.close(); })}">Save</button></div>`);
}

// ---------- weekly check-in ----------
export function openCheckin() {
  const ck = buildCheckin();
  const u = units();
  sheet(sh => {
    const d = (a, b) => b == null ? '' : `<span class="delta ${a - b >= 0 ? 'up' : 'down'}">${a - b >= 0 ? '+' : ''}${num(a - b)}</span>`;
    return `${sheetHead('Weekly check-in', sh)}<div class="pad">
      <p class="muted">Your coach looked at the last week of logging and weigh-ins and updated your plan.</p>
      <div class="stat-grid">
        <div class="stat"><div class="stat-l">Expenditure</div><div class="stat-v">${num(ck.tdee)} <small>kcal</small></div>${d(ck.tdee, ck.prevTdee)}</div>
        <div class="stat"><div class="stat-l">Trend weight</div><div class="stat-v">${ck.trendKg ? num(kgTo(ck.trendKg, u), 1) : '–'} <small>${wUnit(u)}</small></div>
          ${ck.weekChangeKg != null ? `<span class="delta">${ck.weekChangeKg >= 0 ? '+' : ''}${num(kgTo(ck.weekChangeKg, u), 2)} ${wUnit(u)}/wk</span>` : ''}</div>
        <div class="stat"><div class="stat-l">Avg intake (7d)</div><div class="stat-v">${ck.avgIntake ? num(ck.avgIntake) : '–'} <small>kcal</small></div><span class="muted small">${ck.loggedDays}/7 days logged</span></div>
        <div class="stat"><div class="stat-l">Data quality</div><div class="stat-v">${ck.quality}<small>%</small></div></div>
      </div>
      <h3 class="mt">New daily targets</h3>
      <div class="card pad targets-new">
        <div><b>${num(ck.targets.cal)}</b> kcal ${d(ck.targets.cal, ck.prevTargets?.cal)}</div>
        <div><span class="m p">${ck.targets.p}g protein</span> · <span class="m c">${ck.targets.c}g carbs</span> · <span class="m f">${ck.targets.f}g fat</span></div>
      </div>
      ${ck.water ? `<p class="small mt">${icon('drop', 14)} ${Math.abs(ck.water.kg) >= 0.05 ? `Trend weight leaves out about <b>${ck.water.kg > 0 ? '+' : ''}${num(kgTo(ck.water.kg, u), 1)} ${wUnit(u)}</b> of water (${esc(ck.water.labels.join(', '))}).` : ''} ${ck.water.holding ? 'Your expenditure is held steady while the water settles, so this week’s scale jump doesn’t change your targets.' : ''}</p>` : ''}
      ${ck.quality < 50 ? '<p class="warn-text small mt">Not much data this week, so changes are small. Log every day and weigh in most mornings for sharper estimates.</p>' : ''}
      ${goalNoteHTML()}
      <button class="btn block mt" data-a="${A(() => { add('checkins', ck); toast('Plan updated'); sh.close(); })}">Apply new targets</button>
    </div>`;
  });
}

// ---------- water-weight events (creatine, low-carb, illness...) ----------
/** One row for the weight sheet and Progress: what's being adjusted now, tap to manage. */
export function waterRowHTML(u, open) {
  const n = waterNote();
  const sub = n ? [Math.abs(n.kg) >= 0.05 ? `${n.kg > 0 ? '+' : ''}${num(kgTo(n.kg, u), 1)} ${wUnit(u)} water left out` : '', n.holding ? 'expenditure on hold' : ''].filter(Boolean).join(' · ') : 'Creatine, low-carb, illness, travel…';
  return `<button class="list-row" style="width:100%" data-a="${A(open)}">${icon('drop', 16)}<span class="grow" style="text-align:left">Water weight${n ? ` · ${esc(n.labels.join(', ') || 'adjusting')}` : ''}<br><span class="muted small">${sub}</span></span>${icon('chevR', 16)}</button>`;
}
function eventStatus(e, u) {
  const T = WATER_EVENTS[e.kind];
  if (T.mode === 'pause') {
    const end = pauseEnd(e), going = !e.end && !T.days;
    return going ? `Ignoring weigh-ins since ${prettyDate(e.date)} · still going` : `Ignoring weigh-ins ${prettyDate(e.date)} – ${prettyDate(end)}${end >= today() ? '' : ' · done'}`;
  }
  const w = waterShiftKg(e), amt = `${w.kg > 0 ? '+' : ''}${num(kgTo(w.kg, u), 1)} ${wUnit(u)}`;
  if (w.how === 'manual') return `${amt} water (your number) · from ${prettyDate(e.date)}`;
  if (w.how === 'measured') return `${amt} water, measured from your weigh-ins · from ${prettyDate(e.date)}`;
  const ready = addDays(e.date, (e.days || T.days) + 10);
  return `Using a typical ${amt} until it can be measured (around ${prettyDate(ready)}) · from ${prettyDate(e.date)}`;
}
export function openWaterEvents(onDone) {
  const u = units();
  const st = { step: 'list', kind: null, date: today(), end: '', size: 'auto', amt: '' };
  const s = sheet(sh => {
    if (st.step === 'pick') return `${sheetHead('What changed?', sh)}<div class="pad">
      ${Object.entries(WATER_EVENTS).map(([k, T]) => `<button class="list-row" style="width:100%" data-a="${A(() => { st.kind = k; st.step = 'form'; st.date = today(); st.end = ''; st.size = 'auto'; st.amt = ''; sh.update(); })}"><span class="grow" style="text-align:left"><b>${esc(T.label)}</b><br><span class="muted small">${esc(T.desc)}</span></span>${icon('chevR', 16)}</button>`).join('')}
      <button class="btn ghost block mt" data-a="${A(() => { st.step = 'list'; sh.update(); })}">Back</button></div>`;
    if (st.step === 'form') {
      const T = WATER_EVENTS[st.kind];
      return `${sheetHead(T.label, sh)}<div class="pad">
        <p class="muted">${esc(T.desc)}</p>
        <label class="field mt"><span>${T.mode === 'shift' ? 'Started on' : 'From'}</span><input class="input" type="date" max="${today()}" value="${st.date}" data-ch="${A(el => { st.date = el.value || st.date; })}"></label>
        ${T.mode === 'pause' ? `<label class="field mt"><span>Until (optional)</span><input class="input" type="date" value="${esc(st.end)}" data-ch="${A(el => { st.end = el.value; })}"></label>
          <p class="muted small">${T.days ? `Leave empty for ${T.days} days.` : 'Leave empty while it’s still going, and tap “It’s over” later.'} Weigh-ins in this window are ignored and your expenditure is held.</p>`
        : `<div class="mt">${seg([{ v: 'auto', label: 'Measure it for me' }, { v: 'manual', label: 'I know the amount' }], st.size, v => { st.size = v; sh.update(); })}</div>
          ${st.size === 'manual' ? `<div class="big-input mt"><input type="number" inputmode="decimal" step="0.1" placeholder="${num(kgTo(T.kg, u), 1)}" value="${esc(st.amt)}" data-in="${A(el => { st.amt = el.value; })}"><span>${wUnit(u)}</span></div>` : ''}
          <p class="muted small mt">${st.size === 'auto' ? `Keep weighing in. Once there’s a week of weigh-ins after the water settles, ProFactor compares the scale before and after, takes out what your calories explain, and treats the rest as water. Until then it uses a typical ${num(kgTo(T.kg, u), 1)} ${wUnit(u)}.` : 'The scale will be treated as this much heavier (or lighter) than your real weight from now on.'} Your expenditure is held for the first ${(T.days || 7) + 7} days.</p>`}
        <button class="btn block mt" data-a="${A(() => {
          const rec = { kind: st.kind, date: st.date };
          if (T.mode === 'pause' && st.end) { if (st.end < st.date) { toast('The end is before the start'); return; } rec.end = st.end; }
          if (T.mode === 'shift' && st.size === 'manual') {
            const v = Number(st.amt);
            if (!(v > 0 && v < 10)) { toast('Enter how much water, e.g. 1.5'); return; }
            rec.kg = T.dir * toKg(v, u);
          }
          add('waterEvents', rec); toast('Saved. Your targets will account for it'); st.step = 'list'; sh.update(); onDone?.();
        })}">Save</button>
        <button class="btn ghost block mt" data-a="${A(() => { st.step = 'pick'; sh.update(); })}">Back</button></div>`;
    }
    const evs = waterEvents().slice().reverse();
    return `${sheetHead('Water weight', sh)}<div class="pad">
      <p class="muted">Some things move the scale without changing fat or muscle. Mark them here so your weekly check-in doesn’t mistake water for eating more or less than you burn. Your scale weight and chart stay as they are.</p>
      <button class="btn block mt" data-a="${A(() => { st.step = 'pick'; sh.update(); })}">${icon('plus', 16)} Add</button>
      ${evs.length ? `<h3 class="mt">Yours</h3>${evs.map(e => {
        const T = WATER_EVENTS[e.kind], open = T.mode === 'pause' && !e.end && !T.days;
        return `<div class="list-row"><span class="grow"><b>${esc(T.label)}</b><br><span class="muted small">${esc(eventStatus(e, u))}</span></span>
          ${open ? `<button class="chip" data-a="${A(() => { put('waterEvents', e.id, { ...e, end: today() }); toast('Back to normal'); sh.update(); onDone?.(); })}">It’s over</button>` : ''}
          <button class="icon-btn" data-a="${A(async () => { if (await confirmBox(`Remove “${T.label}”? Your expenditure will be recalculated without it.`)) { del('waterEvents', e.id); sh.update(); onDone?.(); } })}">${icon('trash', 16)}</button></div>`;
      }).join('')}` : ''}
      <p class="muted small mt">Things that don’t need this: protein powder, vitamins, caffeine and pre-workout (no real water effect), and anything with calories, which you log as food.</p>
    </div>`;
  });
  return s;
}

// ---------- fasting ----------
export const FAST_PRESETS = [{ h: 13, l: '13:11' }, { h: 16, l: '16:8' }, { h: 18, l: '18:6' }, { h: 20, l: '20:4' }, { h: 24, l: '24h' }, { h: 36, l: '36h' }];
export function openFasting() {
  const s = sheet(sh => {
    const f = S().fastActive;
    const hist = list('fasts').sort((a, b) => b.start - a.start).slice(0, 8);
    if (f) {
      const el = (Date.now() - f.start) / 1000, goal = f.hours * 3600;
      return `${sheetHead('Fasting', sh)}<div class="pad center">
        <div class="fast-timer">${mmss(el)}</div><div class="muted">of ${f.hours}h goal · started ${timeStr(f.start)}</div>
        <div class="minibar big mt"><div style="width:${Math.min(100, el / goal * 100)}%;background:var(--accent)"></div></div>
        <p class="muted small mt">${fastStage(el / 3600)}</p>
        <button class="btn block mt" data-a="${A(() => { add('fasts', { start: f.start, end: Date.now(), hours: f.hours }); setSingle('fastActive', null); toast('Fast ended'); sh.update(); })}">End fast</button>
        <button class="btn ghost block mt" data-a="${A(async () => { if (await confirmBox('Cancel this fast without saving?')) { setSingle('fastActive', null); sh.update(); } })}">Cancel</button></div>`;
    }
    return `${sheetHead('Fasting', sh)}<div class="pad">
      <p class="muted">Pick a fasting window. Timer keeps running in the background.</p>
      <div class="grid3">${FAST_PRESETS.map(p => `<button class="btn ghost" data-a="${A(() => { setSingle('fastActive', { start: Date.now(), hours: p.h }); sh.update(); })}">${p.l}</button>`).join('')}</div>
      <h3 class="mt">History</h3>
      ${hist.map(h => `<div class="list-row"><span>${new Date(h.start).toLocaleDateString()}</span><b>${r1((h.end - h.start) / 36e5)}h</b><span class="muted small">${(h.end - h.start) / 36e5 >= h.hours ? '✓ goal' : ''}</span></div>`).join('') || '<div class="empty">No fasts yet</div>'}
    </div>`;
  });
  const iv = setInterval(() => { if (s.closed) clearInterval(iv); else if (S().fastActive) s.update(); }, 1000);
}
export function fastStage(h) {
  if (h < 4) return 'Digesting your last meal.';
  if (h < 12) return 'Blood sugar settling; body shifting toward stored energy.';
  if (h < 18) return 'Fat burning ramps up.';
  if (h < 24) return 'Deep fasted state. Stay hydrated, add electrolytes.';
  return 'Extended fast. Break it gently with protein and veggies.';
}
