// Food logging flows: search, food detail/amount, barcode scan, quick add, AI estimate,
// saved meals, custom foods and recipes.
import { S, list, get, put, add, del, patch, batch, setSingle, pushRecent, apiFetch, getAuth } from '../store.js';
import { A, mount, sheet, sheetHead, toast, icon, seg, confirmBox, promptBox } from '../ui.js';
import { voiceSupported, listen } from '../voice.js';
import { esc, num, r0, r1, uid, debounce, today, prettyDate, sum } from '../util.js';
import { friendFoodsAsFoods, refreshFriendFoods, localSearch, onlineSearch, barcodeLookup, scale, unitOptions, snapshot, recipeFood, COMMON, ETHIOPIAN, ETH_CATS } from '../foods.js';
import { NUTRIENTS, NKEYS, dayEntries } from '../calc.js';
import { pastMealsHTML } from './quick.js';

const cfg = { ai: false };
export function setConfig(c) { Object.assign(cfg, c); }

function mealNames() { return S().meals?.list || ['Breakfast', 'Lunch', 'Dinner', 'Snacks']; }
export function guessMeal() {
  const h = new Date().getHours();
  const m = mealNames();
  if (m.length < 3) return m[0];
  if (h < 10) return m[0];
  if (h < 15) return m[1];
  if (h < 21) return m[2];
  return m[m.length - 1];
}
const kcal = (f, g) => r0((f.per100?.cal || 0) * g / 100);
function defaultAmount(food) {
  const s = food.servings?.[0];
  return s ? { qty: 1, unit: s.label, g: s.g } : { qty: 100, unit: 'g', g: 1 };
}
export function macroLine(n) {
  return `<span class="m p">${r0(n.p)}P</span> <span class="m c">${r0(n.c)}C</span> <span class="m f">${r0(n.f)}F</span>`;
}

export function logFood(food, { date, meal, qty, unit, unitG }) {
  const grams = qty * unitG;
  const snap = snapshot(food);
  const order = Date.now();
  add('entries', { date, meal, t: order, order, food: snap, name: food.name, qty, unit, unitG, grams, n: scale(food.per100, grams) });
  pushRecent(snap);
}

