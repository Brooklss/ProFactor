// Speech to text for quick logging. Uses the browser's speech recognition where it exists;
// otherwise people can still use the microphone key on the iPhone keyboard.
import { freeAudio } from './fx.js';
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const voiceSupported = () => !!SR;
let current = null;
/** Start listening. Calls onText(partialOrFinal, isFinal) and onEnd(finalText). Returns a stop function. */
export function listen({ onText, onEnd, onError } = {}) {
  if (!SR) { onError?.(new Error('no-speech-api')); return () => { }; }
  current?.abort?.(); freeAudio();
  const rec = current = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let text = '';
  rec.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) text += r[0].transcript; else interim += r[0].transcript;
    }
    onText?.((text + interim).trim(), !interim);
  };
  rec.onerror = e => { if (e.error !== 'aborted' && e.error !== 'no-speech') onError?.(new Error(e.error === 'not-allowed' ? 'Microphone access was blocked. Allow it in Settings, or use the mic key on your keyboard.' : 'Could not hear that. Try again.')); };
  rec.onend = () => { if (current === rec) current = null; onEnd?.(text.trim()); };
  try { rec.start(); } catch (e) { onError?.(e); }
  return () => { try { rec.stop(); } catch { } };
}
