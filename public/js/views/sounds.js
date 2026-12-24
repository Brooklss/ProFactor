// Sounds: what plays while you train, and a list to hear each one.
import { S, setSingle } from '../store.js';
import { A, sheet, sheetHead, icon } from '../ui.js';
import { sound, canPlayOnSilent } from '../fx.js';
import { SOUNDS } from '../tones.js';

const on = k => S().settings?.[k] !== false;
/** Short state for the Settings row. */
export const soundsLabel = () => (on('sounds') ? 'On' : 'Off');

const LISTS = [['Lifting', ['set', 'soon', 'tick', 'rest', 'drop', 'next', 'last', 'pr', 'finish', 'level']], ['Timers and cardio', ['go', 'easy', 'half', 'time', 'start', 'pause', 'resume', 'lap', 'split', 'mark']]];

export function openSounds(onChange) {
  return sheet(sh => {
    const row = (ic, label, hint, key, val) => `<label class="row-btn">${icon(ic, 18)}<span class="grow">${label}${hint ? `<div class="muted tiny">${hint}</div>` : ''}</span><input type="checkbox" class="toggle" ${val ? 'checked' : ''} data-ch="${A(el => { setSingle('settings', { ...S().settings, [key]: el.checked }); sh.update(); onChange?.(); })}"></label>`;
    return `${sheetHead('Sounds', sh)}<div class="pad">
      ${row('volume', 'Sounds', 'A different one for each thing, so you know without looking', 'sounds', on('sounds'))}
      ${row('spark', 'Vibration', 'Small taps along with the sounds', 'haptics', on('haptics'))}
      ${canPlayOnSilent() ? row('mute', 'Play when iPhone is on silent', 'Silent mode mutes these sounds. This plays them anyway, but may pause your music for a few seconds', 'silentSounds', S().settings?.silentSounds === true) : ''}
      ${'wakeLock' in navigator ? row('sun', 'Keep the screen on while resting', 'If the screen locks, the app can’t play sounds', 'restAwake', on('restAwake')) : ''}
      ${on('sounds') ? LISTS.map(([title, names]) => `<div class="section-label">${title} <span class="muted small" style="font-weight:600">tap to hear</span></div>
      <div class="snd-list">${names.map(n => `<button data-a="${A(() => sound(n))}">${icon('play', 12)}<span>${SOUNDS[n].name}</span></button>`).join('')}</div>`).join('') : ''}
      <p class="muted tiny center">Phone locked or in another app? You get a notification instead, if they are on in Settings › Notifications.</p></div>`;
  });
}