// ---------------- main add sheet ----------------
export function openAdd({ date = today(), meal = guessMeal(), tab = 'search', pick = null } = {}) {
  const s = sheet(render, { full: true, state: { date, meal, tab, q: '', local: [], online: [], loading: false, err: '', added: 0 } });
  const st = s.state;
  refreshFriendFoods();
  const runOnline = debounce(async q => {
    if (q.length < 2) return;
    st.loading = true; renderResults();
    try { const r = await onlineSearch(q); if (st.q === q) { st.online = r; st.err = ''; } }
    catch (e) { st.err = navigator.onLine ? e.message : 'Offline: showing saved foods only'; }
    st.loading = false; renderResults();
  }, 450);

  function onPick(food) {
    if (pick) { s.close(); pick(food); return; }
    openFoodDetail(food, { date: st.date, meal: st.meal, onAdded: () => { st.added++; s.update(); } });
  }
  function foodRow(f) {
    const a = defaultAmount(f);
    const fav = !!get('favorites', f.key);
    return `<button class="food-row" data-a="${A(() => onPick(f))}">
      <div class="grow"><div class="fname">${esc(f.name)}${fav ? ' <span class="star">★</span>' : ''}</div>
      <div class="fsub">${f.brand ? esc(f.brand) + ' · ' : ''}${esc(a.unit === 'g' ? '100 g' : a.unit)}${f.source ? ` · <span class="src">${esc(f.source)}</span>` : ''}</div></div>
      <div class="fcal">${num(kcal(f, a.qty * a.g))}<small>kcal</small></div>
      ${pick ? '' : `<span class="quick-add" data-a="${A((el, e) => { e.stopPropagation(); logFood(f, { date: st.date, meal: st.meal, qty: a.qty, unit: a.unit, unitG: a.g }); st.added++; toast(`Added ${f.name}`); s.update(); })}">${icon('plus', 18)}</span>`}
    </button>`;
  }
  function renderResults() {
    const el = s.body.querySelector('#results');
    if (!el) return;
    mount(el, resultsHTML); // re-mount only the results so the search input keeps focus
  }
  function resultsHTML() {
    if (!st.q) {
      const favs = list('favorites').map(f => f.food).filter(Boolean);
      const rec = S().recents?.list || [];
      const ethList = st.eth ? ETHIOPIAN.filter(f => f.cat === st.eth) : [];
      const eth = `<div class="section-label">Ethiopian food</div><div class="chip-row scroll">${ETH_CATS.map(c => `<button class="chip${st.eth === c.v ? ' on' : ''}" data-a="${A(() => { st.eth = st.eth === c.v ? null : c.v; renderResults(); })}">${esc(c.label)}</button>`).join('')}</div>
        ${ethList.map(foodRow).join('')}`;
      return `${pastMealsHTML(st, n => { st.added += n; s.update(); })}${favs.length ? `<div class="section-label">Favorites</div>${favs.slice(0, 15).map(foodRow).join('')}` : ''}${st.eth ? eth : ''}
        <div class="section-label">Recent</div>${rec.length ? rec.slice(0, 30).map(foodRow).join('') : `<div class="empty">Foods you log show up here. Try searching “chicken” or “banana”.</div>`}
        ${st.eth ? '' : eth}
        <div class="section-label">Common foods</div>${COMMON.slice(0, 12).map(foodRow).join('')}`;
    }
    const localKeys = new Set(st.local.map(f => f.key));
    const online = st.online.filter(f => !localKeys.has(f.key));
    return `${st.local.map(foodRow).join('')}
      ${online.length ? `<div class="section-label">Database</div>${online.map(foodRow).join('')}` : ''}
      ${st.loading ? '<div class="loading"><span class="spinner"></span> Searching databases…</div>' : ''}
      ${st.err ? `<div class="empty">${esc(st.err)}</div>` : ''}
      ${!st.loading && !st.local.length && !online.length ? `<div class="empty">No matches. <button class="link" data-a="${A(() => openCustomFood({ name: st.q }))}">Create “${esc(st.q)}”</button> or try Quick add.</div>` : ''}`;
  }

  function render() {
    const tabs = pick ? [{ v: 'search', label: 'Search' }, { v: 'scan', label: 'Scan' }] : [
      { v: 'search', label: 'Search' }, { v: 'scan', label: 'Scan' }, { v: 'quick', label: 'Quick' },
      { v: 'ai', label: 'AI' }, { v: 'saved', label: 'Saved' },
    ];
    const head = sheetHead(pick ? 'Add ingredient' : 'Log food', s, st.added ? `<button class="btn sm" data-a="${A(() => s.close())}">Done (${st.added})</button>` : '');
    const mealPicker = pick ? '' : `<div class="row meal-pick">
      <select class="select sm" data-ch="${A(el => { st.meal = el.value; })}">${mealNames().map(m => `<option ${m === st.meal ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      <input type="date" class="select sm" value="${st.date}" data-ch="${A(el => { if (el.value) st.date = el.value; })}"></div>`;
    let body = '';
    if (st.tab === 'search') body = `<div class="searchbar">${icon('search', 18)}<input id="q" class="search-in" placeholder="Search foods, brands, recipes" value="${esc(st.q)}" autocomplete="off" enterkeyhint="search"
        data-in="${A(el => { st.q = el.value.trim(); st.local = st.q ? localSearch(st.q) : []; st.online = []; st.err = ''; renderResults(); runOnline(st.q); })}"></div>
      <div id="results">${resultsHTML()}</div>`;
    else if (st.tab === 'scan') body = scanHTML(s, st, f => onPick(f));
    else if (st.tab === 'quick') body = quickHTML(s, st);
    else if (st.tab === 'ai') body = aiHTML(s, st);
    else if (st.tab === 'saved') body = savedHTML(s, st);
    return `${head}<div class="pad-x">${mealPicker}${seg(tabs, st.tab, v => { stopScan(s); st.tab = v; s.update(); if (v === 'search') focusQ(); }, 'tabs')}</div><div class="pad-x">${body}</div>
      ${pick ? '' : `<div class="pad-x row gap mt mb"><button class="btn ghost grow sm" data-a="${A(() => openCustomFood())}">${icon('plus', 16)} Custom food</button><button class="btn ghost grow sm" data-a="${A(() => openRecipe())}">${icon('book', 16)} New recipe</button></div>`}`;
  }
  const focusQ = () => setTimeout(() => s.body.querySelector('#q')?.focus(), 50);
  s.onClose = () => stopScan(s);
  s.afterRender = () => { stopScan(s); if (st.tab === 'scan') startScan(s, st, f => onPick(f)); };
  if (tab === 'search') focusQ();
  return s;
}

// ---------------- food detail / amount editor ----------------
export function openFoodDetail(food, { date = today(), meal = guessMeal(), entry = null, onAdded, pickAmount } = {}) {
  const opts = unitOptions(food);
  let unit = entry ? opts.find(o => o.label === entry.unit) || { label: entry.unit, g: entry.unitG } : (opts[0] || { label: 'g', g: 1 });
  if (entry && !opts.find(o => o.label === unit.label)) opts.unshift(unit);
  const st = { qty: entry ? entry.qty : (unit.label === 'g' ? 100 : 1), unit, meal: entry?.meal || meal, date: entry?.date || date, showAll: false };
  const s = sheet(render, { full: true });
  function grams() { return (Number(st.qty) || 0) * st.unit.g; }
  function nutrientsHTML(n) {
    const keys = NKEYS.filter(k => !['cal', 'p', 'c', 'f'].includes(k) && n[k] != null);
    if (!keys.length) return '<div class="muted small">No micronutrient data for this food.</div>';
    const shown = st.showAll ? keys : keys.slice(0, 6);
    return `<div class="nut-list">${shown.map(k => `<div class="nut"><span>${esc(NUTRIENTS[k]?.label || k)}</span><b>${num(n[k], n[k] < 10 ? 1 : 0)} ${NUTRIENTS[k]?.unit || ''}</b></div>`).join('')}</div>
      ${keys.length > 6 ? `<button class="link" data-a="${A(() => { st.showAll = !st.showAll; s.update(); })}">${st.showAll ? 'Show less' : `Show all ${keys.length} nutrients`}</button>` : ''}`;
  }
  function render() {
    const n = scale(food.per100, grams());
    const fav = get('favorites', food.key);
    const totalMacroCal = (n.p || 0) * 4 + (n.c || 0) * 4 + (n.f || 0) * 9 || 1;
    const right = `<button class="icon-btn ${fav ? 'fav-on' : ''}" data-a="${A(() => { if (fav) del('favorites', food.key); else put('favorites', food.key, { food: snapshot(food) }); s.update(); })}">${icon('star', 20)}</button>`;
    return `${sheetHead(entry ? 'Edit entry' : 'Add food', s, right)}
    <div class="pad">
      <h2 class="food-title">${esc(food.name)}</h2>
      <div class="muted">${food.brand ? esc(food.brand) + ' · ' : ''}${esc(food.source || '')}</div>
      <div class="amount-row">
        <input class="input qty" type="number" inputmode="decimal" step="any" min="0" value="${st.qty}" data-in="${A(el => { st.qty = el.value; live(); })}">
        <select class="select" data-ch="${A(el => { const o = opts[Number(el.value)]; const g0 = grams(); st.unit = o; st.qty = o.serving ? 1 : r1(g0 / o.g) || 1; s.update(); })}">
          ${opts.map((o, i) => `<option value="${i}" ${o.label === st.unit.label ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
      </div>
      <div class="qty-chips">${[0.5, 1, 1.5, 2].map(q => `<button class="chip" data-a="${A(() => { st.qty = st.unit.label === 'g' || st.unit.label === 'ml' ? q * 100 : q; s.update(); })}">${st.unit.label === 'g' || st.unit.label === 'ml' ? q * 100 : q}×</button>`).join('')}</div>
      <div class="card macro-card" id="live">
        <div class="big-cal"><b>${num(r0(n.cal))}</b> kcal <span class="muted small">· ${num(r0(grams()))} g</span></div>
        <div class="macro-split">
          ${['p', 'c', 'f'].map(k => `<div><div class="mval ${k}">${num(r1(n[k]), 1)} g</div><div class="mlab">${{ p: 'Protein', c: 'Carbs', f: 'Fat' }[k]} · ${r0(((n[k] || 0) * (k === 'f' ? 9 : 4)) / totalMacroCal * 100)}%</div></div>`).join('')}
        </div>
      </div>
      ${pickAmount ? '' : `<div class="row gap mt">
        <select class="select grow" data-ch="${A(el => { st.meal = el.value; })}">${mealNames().map(m => `<option ${m === st.meal ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
        <input type="date" class="select" value="${st.date}" data-ch="${A(el => { st.date = el.value || st.date; })}"></div>`}
      <h3 class="mt">Nutrients</h3>
      ${nutrientsHTML(n)}
      <div class="sticky-actions">
        ${entry ? `<button class="btn ghost danger-text" data-a="${A(() => { const old = get('entries', entry.id); del('entries', entry.id); s.close(); toast('Entry deleted', () => put('entries', entry.id, old)); })}">${icon('trash', 18)}</button>` : ''}
        <button class="btn grow" data-a="${A(save)}">${entry ? 'Save' : pickAmount ? 'Use amount' : 'Add to ' + esc(st.meal)}</button>
      </div>
    </div>`;
  }
  function live() {
    const el = s.body.querySelector('#live');
    if (!el) return;
    const n = scale(food.per100, grams());
    el.querySelector('.big-cal b').textContent = num(r0(n.cal));
    el.querySelector('.big-cal .small').textContent = `· ${num(r0(grams()))} g`;
    el.querySelectorAll('.mval').forEach((m, i) => { const k = ['p', 'c', 'f'][i]; m.textContent = `${num(r1(n[k]), 1)} g`; });
  }
  function save() {
    const qty = Number(st.qty);
    if (!(qty > 0)) { toast('Enter an amount'); return; }
    if (pickAmount) { pickAmount({ qty, unit: st.unit.label, unitG: st.unit.g, grams: grams() }); s.close(); return; }
    if (entry) {
      patch('entries', entry.id, { qty, unit: st.unit.label, unitG: st.unit.g, grams: grams(), n: scale(food.per100, grams()), meal: st.meal, date: st.date });
      toast('Saved');
    } else {
      logFood(food, { date: st.date, meal: st.meal, qty, unit: st.unit.label, unitG: st.unit.g });
      toast(`Added to ${st.meal}`);
      onAdded?.();
    }
    s.close();
  }
  return s;
}

// ---------------- barcode scanning ----------------
let zxingLoading = null;
function loadZXing() {
  if (window.ZXing) return Promise.resolve();
  zxingLoading ||= new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = '/vendor/zxing.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('Scanner failed to load')); document.head.appendChild(sc); });
  return zxingLoading;
}
function scanHTML(s, st) {
  return `<div class="scanner"><video id="scan-video" playsinline muted></video><div class="scan-frame"></div>
    <div class="scan-msg" id="scan-msg">${esc(st.scanMsg || 'Point the camera at a barcode')}</div></div>
    <div class="row gap mt"><input class="input grow" id="bc-manual" inputmode="numeric" placeholder="Or type the barcode number" data-enter="${A(el => handleCode(s, st, el.value.trim()))}">
    <button class="btn" data-a="${A(() => handleCode(s, st, s.body.querySelector('#bc-manual').value.trim()))}">Look up</button></div>
    <p class="muted small mt">Camera scanning needs HTTPS (works once the app is hosted). Barcodes are looked up in Open Food Facts and USDA.</p>`;
}
async function handleCode(s, st, code) {
  if (!/^\d{6,14}$/.test(code)) { toast('That doesn’t look like a barcode'); return; }
  stopScan(s);
  const msg = s.body.querySelector('#scan-msg'); if (msg) msg.textContent = `Looking up ${code}…`;
  try {
    const food = await barcodeLookup(code);
    if (food) st.onFound?.(food);
    else {
      const ok = await confirmBox(`No product found for ${code}. Create it as a custom food?`, { ok: 'Create' });
      if (ok) openCustomFood({ barcode: code });
      else startScan(s, st);
    }
  } catch (e) { toast(e.message); startScan(s, st); }
}
async function startScan(s, st, onFound) {
  if (onFound) { st.onFound = onFound; }
  const video = s.body.querySelector('#scan-video');
  const msg = s.body.querySelector('#scan-msg');
  if (!video || s._scanning) return;
  if (!navigator.mediaDevices?.getUserMedia) { if (msg) msg.textContent = 'Camera not available here (needs HTTPS). Type the number below.'; return; }
  s._scanning = true;
  try {
    if ('BarcodeDetector' in window) {
      const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      s._stream = stream; video.srcObject = stream; await video.play();
      const loop = async () => {
        if (!s._scanning) return;
        try { const r = await det.detect(video); if (r[0]) { handleCode(s, st, r[0].rawValue); return; } } catch { }
        requestAnimationFrame(loop);
      };
      loop();
    } else {
      await loadZXing();
      const Z = window.ZXing;
      const hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      const reader = new Z.BrowserMultiFormatReader(hints, 300);
      s._reader = reader;
      await reader.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1280 } } }, video, (result) => {
        if (result && s._scanning) handleCode(s, st, result.getText());
      });
    }
  } catch (e) {
    s._scanning = false;
    if (msg) msg.textContent = e.name === 'NotAllowedError' ? 'Camera permission denied. Allow it in Settings › Safari › Camera.' : 'Camera unavailable. Type the barcode below.';
  }
}
export function stopScan(s) {
  s._scanning = false;
  try { s._reader?.reset(); } catch { }
  s._reader = null;
  s._stream?.getTracks().forEach(t => t.stop());
  s._stream = null;
}

// ---------------- quick add ----------------
function quickHTML(s, st) {
  const q = st.quick ||= { name: '', cal: '', p: '', c: '', f: '' };
  const calc = () => r0((+q.p || 0) * 4 + (+q.c || 0) * 4 + (+q.f || 0) * 9);
  const field = (k, label, ph) => `<label class="field"><span>${label}</span><input class="input" type="${k === 'name' ? 'text' : 'number'}" ${k === 'name' ? '' : 'inputmode="decimal"'} placeholder="${ph}" value="${esc(q[k])}" data-in="${A(el => { q[k] = el.value; const h = s.body.querySelector('#qa-hint'); if (h) h.textContent = calc() ? `Macros add up to ${calc()} kcal` : ''; })}"></label>`;
  return `<div class="card pad">${field('name', 'Name (optional)', 'e.g. Coffee shop muffin')}
    <div class="grid2">${field('cal', 'Calories', 'kcal')}${field('p', 'Protein (g)', '0')}${field('c', 'Carbs (g)', '0')}${field('f', 'Fat (g)', '0')}</div>
    <div class="muted small" id="qa-hint"></div>
    <button class="btn block mt" data-a="${A(() => {
      const cal = q.cal ? +q.cal : calc();
      if (!(cal > 0) && !(+q.p || +q.c || +q.f)) { toast('Enter calories or macros'); return; }
      const order = Date.now();
      add('entries', { date: st.date, meal: st.meal, t: order, order, quick: true, name: q.name || 'Quick add', qty: 1, unit: 'entry', unitG: 0, grams: 0, n: { cal, p: +q.p || 0, c: +q.c || 0, f: +q.f || 0 } });
      st.quick = null; st.added++; toast('Added'); s.update();
    })}">Add to ${esc(st.meal)}</button></div>`;
}

// ---------------- AI estimate (photo AI via the server, or any outside AI via copy/paste JSON) ----------------
export const AI_COPY_PROMPT = `I want to log this meal in my nutrition app. Look at the photo (and my notes, if any) and estimate the nutrition.
Reply with ONLY this JSON and no other text:
{"notes":"one short sentence on your assumptions","items":[{"name":"Shiro wat","portion":"1 cup","grams":240,"cal":300,"p":12,"c":30,"f":14,"fiber":8,"sugar":3,"sodium":700,"satfat":2}]}
Rules:
- one item per food (injera, each wat or stew, sides, drinks, sauces)
- every number is the TOTAL for that portion: cal in kcal; p, c, f, fiber, sugar, satfat in grams; sodium in mg
- judge amounts from the plate, utensils and hands in the photo
- Ethiopian food: a large restaurant injera (~50 cm) is about 200 g, a medium home one about 125 g`;

/** Turn any AI reply (JSON, fenced JSON, or text around JSON) into { items, notes }. */
export function parseAIReply(raw) {
  let txt = String(raw || '').trim().replace(/^\uFEFF/, '');
  const tries = [txt, txt.replace(/```(?:json)?/gi, '').trim()];
  const a = txt.search(/[[{]/), b = Math.max(txt.lastIndexOf('}'), txt.lastIndexOf(']'));
  if (a >= 0 && b > a) tries.push(txt.slice(a, b + 1));
  let obj = null;
  for (const t of tries) { try { obj = JSON.parse(t); break; } catch { } }
  if (obj == null) throw new Error('Could not find JSON in that text. Paste the whole reply.');
  if (Array.isArray(obj)) obj = { items: obj };
  if (!Array.isArray(obj.items)) { const k = Object.keys(obj).find(k => Array.isArray(obj[k])); obj = { ...obj, items: k ? obj[k] : [obj] }; }
  const n = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : 0; };
  const items = obj.items.slice(0, 25).map(it => ({
    name: String(it.name || it.food || it.item || 'Food').slice(0, 80), portion: String(it.portion || it.serving || it.amount || '').slice(0, 80),
    grams: n(it.grams ?? it.g ?? it.weight ?? it.weight_g),
    cal: n(it.cal ?? it.kcal ?? it.calories), p: n(it.p ?? it.protein ?? it.protein_g), c: n(it.c ?? it.carbs ?? it.carbohydrates ?? it.carbs_g), f: n(it.f ?? it.fat ?? it.fat_g),
    fiber: n(it.fiber ?? it.fibre), sugar: n(it.sugar ?? it.sugars), sodium: n(it.sodium ?? it.sodium_mg), satfat: n(it.satfat ?? it.saturated_fat ?? it.sat_fat),
  })).filter(it => it.cal > 0 || it.p + it.c + it.f > 0);
  for (const it of items) if (!it.cal) it.cal = Math.round(it.p * 4 + it.c * 4 + it.f * 9);
  if (!items.length) throw new Error('No foods with calories or macros were found in that reply.');
  return { items, notes: String(obj.notes || obj.note || obj.assumptions || '').slice(0, 300) };
}
const NK = ['cal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium', 'satfat'];

function aiReviewHTML(s, st, ai) {
  const items = ai.result.items;
  const prep = it => { it.g0 ??= it.grams || 0; it.base ??= Object.fromEntries(NK.map(k => [k, it[k] || 0])); it.mult ??= 1; };
  items.forEach(prep);
  const setMult = (it, m) => { it.mult = Math.max(0.05, m); for (const k of NK) it[k] = it.base[k] * it.mult; it.grams = it.g0 * it.mult; s.update(); };
  const setNum = (it, k, v) => { v = Math.max(0, parseFloat(String(v).replace(',', '.')) || 0); it[k] = v; it.base[k] = v / it.mult; if (k !== 'cal' && it.autoCal) { it.cal = Math.round(it.p * 4 + it.c * 4 + it.f * 9); it.base.cal = it.cal / it.mult; } s.update(); };
  const setGrams = (it, g) => { if (!(g > 0)) return; if (!it.g0) { it.g0 = g; it.grams = g; it.mult = 1; s.update(); } else setMult(it, g / it.g0); };
  const on = items.filter(it => !it.skip);
  const tot = Object.fromEntries(NK.map(k => [k, on.reduce((a, it) => a + (it[k] || 0), 0)]));
  const numIn = (it, k, label, cls = '') => `<label class="nut-in ${cls}"><span>${label}</span><input class="input" type="number" inputmode="decimal" min="0" step="any" value="${k === 'cal' || k === 'sodium' ? r0(it[k]) : num(it[k], 1)}" data-ch="${A(el => setNum(it, k, el.value))}"></label>`;
  return `<div class="card pad"><div class="row between"><h3 style="margin:0">Review &amp; edit</h3><span class="pill">${esc(ai.source || 'AI')}</span></div>
    ${ai.result.notes ? `<p class="muted small">${esc(ai.result.notes)}</p>` : ''}
    <div class="ai-total"><b>${r0(tot.cal)}</b> kcal · <span class="m p">${r0(tot.p)}P</span> <span class="m c">${r0(tot.c)}C</span> <span class="m f">${r0(tot.f)}F</span></div>
    <p class="muted small" style="margin:6px 0 0">Fix anything that looks off: tap <b>Edit</b> to change a name or the numbers, or untick a food to leave it out.</p>
    ${items.map((it, i) => `<div class="ai-item${it.skip ? ' off' : ''}${it.edit ? ' editing' : ''}"><label class="check"><input type="checkbox" ${it.skip ? '' : 'checked'} data-ch="${A(el => { it.skip = !el.checked; s.update(); })}"></label>
      <div class="grow">${it.edit
        ? `<input class="input ai-name" value="${esc(it.name)}" placeholder="Food name" data-in="${A(el => { it.name = el.value; })}">
           <input class="input ai-portion mt" value="${esc(it.portion)}" placeholder="Portion, e.g. 1 cup" data-in="${A(el => { it.portion = el.value; })}">`
        : `<div class="fname">${esc(it.name || 'Food')}</div><div class="fsub">${esc(it.portion)}${it.grams ? ` · ${r0(it.grams)} g` : ''}</div><div class="small">${macroLine(it)}</div>`}
        <div class="mult-row">${[0.5, 1, 1.5, 2].map(m => `<button class="chip${Math.abs(it.mult - m) < 0.01 ? ' on' : ''}" data-a="${A(() => setMult(it, m))}">${m === 0.5 ? '½' : m === 1.5 ? '1½' : m}×</button>`).join('')}
          <input class="input g-in" type="number" inputmode="decimal" value="${it.grams ? r0(it.grams) : ''}" placeholder="–" aria-label="grams" data-ch="${A(el => setGrams(it, parseFloat(el.value)))}"><span class="muted small">g</span>
          <button class="chip edit-chip${it.edit ? ' on' : ''}" data-a="${A(() => { it.edit = !it.edit; s.update(); })}">${it.edit ? 'Done' : `${icon('edit', 13)} Edit`}</button></div>
        ${it.edit ? `<div class="nut-grid">${numIn(it, 'cal', 'kcal')}${numIn(it, 'p', 'Protein g', 'p')}${numIn(it, 'c', 'Carbs g', 'c')}${numIn(it, 'f', 'Fat g', 'f')}${numIn(it, 'fiber', 'Fiber g')}${numIn(it, 'sugar', 'Sugar g')}${numIn(it, 'sodium', 'Sodium mg')}${numIn(it, 'satfat', 'Sat fat g')}</div>
          <div class="row between mt"><label class="small row gap" style="gap:6px"><input type="checkbox" ${it.autoCal ? 'checked' : ''} data-ch="${A(el => { it.autoCal = el.checked; if (el.checked) setNum(it, 'p', it.p); })}"> Calories from macros</label>
          <button class="link small danger-text" data-a="${A(() => { items.splice(i, 1); s.update(); })}">${icon('trash', 14)} Remove</button></div>` : ''}</div>
      <div class="fcal">${r0(it.cal)}<small>kcal</small></div></div>`).join('')}
    <button class="btn ghost block mt" data-a="${A(() => { const it = { name: '', portion: '', grams: 0, cal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0, sodium: 0, satfat: 0, edit: true, autoCal: true }; prep(it); items.push(it); s.update(); setTimeout(() => [...s.body.querySelectorAll('.ai-name')].at(-1)?.focus(), 60); })}">${icon('plus', 16)} Add a food the AI missed</button>
    <div class="row gap mt"><button class="btn ghost grow" data-a="${A(() => { ai.result = null; s.update(); })}">Back</button>
    <button class="btn grow" ${on.length ? '' : 'disabled'} data-a="${A(() => {
      const bad = on.find(it => !(it.cal > 0 || it.p + it.c + it.f > 0));
      if (bad) { toast(`Add calories or macros for “${bad.name || 'the new food'}”, or untick it`); bad.edit = true; s.update(); return; }
      batch(() => on.forEach(it => {
        const g = it.grams || 100;
        const per100 = {}; for (const k of NK) per100[k] = (it[k] || 0) / g * 100;
        const label = `${it.portion || 'portion'}${it.mult !== 1 && it.g0 ? ` ×${num(it.mult, 2)}` : ''} (${r0(g)} g)`;
        const food = { key: 'ai:' + uid(), name: (it.name || 'Food').trim(), brand: ai.source || 'AI estimate', per100, servings: [{ label, g }], source: 'AI' };
        logFood(food, { date: st.date, meal: st.meal, qty: 1, unit: label, unitG: g });
      }));
      st.added += on.length; st.ai = null; toast('Meal logged'); s.update();
    })}">Log ${on.length} item${on.length === 1 ? '' : 's'}</button></div></div>`;
}

function aiHTML(s, st) {
  const ai = st.ai ||= { mode: cfg.ai && getAuth() ? 'photo' : 'paste', text: '', image: null, busy: false, result: null, paste: '' };
  if (ai.result) return aiReviewHTML(s, st, ai);
  const modes = seg([{ v: 'photo', label: 'Photo AI' }, { v: 'paste', label: 'Use any AI' }], ai.mode, v => { ai.mode = v; s.update(); }, 'mini');
  if (ai.mode === 'paste') return `${modes}<div class="card pad">
    <h3>${icon('copy', 18)} Use ChatGPT, Gemini or any AI</h3>
    <ol class="steps small">
      <li><b>Copy the prompt</b> below.</li>
      <li>Open your AI app, <b>take a photo</b> of the meal, paste the prompt (add notes if you like) and send.</li>
      <li><b>Copy its whole reply</b> and paste it here, or upload a .json file.</li></ol>
    <button class="btn block" data-a="${A(async () => {
      try { await navigator.clipboard.writeText(AI_COPY_PROMPT); toast('Prompt copied'); }
      catch { ai.showPrompt = true; s.update(); toast('Select the text and copy it'); }
    })}">${icon('copy', 16)} Copy prompt</button>
    <button class="link small mt" data-a="${A(() => { ai.showPrompt = !ai.showPrompt; s.update(); })}">${ai.showPrompt ? 'Hide' : 'Show'} prompt</button>
    ${ai.showPrompt ? `<textarea class="input mono" rows="8" readonly>${esc(AI_COPY_PROMPT)}</textarea>` : ''}
    <div class="section-label" style="margin-top:14px">Paste the AI's reply</div>
    <textarea class="input mono" rows="5" placeholder='{"items":[{"name":"Injera","grams":125,"cal":220,...}]}' data-in="${A(el => { ai.paste = el.value; })}">${esc(ai.paste)}</textarea>
    <div class="row gap mt">
      <label class="btn ghost grow">${icon('upload', 16)} .json file<input type="file" accept=".json,.txt,application/json,text/plain" hidden data-ch="${A(async el => { const f = el.files[0]; if (!f) return; ai.paste = await f.text(); s.update(); })}"></label>
      <button class="btn grow" data-a="${A(() => {
        try { ai.result = parseAIReply(ai.paste); ai.source = 'Outside AI'; s.update(); } catch (e) { toast(e.message); }
      })}">Read reply</button></div>
    <p class="muted small mt">Free. Works offline and without an account. You review everything before it's logged.</p></div>`;
  if (!cfg.ai) return `${modes}<div class="card pad"><h3>${icon('spark', 18)} Photo AI</h3><p class="muted">Photo AI is off on this server${navigator.onLine ? '' : ' (or you’re offline)'}. Use <b>Use any AI</b> instead; it works with any AI app for free.</p></div>`;
  if (!getAuth()) return `${modes}<div class="card pad"><h3>${icon('spark', 18)} Photo AI</h3><p class="muted">Sign in (Friends tab) to use Photo AI, or use <b>Use any AI</b>, which needs no account.</p></div>`;
  const estimate = async () => {
    if (!ai.text.trim() && !ai.image) { toast('Add a photo or describe the meal'); return; }
    if (!navigator.onLine) { toast('Photo AI needs internet. Use “Use any AI” or try again later.'); return; }
    ai.busy = true; s.update();
    try { ai.result = await apiFetch('/api/ai/food', { method: 'POST', body: { text: ai.text, image: ai.image } }); ai.source = ai.image ? 'Photo AI' : 'AI'; if (!ai.result.items?.length) { ai.result = null; toast('No food found. Try a clearer photo or add details.'); } }
    catch (e) { toast(e.message); }
    ai.busy = false; s.update();
  };
  const pickPhoto = A(async el => { const f = el.files[0]; el.value = ''; if (!f) return; try { ai.image = await shrinkImage(f, 1280, 0.82, { allowRaw: true }); } catch (e) { toast(e.message || 'Couldn’t read that image'); } s.update(); });
  // a HEIC sent as-is can't be previewed on browsers that couldn't decode it
  const shown = ai.image && ai.image.startsWith('data:image/jpeg');
  return `${modes}<div class="card pad">
    <label class="photo-pick big">${ai.image ? `${shown ? `<img src="${ai.image}">` : `${icon('photo', 30)}<b>Photo added</b><span class="muted small">This format can’t be previewed here, but the AI can read it</span>`}<span class="retake">${icon('camera', 14)} Retake</span>` : `${icon('camera', 30)}<b>Take a photo</b><span class="muted small">The AI finds each food and estimates portions</span>`}
      <input type="file" accept="image/*" capture="environment" hidden data-ch="${pickPhoto}"></label>
    <div class="row gap mt">
      <label class="btn ghost grow">${icon('photo', 16)} ${ai.image ? 'Choose another' : 'Choose from library'}<input type="file" accept="${IMAGE_ACCEPT}" hidden data-ch="${pickPhoto}"></label>
      ${ai.image ? `<button class="btn ghost" data-a="${A(() => { ai.image = null; s.update(); })}">${icon('x', 16)} Remove</button>` : ''}</div>
    <div class="voice-row mt"><textarea class="input grow ai-desc" rows="2" placeholder="Optional details, e.g. “half injera, extra shiro, 2 tbsp oil” (or just say what you ate)" data-in="${A(el => { ai.text = el.value; })}">${esc(ai.text)}</textarea>
      <button class="icon-btn filled mic-btn ${ai.listening ? 'on' : ''}" aria-label="Say what you ate" data-a="${A(() => {
        if (ai.listening) { ai.stop?.(); return; }
        if (!voiceSupported()) { const ta = s.body.querySelector('.ai-desc'); ta?.focus(); toast('Tap the 🎤 key on your keyboard and say what you ate'); return; }
        ai.listening = true; s.update();
        ai.stop = listen({
          onText: t => { ai.text = t; const ta = s.body.querySelector('.ai-desc'); if (ta) ta.value = t; },
          onEnd: t => { ai.listening = false; ai.stop = null; s.update(); if (t) estimate(); },
          onError: e => { ai.listening = false; s.update(); toast(e.message === 'no-speech-api' ? 'Use the 🎤 key on your keyboard' : e.message); },
        });
      })}">${icon('mic', 20)}</button></div>
    ${ai.listening ? '<p class="small" style="color:var(--danger);margin:4px 0 0">Listening… say something like “two injera and a plate of shiro”</p>' : ''}
    <button class="btn block mt" ${ai.busy ? 'disabled' : ''} data-a="${A(() => estimate())}">${ai.busy ? '<span class="spinner"></span> Looking at your meal…' : `${icon('spark', 16)} Estimate`}</button>
    <p class="muted small mt">Estimates are approximate; adjust portions before logging.</p></div>`;
}
// file extension -> type, for files the picker hands over without one (HEIC on Windows, RAW files…)
const EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', hif: 'image/heif', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', ico: 'image/x-icon', jxl: 'image/jxl' };
const AI_READS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const mimeOf = file => (file.type && file.type.startsWith('image/') ? file.type : EXT_MIME[(file.name || '').split('.').pop().toLowerCase()] || file.type || '').replace('image/jpg', 'image/jpeg');
/** Decode with the browser: <img> first (it respects photo rotation), then createImageBitmap. */
function decodeImage(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    const fail = async () => { URL.revokeObjectURL(url); try { res(await createImageBitmap(blob)); } catch (e) { rej(e); } };
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = fail;
    img.src = url;
  });
}
function drawScaled(img, max, quality) {
  const w = img.naturalWidth || img.width || max, h = img.naturalHeight || img.height || max;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // transparent PNG/GIF -> white, not black
  g.drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return c.toDataURL('image/jpeg', quality);
}
/** Camera RAW (DNG, CR2, NEF, ARW…) and many TIFFs carry a full JPEG preview inside: find the biggest one. */
async function embeddedJpeg(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), starts = [];
  for (let i = 0; i < buf.length - 3 && starts.length < 16; i++)
    if (buf[i] === 0xFF && buf[i + 1] === 0xD8 && buf[i + 2] === 0xFF && [0xDB, 0xE0, 0xE1, 0xC0, 0xC4, 0xEE, 0xFE].includes(buf[i + 3])) starts.push(i);
  let best = null, area = 0;
  for (const s of starts) {
    try { const img = await decodeImage(new Blob([file.slice(s)], { type: 'image/jpeg' })); const a = (img.naturalWidth || img.width) * (img.naturalHeight || img.height); if (a > area) { best?.close?.(); best = img; area = a; } else img.close?.(); } catch { }
  }
  if (!best || area < 160 * 160) throw new Error('no preview');
  return best;
}
const readDataURL = (file, mime) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^;,]*/, 'data:' + mime)); r.onerror = rej; r.readAsDataURL(file); });
/** Any image file -> a JPEG data URL no wider/taller than `max`. Falls back to the original file for formats the AI reads itself. */
export async function shrinkImage(file, max = 1024, quality = 0.82, { allowRaw = false } = {}) {
  const mime = mimeOf(file);
  const typed = mime && mime !== file.type ? new Blob([file], { type: mime }) : file;
  try { return drawScaled(await decodeImage(typed), max, quality); } catch { }
  try { return drawScaled(await embeddedJpeg(file), max, quality); } catch { }
  // e.g. HEIC on a browser that can't show it: the AI can still read it
  if (allowRaw && AI_READS.includes(mime)) {
    if (file.size > 9e6) throw new Error('That photo is too big. Try a screenshot of it.');
    return readDataURL(file, mime);
  }
  throw new Error('Couldn’t read that image. Try a screenshot of it, or a JPG or PNG.');
}
export const IMAGE_ACCEPT = 'image/*,.heic,.heif,.hif,.avif,.webp,.jxl,.tif,.tiff,.bmp,.gif,.svg,.dng,.cr2,.cr3,.nef,.arw,.orf,.rw2,.raf,.pef,.srw';

