// Turns the notes in tones.js into audio: one sound, or one long track with sounds at set times.
import { SOUNDS, VOICES, lengthOf } from './tones.js';

/** Small taps stay quiet; everything you listen for is turned up as far as it goes. */
export const SMALL = ['set', 'undo', 'add'];
const LOUD = 0.95;
const WAVE = {
  sine: Math.sin,
  triangle: x => 2 / Math.PI * Math.asin(Math.sin(x)),
  // only the overtones the sample rate can hold, or it would whistle
  square: (x, f, rate) => { let y = 0; for (let k = 1; k * f < rate / 2; k += 2) y += Math.sin(k * x) / k; return y * 4 / Math.PI; },
};
/** The sound as numbers from -1 to 1. */
export function samples(name, rate = 22050) {
  const { on, notes } = SOUNDS[name], { parts, hold = 0 } = VOICES[on], out = new Float32Array(Math.ceil((lengthOf(name) / 1000 + 0.02) * rate));
  for (const [freq, start, len, vol, to] of notes) for (const [type, up, loud, long] of parts) {
    const d = len * long, n = Math.floor(d * rate), at = Math.floor(start * rate), v = vol * loud, h = hold ? Math.max(0.012, d * hold) : 0.012;
    for (let i = 0, ph = 0; i < n; i++) {
      const t = i / rate, f = freq * up * (to ? (to / freq) ** (t / d) : 1);
      ph += 2 * Math.PI * f / rate;
      out[at + i] += WAVE[type](ph, f, rate) * (t < 0.012 ? 0.0001 * (v / 0.0001) ** (t / 0.012) : t < h ? v : v * (0.0001 / v) ** ((t - h) / (d - h)));
    }
  }
  const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0), k = SMALL.includes(name) && peak <= LOUD ? 1 : LOUD / peak;
  return out.map(x => x * k);
}

function head(bytes, rate, bits) {
  const v = new DataView(new ArrayBuffer(44)), text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * bits / 8, true); v.setUint16(32, bits / 8, true); v.setUint16(34, bits, true); text(36, 'data'); v.setUint32(40, bytes, true);
  return new Uint8Array(v.buffer);
}
/** One sound as the parts of a WAV file. No name: a moment of silence. */
export function wav(name, rate = 22050) {
  const x = name ? samples(name, rate) : new Float32Array(rate / 20), v = new DataView(new ArrayBuffer(x.length * 2));
  x.forEach((s, i) => v.setInt16(i * 2, Math.round(s * 32767), true));
  return [head(x.length * 2, rate, 16), new Uint8Array(v.buffer)];
}
/** A WAV file that is silent apart from the cues ({ at: seconds, name }), as parts for a Blob. The silence is one small
 *  piece used over and over, so even an hour is quick to make. */
export function track(cues, sec, rate = sec > 600 ? 8000 : 16000) {
  const total = Math.max(1, Math.round(sec * rate)), quiet = new Uint8Array(rate * 10).fill(128), made = {}, parts = [];
  let pos = 0;
  const silence = until => { while (pos < until) { const n = Math.min(quiet.length, until - pos); parts.push(quiet.subarray(0, n)); pos += n; } };
  const list = cues.map(c => ({ name: c.name, i: Math.round(c.at * rate) })).filter(c => c.i >= 0 && c.i < total).sort((a, b) => a.i - b.i);
  list.forEach((c, k) => {
    if (c.i < pos) return;
    silence(c.i);
    if (!made[c.name]) made[c.name] = Uint8Array.from(samples(c.name, rate), x => 128 + Math.round(x * 127));
    const x = made[c.name].subarray(0, Math.min(total, k + 1 < list.length ? list[k + 1].i : total) - pos);
    parts.push(x); pos += x.length;
  });
  silence(total);
  return [head(total, rate, 8), ...parts];
}
