import type { FerryRide } from './ferry';
import { floorHeight } from './ferry-deck';
import { listening, phrase, SONG, type Score } from './train-score';

// One stereo master. The drummer's corner brings out the snare and kick with EQ.
// There are no individual instrument tracks in the game.
function mix(ctx: AudioContext, song: HTMLAudioElement) {
  const output = ctx.createGain();
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  output.connect(meter).connect(ctx.destination);
  const pan = ctx.createStereoPanner(), music = ctx.createGain();
  function filter(type: BiquadFilterType, hz: number, q = .7) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = hz; f.Q.value = q;
    return f;
  }
  const kick = filter('peaking', 108, 1.5), snare = filter('peaking', 3400, 1.1);
  const air = filter('highshelf', 1900);
  kick.connect(snare).connect(air).connect(pan).connect(music).connect(output);
  music.gain.value = .78;
  // The calls are on the recording. A pair of short, quiet reflections spreads
  // the answer around the player without adding another playback clock.
  const answer = ctx.createGain();
  answer.gain.value = 0;
  music.connect(answer);
  for (const side of [-1, 1]) {
    const reflection = ctx.createDelay(), position = ctx.createStereoPanner();
    reflection.delayTime.value = side < 0 ? .043 : .076;
    position.pan.value = side * .88;
    answer.connect(reflection).connect(position).connect(output);
  }

  // Wind above the bridge, water slapping the hull and steam at the uptakes.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const noise = buffer.getChannelData(0);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
  function wash(hz: number, side: number) {
    const source = ctx.createBufferSource(), level = ctx.createGain(), p = ctx.createStereoPanner();
    level.gain.value = 0; p.pan.value = side;
    source.buffer = buffer; source.loop = true;
    source.connect(filter('bandpass', hz)).connect(p).connect(level).connect(output);
    source.start(0, Math.random() * 2);
    return level.gain;
  }
  const wind = wash(360, -.28), sea = wash(1280, .31), steam = wash(4800, -.1);
  const whistle = ctx.createGain();
  whistle.gain.value = 0;
  for (const hz of [233, 291, 350, 467, 698]) {
    const pipe = ctx.createOscillator();
    pipe.frequency.value = hz;
    pipe.connect(whistle); pipe.start();
  }
  const echo = ctx.createDelay(), far = ctx.createGain(), shore = ctx.createStereoPanner();
  echo.delayTime.value = .58; far.gain.value = .33; shore.pan.value = -.68;
  whistle.connect(echo).connect(far).connect(shore).connect(output);
  whistle.connect(output);
  // Connect the media element last. Until then it can still play on its own.
  ctx.createMediaElementSource(song).connect(kick);

  function ease(param: AudioParam, value: number) {
    if (Math.abs(value - param.value) > .0001) param.setTargetAtTime(value, ctx.currentTime, .046);
  }
  function update(s: Score, ride: FerryRide | null) {
    const w = ride?.walker;
    const y = w ? floorHeight(w) : 0;
    const at = w && ride ? listening(w.x, w.z, ride.gaze.heading, y) : null;
    ease(music.gain, at?.gain ?? .78); ease(pan.pan, at?.pan ?? 0);
    ease(kick.gain, (at?.drums ?? 0) * 2.8); ease(snare.gain, (at?.drums ?? 0) * 2);
    ease(air.gain, at?.treble ?? 0);
    ease(wind, at ? .019 + y * .0035 : 0);
    ease(sea, (at?.sea ?? 0) * (.032 + .014 * Math.sin(s.t * 2.41)));
    ease(steam, .048 * s.steam + .021 * (at?.steam ?? 0));
    ease(whistle.gain, .021 * s.whistle);
    ease(answer.gain, .14 * phrase(s.t, 140.1, 141.25, .15));
  }
  return { update, meter, output, pan, music, snare, whistle };
}

/** Created in the play gesture. On a browser without Web Audio keep the complete song. */
export function trainSound(onFailure: () => void, onInterrupt: () => void) {
  const song = new Audio();
  let active = true, paused = false, muted = false, attempt = 0;
  let ctx: AudioContext | undefined, graph: ReturnType<typeof mix> | undefined;
  try {
    ctx = new AudioContext();
    graph = mix(ctx, song);
  } catch {
    void ctx?.close().catch(() => {});
    ctx = undefined;
  }
  song.preload = 'auto';
  song.src = `${import.meta.env.BASE_URL}audio/${SONG}`;
  song.onerror = () => { if (active) onFailure(); };
  song.onpause = () => {
    if (active && !paused && song.paused && !song.ended && !song.error) onInterrupt();
  };
  function play() {
    const id = ++attempt;
    const fail = () => { if (active && id === attempt && !paused) onFailure(); };
    void ctx?.resume().catch(fail);
    void song.play().catch(fail);
  }
  return {
    song, graph, play,
    get muted() { return muted; },
    mute() {
      muted = !muted;
      if (graph) graph.output.gain.value = muted ? 0 : 1;
      else song.muted = muted;
    },
    pause(hold: boolean) {
      if (paused === hold || !active) return;
      paused = hold;
      if (hold) {
        attempt++;
        song.pause();
        void ctx?.suspend().catch(() => {});
      } else if (!song.ended) play();
      else void ctx?.resume().catch(() => {});
    },
    stop() {
      active = false;
      song.onerror = song.onpause = null;
      song.pause(); song.removeAttribute('src'); song.load();
      void ctx?.close().catch(() => {});
    },
  };
}
