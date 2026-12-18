// One Gemini call pinned to ONE model (no fallback, unlike the app), so each model is measured on its own.
// Keys rotate when one hits its rate limit; overloads are retried with backoff.
import { AI_SYSTEM, GEM_SCHEMA } from '../../lib/food-ai.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL_ = m => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;

export function loadKeys(env = process.env) {
  const names = Object.keys(env).filter(k => /^GEMINI_API_KEY(_\d+)?$/.test(k)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return [...new Set(names.flatMap(k => String(env[k]).split(',')).map(s => s.trim()).filter(Boolean))];
}

/**
 * @returns {Promise<{ok: boolean, kind: string, raw?: object, modelVersion?: string, latencyMs?: number,
 *   key?: number, usage?: object, attempts: number, error?: string}>}
 * kind: 'ok' | 'limit' (every key rate-limited) | 'busy' (overloaded after retries) | 'gone' | 'declined' | 'error'
 */
export async function callGemini({ model, parts, keys, cooldown, temperature = 0.2, timeoutMs = 90000, retries = 3 }) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: AI_SYSTEM }] }, contents: [{ role: 'user', parts }],
    generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: GEM_SCHEMA },
  });
  let attempts = 0, lastErr = '';
  for (let round = 0; round <= retries; round++) {
    let sawBusy = false, allLimited = true;
    for (const [ki, key] of keys.entries()) {
      const ck = `${ki}|${model}`;
      if ((cooldown.get(ck) || 0) > Date.now()) continue;
      allLimited = false;
      attempts++;
      const t0 = performance.now();
      let r, j;
      try {
        r = await fetch(URL_(model), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(timeoutMs) });
        j = await r.json().catch(() => ({}));
      } catch (e) { sawBusy = true; lastErr = e.name === 'TimeoutError' ? `timeout after ${timeoutMs / 1000}s` : e.message; break; }
      const latencyMs = Math.round(performance.now() - t0), msg = j.error?.message || '';
      if (r.status === 429) { cooldown.set(ck, Date.now() + (/per.?day|daily/i.test(msg) ? 6 * 36e5 : 65e3)); lastErr = msg.slice(0, 160); continue; }
      if (r.status === 404) return { ok: false, kind: 'gone', attempts, error: msg.slice(0, 200) };
      if (r.status === 500 || r.status === 503) { sawBusy = true; lastErr = msg.slice(0, 160); break; }
      if (!r.ok) return { ok: false, kind: 'error', attempts, error: `${r.status} ${msg.slice(0, 200)}` };
      const cand = j.candidates?.[0];
      if (!cand || ['SAFETY', 'PROHIBITED_CONTENT'].includes(cand.finishReason)) return { ok: false, kind: 'declined', attempts, error: cand?.finishReason || 'no candidate' };
      const txt = (cand.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      try {
        return { ok: true, kind: 'ok', raw: JSON.parse(txt.replace(/^```(?:json)?|```$/g, '').trim()), modelVersion: j.modelVersion || model, latencyMs, key: ki + 1, usage: j.usageMetadata, attempts };
      } catch { return { ok: false, kind: 'error', attempts, error: 'unreadable JSON reply' }; }
    }
    if (allLimited || (!sawBusy && keys.every((_, ki) => (cooldown.get(`${ki}|${model}`) || 0) > Date.now()))) return { ok: false, kind: 'limit', attempts, error: lastErr || 'all keys rate-limited' };
    if (round < retries) await sleep(10000 * 2 ** round); // 10 s, 20 s, 40 s
  }
  return { ok: false, kind: 'busy', attempts, error: lastErr || 'overloaded' };
}