// ---------------- saved meals + recipes ----------------
function savedHTML(s, st) {
  const meals = list('savedMeals');
  const recs = list('recipes');
  return `<div class="section-label">Saved meals</div>
    ${meals.length ? meals.map(m => `<div class="food-row">
      <div class="grow" data-a="${A(() => { logSavedMeal(m, st.date, st.meal); st.added += m.items.length; toast(`Logged ${m.name}`); s.update(); })}"><div class="fname">${esc(m.name)}</div><div class="fsub">${m.items.length} items · ${macroLine(sumN(m.items))}</div></div>
      <div class="fcal">${r0(sumN(m.items).cal)}<small>kcal</small></div>
      <button class="icon-btn" data-a="${A(async () => { if (await confirmBox(`Delete saved meal “${m.name}”?`, { ok: 'Delete', danger: true })) { del('savedMeals', m.id); s.update(); } })}">${icon('trash', 18)}</button></div>`).join('')
      : '<div class="empty">Save any meal from your diary (meal ⋯ menu) to re-log it in one tap.</div>'}
    <div class="section-label">Recipes</div>
    ${recs.length ? recs.map(r => { const f = recipeFood(r); return f ? `<div class="food-row">
      <div class="grow" data-a="${A(() => openFoodDetail(f, { date: st.date, meal: st.meal, onAdded: () => { st.added++; s.update(); } }))}"><div class="fname">${esc(r.name)}</div><div class="fsub">${r.servings} servings · ${r0(f.per100.cal * f.servings[0].g / 100)} kcal/serving</div></div>
      <button class="icon-btn" data-a="${A(() => openRecipe(r))}">${icon('edit', 18)}</button></div>` : ''; }).join('')
      : '<div class="empty">Build recipes from ingredients and log them by the serving.</div>'}
    <div class="section-label">My foods</div>
    ${list('foods').map(f => `<div class="food-row"><div class="grow" data-a="${A(() => openFoodDetail({ ...f, key: 'cust:' + f.id, source: 'My foods' }, { date: st.date, meal: st.meal }))}"><div class="fname">${esc(f.name)}</div><div class="fsub">${esc(f.brand || '')} ${f.barcode ? '· ' + esc(f.barcode) : ''}</div></div>
      <button class="icon-btn" data-a="${A(() => openCustomFood(f))}">${icon('edit', 18)}</button></div>`).join('') || '<div class="empty">Create foods that aren’t in the database.</div>'}
    ${(() => { const ff = friendFoodsAsFoods(); return ff.length ? `<div class="section-label">Friends’ foods <span class="muted tiny">${ff.length}</span></div>
      ${ff.slice(0, 60).map(f => `<div class="food-row"><div class="grow" data-a="${A(() => openFoodDetail(f, { date: st.date, meal: st.meal }))}"><div class="fname">${esc(f.name)}</div><div class="fsub">${esc(f.brand)} · ${r0((f.per100?.cal || 0) * (f.servings?.[0]?.g || 100) / 100)} kcal/${esc((f.servings?.[0]?.label || '100 g').replace(/\s*\(.*\)$/, ''))}</div></div>
        <button class="icon-btn" aria-label="Save to my foods" data-a="${A(() => { const { key, source, by, byId, id, ...rest } = f; add('foods', { ...rest, brand: rest.brand.replace(/(^| · )(by )?[^·]*$/, '').trim() }); toast('Saved to your foods'); s.update(); })}">${icon('plus', 18)}</button></div>`).join('')}` : ''; })()}`;
}
export function sumN(items) {
  const t = { cal: 0, p: 0, c: 0, f: 0 };
  for (const it of items) for (const k in t) t[k] += it.n?.[k] || 0;
  return t;
}
export function logSavedMeal(m, date, meal) {
  batch(() => m.items.forEach((it, i) => { const order = Date.now() + i; add('entries', { ...it, id: undefined, date, meal, t: order, order }); }));
}

