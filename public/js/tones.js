// The sounds of a workout, one for each thing that happens, made to be told apart without looking. No voice, no files: fx.js plays these notes.
// Phone speakers are weak below about 500 Hz, so that is where the lowest notes sit.
// A note is [pitch in Hz, start in seconds, length in seconds, loudness, glide to this pitch].

/** Instruments. Each part is [wave, times the pitch, times the loudness, times the length]; hold keeps the note at full loudness before it fades. */
export const VOICES = {
  tap: { parts: [['triangle', 1, 1, 1]] },
  bell: { parts: [['triangle', 1, 1, 1], ['sine', 2, 0.35, 0.6]] },
  gong: { parts: [['triangle', 1, 1, 1], ['sine', 2.4, 0.3, 0.5]] },
  wood: { parts: [['sine', 1, 1, 1], ['sine', 2.76, 0.45, 0.35]] },
  horn: { parts: [['square', 1, 0.3, 1], ['triangle', 1, 0.7, 1]], hold: 0.7 },
};
const run = (pitches, gap, len, vol, last = len) => pitches.map((f, i) => [f, +(i * gap).toFixed(3), i === pitches.length - 1 ? last : len, vol]);

export const SOUNDS = {
  // lifting
  set: { name: 'Set done', on: 'tap', notes: [[660, 0, 0.09, 0.22], [990, 0.06, 0.13, 0.18]] },
  soon: { name: '10 seconds left', on: 'wood', notes: [[740, 0, 0.12, 0.5], [740, 0.16, 0.12, 0.5]] },
  tick: { name: '3, 2, 1', on: 'tap', notes: [[1000, 0, 0.1, 0.45]] },
  rest: { name: 'Rest over', on: 'bell', notes: [[880, 0, 0.2, 0.6], [880, 0.24, 0.2, 0.6], [1320, 0.48, 0.55, 0.6]] },
  drop: { name: 'Straight into a drop', on: 'tap', notes: run([1568, 1175, 880, 587], 0.075, 0.1, 0.5, 0.28) },
  next: { name: 'On to another exercise', on: 'gong', notes: [[1047, 0, 0.35, 0.5], [784, 0.26, 0.6, 0.5]] },
  last: { name: 'All sets done', on: 'bell', notes: [[784, 0, 0.16, 0.45], [659, 0.17, 0.16, 0.45], [784, 0.34, 0.16, 0.45], [1047, 0.51, 0.6, 0.5]] },
  pr: { name: 'New PR', on: 'bell', notes: [...run([523, 659, 784, 1047], 0.085, 0.13, 0.5), [1319, 0.36, 0.5, 0.4], ...run([2093, 2637, 2093, 2637, 3136], 0.07, 0.09, 0.14, 0.4).map(n => [n[0], +(n[1] + 0.52).toFixed(3), n[2], n[3]])] },
  finish: { name: 'Workout finished', on: 'gong', notes: [...[587, 784, 988].map(f => [f, 0, 0.42, 0.2]), ...[659, 784, 1047, 1319].map(f => [f, 0.4, 1.2, 0.17])] },
  level: { name: 'Level up', on: 'horn', notes: [...run([523, 587, 659, 698, 784, 880, 988], 0.055, 0.055, 0.4), [1047, 0.385, 0.5, 0.42]] },
  // timers and cardio
  go: { name: 'Go', on: 'horn', notes: [[1175, 0, 0.55, 0.55]] },
  easy: { name: 'Ease off', on: 'tap', notes: [[1047, 0, 0.75, 0.6, 523]] },
  half: { name: 'Halfway', on: 'gong', notes: [[698, 0, 0.9, 0.6]] },
  time: { name: 'Time’s up', on: 'wood', notes: [...run([1568, 1568, 1568], 0.09, 0.08, 0.5), ...run([1568, 1568, 1568], 0.09, 0.08, 0.5).map(n => [n[0], +(n[1] + 0.42).toFixed(3), n[2], n[3]])] },
  start: { name: 'Start', on: 'tap', notes: [[523, 0, 0.45, 0.55, 1319]] },
  pause: { name: 'Pause', on: 'wood', notes: [[988, 0, 0.13, 0.45], [622, 0.14, 0.25, 0.45]] },
  resume: { name: 'Resume', on: 'wood', notes: [[622, 0, 0.13, 0.45], [988, 0.14, 0.25, 0.45]] },
  lap: { name: 'Lap', on: 'tap', notes: [[2093, 0, 0.07, 0.55], [2637, 0.07, 0.14, 0.55]] },
  split: { name: 'Kilometer or mile', on: 'bell', notes: run([1047, 1319, 1047, 1319], 0.14, 0.15, 0.5, 0.5) },
  mark: { name: 'Every 5 minutes', on: 'gong', notes: run([659, 523, 587, 784], 0.28, 0.4, 0.5, 0.8) },
  // small taps, not in the list to try
  undo: { on: 'tap', notes: [[520, 0, 0.1, 0.14, 380]] },
  add: { on: 'tap', notes: [[740, 0, 0.07, 0.12]] },
};
/** How long a sound takes, in ms. */
export const lengthOf = name => Math.round(1000 * Math.max(...SOUNDS[name].notes.map(n => n[1] + n[2])));
