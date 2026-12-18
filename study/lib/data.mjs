// Loading meal sets for the study. A set is a folder with meals.csv (+ photos next to it).
import fs from 'node:fs';
import path from 'node:path';

/** RFC 4180-ish CSV parser (quoted fields, "" escapes, CRLF). Returns rows of strings. */
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x !== '')) rows.push(row);
  return rows;
}

const esc = v => (/[",\n\r]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
export const toCSV = (header, objs) => [header.join(','), ...objs.map(o => header.map(h => esc(o[h])).join(','))].join('\n') + '\n';

export const MEAL_COLUMNS = ['id', 'photo', 'description', 'kcal', 'protein', 'carbs', 'fat', 'mass_g', 'group', 'notes'];

/** Read <dir>/meals.csv into meal objects with numbers parsed and photo paths resolved. */
export function loadSet(dir) {
  const file = path.join(dir, 'meals.csv');
  if (!fs.existsSync(file)) throw new Error(`No meals.csv in ${dir}`);
  const [header, ...rows] = parseCSV(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const h = header.map(s => s.trim().toLowerCase());
  for (const need of ['id', 'kcal']) if (!h.includes(need)) throw new Error(`${file}: missing column "${need}"`);
  const num = v => (v === undefined || String(v).trim() === '' ? NaN : Number(v));
  const meals = rows.map((r, i) => {
    const o = Object.fromEntries(h.map((k, j) => [k, (r[j] ?? '').trim()]));
    const photo = o.photo ? path.resolve(dir, o.photo) : null;
    if (photo && !fs.existsSync(photo)) throw new Error(`${file} row ${i + 2}: photo not found: ${o.photo}`);
    return {
      id: o.id, set: path.basename(dir), photo, description: o.description || '',
      kcal: num(o.kcal), protein: num(o.protein), carbs: num(o.carbs), fat: num(o.fat), mass: num(o.mass_g),
      group: o.group || path.basename(dir), notes: o.notes || '',
    };
  }).filter(m => m.id && Number.isFinite(m.kcal) && m.kcal > 0);
  const ids = new Set();
  for (const m of meals) { if (ids.has(m.id)) throw new Error(`${file}: duplicate id ${m.id}`); ids.add(m.id); }
  return meals;
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' };
/** Photo -> Gemini inline_data part. */
export function imagePart(file) {
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(`Unsupported photo type: ${file} (use JPG, PNG, WebP or HEIC)`);
  const buf = fs.readFileSync(file);
  if (buf.length > 15e6) throw new Error(`Photo too large (${(buf.length / 1e6).toFixed(1)} MB): ${file}. Export it at ≤ 2000 px.`);
  return { inline_data: { mime_type: mime, data: buf.toString('base64') } };
}
