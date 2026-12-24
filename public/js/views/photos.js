// Pick a photo for any exercise: other library photos, a free Wikimedia Commons search,
// a Google Images search (copy the picture or its link, then paste it here) or your own photo.
import { S, put, del } from '../store.js';
import { A, sheet, sheetHead, toast, icon } from '../ui.js';
import { esc } from '../util.js';
import { picImg } from '../pics.js';
import { exerciseMap, photoKey, customPhoto, loadExtLibrary, extLoaded } from '../lift.js';

const SIZE = 360;
/** Draw any image source to a small JPEG data URL (so it syncs and works offline). */
function toDataURL(img) {
  const k = Math.min(1, SIZE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
const blobToImg = blob => new Promise((res, rej) => { const u = URL.createObjectURL(blob); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Not an image')); }; im.src = u; });
/** Download and shrink a web image; if the site blocks that, keep its link instead. */
async function fromUrl(url) {
  try {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error();
    const b = await r.blob();
    if (!b.type.startsWith('image/')) throw new Error();
    return { img: toDataURL(await blobToImg(b)) };
  } catch {
    // check it at least loads as an image
    await new Promise((res, rej) => { const im = new Image(); im.onload = res; im.onerror = () => rej(new Error('That link isn’t an image. Long-press the picture and choose “Copy Image” or “Copy Image Address”.')); im.src = url; });
    return { url };
  }
}

const words = s => String(s).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2);
function libraryMatches(q, limit = 18) {
  const qw = new Set(words(q));
  if (!qw.size) return [];
  const out = [];
  for (const e of exerciseMap().values()) {
    if (!e.imgs?.length) continue;
    const ew = words(e.name), hit = ew.filter(w => qw.has(w)).length;
    if (hit) out.push({ e, sc: hit / Math.max(qw.size, ew.length) });
  }
  return out.sort((a, b) => b.sc - a.sc).slice(0, limit).map(x => x.e);
}
async function commonsSearch(q) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  Object.entries({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '24', gsrsearch: `${q} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '360' })
    .forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u);
  const j = await r.json();
  return Object.values(j.query?.pages || {}).map(p => p.imageinfo?.[0]).filter(i => i?.thumburl && /jpeg|png|webp/.test(i.mime || '')).map(i => ({ thumb: i.thumburl, full: i.thumburl }));
}

export function openPhotoPicker(name, onDone) {
  const st = { q: name.replace(/\(.*?\)/g, '').trim(), web: null, busy: false, saving: false, link: '' };
  const save = async (fn, src) => {
    if (st.saving) return;
    st.saving = true; s.update();
    try {
      const rec = await fn();
      put('exphotos', photoKey(name), { name, ...rec, src });
      toast('Photo saved');
      s.close(); onDone?.();
    } catch (e) { toast(e.message || 'Could not use that image'); st.saving = false; s.update(); }
  };
  const searchWeb = async () => {
    if (!navigator.onLine) return toast('Searching needs internet');
    st.busy = true; s.update();
    try { st.web = await commonsSearch(st.q); if (!st.web.length) toast('Nothing found. Try fewer words or Google Images.'); }
    catch { toast('Search failed. Try again.'); st.web = []; }
    st.busy = false; s.update();
  };
  const pasteImage = async () => {
    try {
      if (!navigator.clipboard?.read) throw new Error('paste-unsupported');
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find(t => t.startsWith('image/'));
        if (type) return save(async () => ({ img: toDataURL(await blobToImg(await it.getType(type))) }), 'paste');
        if (it.types.includes('text/plain')) { const t = (await (await it.getType('text/plain')).text()).trim(); if (/^https?:\/\//.test(t)) return save(() => fromUrl(t), 'link'); }
      }
      toast('No picture on the clipboard. In Google, long-press the image and choose “Copy”.');
    } catch (e) {
      toast(e.message === 'paste-unsupported' ? 'Paste the image link in the box below instead' : 'Allow paste when asked, or paste the link below');
    }
  };
  const cur = customPhoto(name);
  const s = sheet(s => {
    const lib = extLoaded() ? libraryMatches(st.q).filter(e => e.name.toLowerCase() !== name.toLowerCase()) : [];
    const thumb = (src, fn, label = '') => `<button class="pp-thumb" ${st.saving ? 'disabled' : ''} data-a="${A(fn)}" title="${esc(label)}">${picImg(src, { small: true, alt: label, extra: ' referrerpolicy="no-referrer"' })}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
    return `${sheetHead('Exercise photo', s)}<div class="pad">
      <div class="muted small" style="margin-bottom:8px">For <b>${esc(name)}</b>${st.saving ? ' · saving…' : ''}</div>
      <div class="row gap"><input class="input grow" value="${esc(st.q)}" enterkeyhint="search" data-in="${A(el => { st.q = el.value; })}" data-enter="${A(searchWeb)}">
        <button class="btn" ${st.busy ? 'disabled' : ''} data-a="${A(searchWeb)}">${st.busy ? '<span class="spinner"></span>' : icon('search', 18)}</button></div>

      <div class="section-label">Google Images</div>
      <div class="card pad"><ol class="small steps-list" style="margin:0 0 10px;padding-left:18px">
        <li>Tap <b>Search Google</b> and find a picture you like.</li>
        <li>Long-press it and choose <b>Copy</b> (or <b>Copy Image Address</b>).</li>
        <li>Come back here and tap <b>Paste</b>.</li></ol>
        <div class="row gap"><a class="btn ghost grow" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(st.q + ' exercise')}" target="_blank" rel="noopener noreferrer">${icon('search', 16)} Search Google</a>
          <button class="btn grow" data-a="${A(pasteImage)}">${icon('copy', 16)} Paste</button></div>
        <div class="row gap mt"><input class="input grow" placeholder="…or paste an image link" value="${esc(st.link)}" data-in="${A(el => { st.link = el.value.trim(); })}">
          <button class="btn ghost" data-a="${A(() => /^https?:\/\//.test(st.link) ? save(() => fromUrl(st.link), 'link') : toast('Paste a link that starts with http'))}">Use</button></div></div>

      ${st.web ? `<div class="section-label">Free photos <span class="muted tiny">Wikimedia Commons</span></div>
        ${st.web.length ? `<div class="pp-grid">${st.web.map(w => thumb(w.thumb, () => save(() => fromUrl(w.full), 'commons'))).join('')}</div>` : '<div class="muted small">No results.</div>'}` : ''}

      ${lib.length ? `<div class="section-label">From similar exercises</div><div class="pp-grid">${lib.map(e => thumb(e.imgs[0], () => save(async () => ({ imgs: e.imgs.slice(0, 2), url: e.imgs[0] }), 'library'), e.name)).join('')}</div>` : ''}

      <div class="section-label">Your own</div>
      <label class="btn ghost block">${icon('camera', 16)} Take or choose a photo<input type="file" accept="image/*" hidden data-ch="${A(el => { const f = el.files[0]; if (f) save(async () => ({ img: toDataURL(await blobToImg(f)) }), 'upload'); })}"></label>
      ${cur ? `<button class="btn ghost block mt danger-text" data-a="${A(() => { del('exphotos', photoKey(name)); toast('Back to the default photo'); s.close(); onDone?.(); })}">Remove my photo</button>` : ''}
    </div>`;
  }, { full: true });
  if (!extLoaded()) loadExtLibrary().then(() => s.update());
}