// ---------------- custom food editor ----------------
export function openCustomFood(existing = {}) {
  const isEdit = !!existing.id;
  const sv = existing.servings?.[0];
  const servingG = sv?.g || 100;
  const per = k => existing.per100?.[k] != null ? r1(existing.per100[k] * servingG / 100) : '';
  const f = { name: existing.name || '', brand: existing.brand || '', barcode: existing.barcode || '', servingLabel: sv ? sv.label.replace(/\s*\([^)]*g\)$/, '') : '1 serving', servingG, share: existing.share !== false };
  const vals = {}; for (const k of ['cal', 'p', 'c', 'f', 'fiber', 'sugar', 'satfat', 'sodium', 'chol', 'potassium', 'calcium', 'iron', 'vitc', 'vitd']) vals[k] = per(k);
  const s = sheet(sh => {
    const inp = (obj, k, label, type = 'number') => `<label class="field"><span>${label}</span><input class="input" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${esc(obj[k])}" data-in="${A(el => { obj[k] = el.value; })}"></label>`;
    return `${sheetHead(isEdit ? 'Edit food' : 'Create food', sh)}<div class="pad">
      ${inp(f, 'name', 'Name', 'text')}${inp(f, 'brand', 'Brand (optional)', 'text')}
      <div class="grid2">${inp(f, 'servingLabel', 'Serving name', 'text')}${inp(f, 'servingG', 'Serving weight (g)')}</div>
      <h3 class="mt">Per serving</h3>
      <div class="grid2">${inp(vals, 'cal', 'Calories')}${inp(vals, 'p', 'Protein g')}${inp(vals, 'c', 'Carbs g')}${inp(vals, 'f', 'Fat g')}${inp(vals, 'fiber', 'Fiber g')}${inp(vals, 'sugar', 'Sugar g')}${inp(vals, 'satfat', 'Sat. fat g')}${inp(vals, 'sodium', 'Sodium mg')}
      ${inp(vals, 'chol', 'Cholesterol mg')}${inp(vals, 'potassium', 'Potassium mg')}${inp(vals, 'calcium', 'Calcium mg')}${inp(vals, 'iron', 'Iron mg')}${inp(vals, 'vitc', 'Vitamin C mg')}${inp(vals, 'vitd', 'Vitamin D µg')}</div>
      ${inp(f, 'barcode', 'Barcode (optional)', 'text')}
      <label class="row-btn">${icon('users', 18)}<span class="grow">Share with friends<div class="muted tiny">People you follow and challenge mates can find it in search</div></span><input type="checkbox" class="toggle" ${f.share ? 'checked' : ''} data-ch="${A(el => { f.share = el.checked; })}"></label>
      <div class="sticky-actions">${isEdit ? `<button class="btn ghost danger-text" data-a="${A(async () => { if (await confirmBox('Delete this food?', { ok: 'Delete', danger: true })) { del('foods', existing.id); sh.close(); } })}">${icon('trash', 18)}</button>` : ''}
      <button class="btn grow" data-a="${A(() => {
        const g = Number(f.servingG) || 100;
        if (!f.name.trim()) { toast('Give it a name'); return; }
        if (!(Number(vals.cal) >= 0) || vals.cal === '') { toast('Enter calories'); return; }
        const per100 = {}; for (const k in vals) if (vals[k] !== '' && vals[k] != null) per100[k] = Number(vals[k]) / g * 100;
        const rec = { name: f.name.trim(), brand: f.brand.trim(), barcode: f.barcode.trim() || undefined, share: f.share ? undefined : false, per100, servings: [{ label: `${f.servingLabel || '1 serving'} (${r1(g)} g)`, g }] };
        if (isEdit) put('foods', existing.id, rec); else add('foods', rec);
        toast('Food saved'); sh.close();
      })}">Save food</button></div></div>`;
  }, { full: true });
  return s;
}

