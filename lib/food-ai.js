// The meal-estimate prompt, response schema and cleanup, shared by the server and the accuracy study (study/),
// so the study measures exactly what the app sends.
export const AI_PROMPT = text => `Estimate the nutrition of this meal so it can be logged in a food diary.${text ? `\nThe user adds: "${String(text).slice(0, 2000)}"` : '\nUse the photo only.'}
Split it into separate food items (e.g. injera, each wat/stew, side, drink). For each item give a short name, a realistic portion description, its weight in grams, and the TOTAL nutrition for that portion: calories (kcal), protein, carbs, fat, fiber, sugar, saturated fat (grams) and sodium (mg).
Use the plate size, utensils and hands in the photo to judge amounts. Recognise Ethiopian and Eritrean food: injera (a large ~50 cm restaurant injera is about 200 g, a medium home one about 125 g), shiro, misir wat, kik alicha, doro wat, siga wat, tibs, kitfo, gomen, atkilt, beyaynetu, firfir, ful, genfo. Use typical home or restaurant portions when amounts are unclear.
In notes, give one short sentence on your main assumptions.`;
export const AI_SYSTEM = 'You are a registered dietitian who estimates meal nutrition accurately from photos and descriptions, using USDA and Ethiopian food-composition reference values. Reply only with JSON.';
export const GEM_SCHEMA = {
  type: 'OBJECT', required: ['items', 'notes'],
  properties: {
    notes: { type: 'STRING' },
    items: { type: 'ARRAY', items: { type: 'OBJECT', required: ['name', 'portion', 'grams', 'cal', 'p', 'c', 'f'],
      properties: Object.fromEntries([['name', 'STRING'], ['portion', 'STRING'], ...['grams', 'cal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium', 'satfat'].map(k => [k, 'NUMBER'])].map(([k, t]) => [k, { type: t }])) } },
  },
};
export function cleanAI(out) {
  const n = v => Math.max(0, Math.round((Number(v) || 0) * 10) / 10);
  const items = (Array.isArray(out?.items) ? out.items : []).slice(0, 20).map(it => ({
    name: String(it.name || 'Food').slice(0, 80), portion: String(it.portion || '').slice(0, 80), grams: n(it.grams),
    cal: n(it.cal ?? it.calories), p: n(it.p ?? it.protein), c: n(it.c ?? it.carbs), f: n(it.f ?? it.fat),
    fiber: n(it.fiber), sugar: n(it.sugar), sodium: n(it.sodium), satfat: n(it.satfat),
  })).filter(it => it.cal > 0 || it.p + it.c + it.f > 0);
  return { items, notes: String(out?.notes || '').slice(0, 300) };
}
