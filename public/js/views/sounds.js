// Sounds and voice: what plays while you train, and a test to check you can hear it.
import { S, setSingle } from '../store.js';
import { A, sheet, sheetHead, icon } from '../ui.js';
import { sound, cue, buzz, canPlayOnSilent } from '../fx.js';
import { spokenSet } from '../cues.js';
import { U } from '../lift.js';

const on = k => S().settings?.[k] !== false;
/** Short state for the Settings row. */
export const soundsLabel = () => (on('sounds') ? (on('liftVoice') || on('voice') ? 'On' : 'Sounds only') : on('liftVoice') || on('voice') ? 'Voice only' : 'Off');

export function openSounds(onChange) {
  const s = sheet(sh => {
    const set = S().settings || {};
    const row = (ic, label, hint, key, val) => `<label class="row-btn">${icon(ic, 18)}<span class="grow">${label}<div class="muted tiny">${hint}</div></span><input type="checkbox" class="toggle" ${val ? 'checked' : ''} data-ch="${A(el => { setSingle('settings', { ...S().settings, [key]: el.checked }); sh.update(); onChange?.(); })}"></label>`;
    return `${sheetHead('Sounds and voice', sh)}<div class="pad">
      ${row('volume', 'Sounds', 'A chime when rest is over, a warning at 10 seconds and beeps for the last 3', 'sounds', on('sounds'))}
      ${row('dumbbell', 'Say my next set', 'When rest is over: “Set 3, 80 kilos for 8 reps”', 'liftVoice', on('liftVoice'))}
      ${row('walk', 'Voice for cardio', 'Splits, time and interval changes', 'voice', on('voice'))}
      ${row('spark', 'Vibration', 'Small taps along with the sounds', 'haptics', on('haptics'))}
      ${canPlayOnSilent() ? row('mute', 'Play when iPhone is on silent', 'Silent mode mutes these sounds. This plays them anyway, but may pause your music for a few seconds', 'silentSounds', set.silentSounds === true) : ''}
      ${'wakeLock' in navigator ? row('sun', 'Keep the screen on while resting', 'If the screen locks, the app can’t play the chime', 'restAwake', on('restAwake')) : ''}
      <button class="btn block mt" data-a="${A(test)}">${icon('volume', 16)} Play a test</button>
      <p class="muted tiny center">Phone locked or in another app? You get a notification instead, if they are on in Settings › Notifications.</p></div>`;
  });
  return s;
}
function test() {
  const u = U();
  [0, 1000, 2000].forEach(ms => setTimeout(() => { sound('tick'); buzz('light'); }, ms));
  setTimeout(() => { cue('restDone', `Bench Press. ${spokenSet({ label: '3', w: u === 'metric' ? 80 : 175, r: 8, type: 'wr', unit: u })}`, { lift: true }); buzz('success'); }, 3000);
}