// ---------------- recipe builder ----------------
export function openRecipe(existing = null) {
  const r = existing ? JSON.parse(JSON.stringify(existing)) : { name: '', servings: 4, items: [], cookedWeight: '' };
  const s = sheet(sh => {
    const f = recipeFood({ ...r, items: r.items, servings: Number(r.servings) || 1, cookedWeight: Number(r.cookedWeight) || 0 });
    const tot = { cal: 0, p: 0, c: 0, f: 0 };
    for (const it of r.items) for (const k in tot) tot[k] += (it.food.per100?.[k] || 0) * it.grams / 100;
    const per = k => r0(tot[k] / (Number(r.servings) || 1));
    return `${sheetHead(existing ? 'Edit recipe' : 'New recipe', sh)}<div class="pad">
      <label class="field"><span>Recipe name</span><input class="input" value="${esc(r.name)}" data-in="${A(el => { r.name = el.value; })}"></label>
      <div class="grid2"><label class="field"><span>Servings</span><input class="input" type="number" inputmode="decimal" value="${esc(r.servings)}" data-ch="${A(el => { r.servings = el.value; sh.update(); })}"></label>
      <label class="field"><span>Cooked weight g (optional)</span><input class="input" type="number" inputmode="decimal" value="${esc(r.cookedWeight)}" data-ch="${A(el => { r.cookedWeight = el.value; sh.update(); })}"></label></div>
      <div class="card pad mt"><div class="muted small">Per serving</div><div class="big-cal"><b>${per('cal')}</b> kcal</div><div>${macroLine({ p: per('p'), c: per('c'), f: per('f') })}</div></div>
      <h3 class="mt">Ingredients</h3>
      ${r.items.map((it, i) => `<div class="food-row"><div class="grow" data-a="${A(() => openFoodDetail(it.food, { pickAmount: a => { Object.assign(it, { grams: a.grams, qty: a.qty, unit: a.unit }); sh.update(); } }))}">
        <div class="fname">${esc(it.food.name)}</div><div class="fsub">${esc(it.qty)} × ${esc(it.unit)} · ${r0(it.grams)} g</div></div>
        <div class="fcal">${r0((it.food.per100?.cal || 0) * it.grams / 100)}<small>kcal</small></div>
        <button class="icon-btn" data-a="${A(() => { r.items.splice(i, 1); sh.update(); })}">${icon('x', 18)}</button></div>`).join('') || '<div class="empty">Add the ingredients and their amounts.</div>'}
      <button class="btn ghost block mt" data-a="${A(() => openAdd({ pick: food => openFoodDetail(food, { pickAmount: a => { r.items.push({ food: snapshot(food), grams: a.grams, qty: a.qty, unit: a.unit }); sh.update(); } }) }))}">${icon('plus', 16)} Add ingredient</button>
      <div class="sticky-actions">${existing ? `<button class="btn ghost danger-text" data-a="${A(async () => { if (await confirmBox('Delete this recipe?', { ok: 'Delete', danger: true })) { del('recipes', existing.id); sh.close(); } })}">${icon('trash', 18)}</button>` : ''}
      <button class="btn grow" data-a="${A(() => {
        if (!r.name.trim()) { toast('Name your recipe'); return; }
        if (!r.items.length) { toast('Add at least one ingredient'); return; }
        const rec = { name: r.name.trim(), servings: Number(r.servings) || 1, cookedWeight: Number(r.cookedWeight) || 0, items: r.items };
        if (existing) put('recipes', existing.id, rec); else add('recipes', rec);
        toast('Recipe saved'); sh.close();
      })}">Save recipe</button></div></div>`;
  }, { full: true });
  return s;
}

// Save a diary meal as a reusable saved meal.
export async function saveMealFrom(date, meal) {
  const items = dayEntries(date).filter(e => e.meal === meal);
  if (!items.length) { toast('Nothing to save'); return; }
  const name = await promptBox('Name this meal', { value: `${meal} favorite` });
  if (!name) return;
  add('savedMeals', { name, items: items.map(({ id, u, t, order, date: _d, meal: _m, ...rest }) => rest) });
  toast('Meal saved');
}
