// The radio mix has 25 ms of encoder delay. The first beat in the original is at 0.03 s.
// Everything on stage takes its time from the recording, including after a stall or seek.
export const SONG = 'the-train-came-over-on-a-boat.mp3';
export const BOARD = 5.8;
export const ARRIVE = 140.1;
export const BEAT = 60 / 150;
export const cueTime = (seconds: number) => Math.max(0, seconds - 0.025);
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function ease(t: number, from: number, to: number) {
  const x = clamp((t - from) / (to - from));
  return x * x * (3 - 2 * x);
}
export function phrase(t: number, start: number, end: number, fade = 0.4) {
  return ease(t, start - fade, start) * (1 - ease(t, end, end + fade));
}

/** The sleeper sits behind the tenth lamp in the red coach. */
export function litWindows(t: number, forward: boolean) {
  const dark = Math.floor(20 * clamp((t - 57.21) / 4.47)) - Math.floor(20 * clamp((t - 65.65) / 4.1));
  return 10 - Math.min(10, Math.max(0, forward ? dark : dark - 10));
}

// Open water for the night train at 1:02. Ease away from Point Tupper and coast to a stop at Mulgrave.
// Integrate a speed that rises from zero, changes once in the Strait and falls back to zero.
export function passage(t: number) {
  const first = 0.006, last = (1 - first * (63 - BOARD - 3)) / (ARRIVE - 63 - 5);
  if (t <= BOARD) return 0;
  if (t >= ARRIVE) return 1;
  if (t < BOARD + 6) return first * (t - BOARD) ** 2 / 12;
  if (t < 58) return first * (t - BOARD - 3);
  if (t < 68) return first * (t - BOARD - 3) + (last - first) * (t - 58) ** 2 / 20;
  if (t < ARRIVE - 10) return 1 - last * (ARRIVE - t - 5);
  return 1 - last * (ARRIVE - t) ** 2 / 20;
}

// Vocal entrances, in seconds. Repeated choruses share the same phrasing.
// Each row ends with the release of the last note.
const verses = [
  [12.60,13.02,13.22,13.48,13.58,14.02,14.22,14.4,14.9,15,15.12,15.46],
  [15.68,15.9,15.98,16.24,16.42,16.68,16.78,17.2,17.4,17.62,17.82,18,18.22,18.42,18.72],
  [18.78,19,19.22,19.44,19.6,19.88,19.98,20.5,20.8,21.1,21.46,21.52,21.9],
  [22.04,22.2,22.4,22.8,23,23.26,23.62,23.82,23.98,24.38,24.82,25.26],
  [51.06,51.2,51.6,51.82,52.08,52.22,52.42,52.62,52.84,53,53.22,53.62,53.95],
  [54.02,54.24,54.5,54.82,55.16,55.48,55.6,55.84,56,56.4,56.72,57.08],
  [57.22,57.48,57.62,58,58.3,58.42,58.9,59,59.14,59.48,59.6,60,60.45],
  [60.62,60.8,61.08,61.28,61.4,61.62,62.08,62.24,62.38,62.82,63.12,63.98],
  [98.8,99.04,99.2,99.48,99.6,99.9,100.02,100.5,100.7,100.8,101.02,101.62,102.1],
  [102.24,102.36,102.64,102.78,103.08,103.22,103.82,104.1,104.2,104.48,104.66,104.8,105.23],
  [105.4,105.6,105.8,106.02,106.24,106.42,106.8,107.02,107.18,107.52,107.72,107.82,107.94,108.31],
  [108.4,108.7,108.8,109.2,109.48,109.6,110.04,110.16,110.4,111,111.24,111.98],
];
const refrain = [
  [0,.16,.4,.7,1.12,1.28,1.4,1.78,2.04,2.16,2.42,2.72,3.14,3.3,3.4,3.75],
  [3.84,4.2,4.5,4.7,5.26,5.5,5.9,6.06,6.45],
  [6.6,6.76,6.94,7.2,7.36,7.58,7.78,7.98,8.46,8.62,8.98,9.18,9.4,9.75],
  [9.8,10,10.16,10.4,10.7,10.9,11,11.2,11.5,12.02,12.16,12.4,12.7,13.12,13.28,13.4,14.1],
];
const calls = [[0, .4, .6, .7, 1.07]];
function lips(t: number, lines: number[][]) {
  for (const line of lines) {
    if (t < line[0] || t >= line[line.length - 1]) continue;
    const i = line.findIndex(start => start > t);
    const p = (t - line[i - 1]) / (line[i] - line[i - 1]);
    return p < .14 ? .3 : p < .73 ? 1 : .55;
  }
  return 0;
}

export function score(t: number) {
  const beat = (t - .03) / BEAT, phase = beat - Math.floor(beat);
  const chorus = t - (t >= 120 ? 121.02 : t >= 65 ? 66.6 : 28.22);
  const call = t - (t >= 139 ? 140.1 : t >= 91 ? 92.12 : 85.72);
  const answer = lips(call, calls);
  const group = Math.max(lips(chorus, refrain), answer);
  return {
    t, beat, phase, answer, group, lead: group || lips(t, verses),
    gather: Math.max(phrase(chorus, 0, 3.8), phrase(chorus, 9.85, 14.08), phrase(call, 0, 1.1)),
    solo: phrase(t, 80.6, 98.1, .65),
    fog: phrase(t, 107.7, 112, 3.6),
    night: phrase(t, 57.3, 66.8, 4.6),
    sunset: ease(t, 112, 121),
    steam: phrase(t, 5.5, 6.1, 1.25),
    whistle: phrase(t, 108.8, 109.75, .65) + .55 * phrase(t, 110.86, 111.85, .76),
    pack: ease(t, 141.2, 143.94),
  };
}
export type Score = ReturnType<typeof score>;

// Unit positions on deck. A pan is relative to the walker, even when the ship turns.
export function listening(x: number, z: number, heading: number, y: number) {
  const d = Math.hypot(x, z - 11, y);
  const right = -x * Math.cos(heading) + (11 - z) * Math.sin(heading);
  const ahead = -x * Math.sin(heading) - (11 - z) * Math.cos(heading);
  const away = ease(d, 8, 42), behind = clamp(-ahead / Math.max(1, d));
  return {
    pan: .55 * right / Math.max(4, d), gain: .78 - .23 * away - .08 * behind,
    treble: -4 * behind - 2 * away,
    drums: 1 - ease(Math.hypot(x - .65, z - 8.4, y), 1, 4.3),
    sea: .22 + .78 * Math.max(ease(Math.abs(x), 4, 7.5), ease(Math.abs(z), 31, 45)),
    steam: 1 - ease(Math.hypot(Math.abs(x) - 6.84, z - .5, y), 2, 13),
  };
}
