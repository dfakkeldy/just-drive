import * as THREE from 'three';
import { boardFerry, prepareFerry, type FerryHost, type FerryRide } from './ferry';
import type { GranvilleGreen } from './granville-green';
import { band } from './train-band';
import { audience, gulls } from './train-cast';
import { coach } from './train-coach';
import { trainControls } from './train-controls';
import { greenView, lawn } from './train-green';
import { disposeArt, group } from './train-paint';
import { BOARD, cueTime, passage, score, type Score } from './train-score';
import { trainSound } from './train-sound';
import { causeway, deckLight, pocketWatch, stageLight, type StageLight } from './train-strait';

interface ConcertHost extends FerryHost {
  green: GranvilleGreen;
  light: StageLight;
  pause: () => void;
  prepare: (props: THREE.Group) => void;
  canEnter: () => boolean;
  hold: (held: boolean) => void;
}

// The show keeps its scenery until the audience leaves the Green. A replay has a fresh
// walk, wash and recording. The ferry owns the hull once the player boards.
function scenery(host: ConcertHost) {
  const view = greenView(host.camera, host.green.village, host.green.groundAt);
  host.scene.add(view.frame);
  const fly = lawn(view.frame), fans = audience(view.frame);
  const set = new THREE.Group();
  const musicians = group(set, 'Musicians'), birds = group(set, 'Gulls');
  const cars = [group(set, 'Coach'), group(set, 'Coach')];
  const play = band(musicians, host.reducedMotion);
  const coaches = cars.map((c, i) => coach(c, i === 0));
  const flock = gulls(birds, host.reducedMotion);
  const distance = new THREE.Group();
  const train = causeway(distance, host.village, host.seaLevel), watch = pocketWatch(distance);
  // Upload the coach paintings and prepare the first view before the song clock starts.
  let vessel: ReturnType<typeof prepareFerry> | undefined = prepareFerry();
  set.add(vessel.hull);
  host.prepare(set);
  let light: ReturnType<typeof deckLight> | undefined;
  distance.visible = false; host.scene.add(distance);
  function stage() {
    light?.(score(0)); light = undefined;
    view.frame.visible = true; distance.visible = false;
    fans.place(view.frame, view.lawnHeight);
    set.add(musicians, birds, ...cars);
  }
  return {
    view, stage,
    opening(s: Score, returned: boolean) {
      fly(s.t, returned); fans.dance(s, undefined, host.reducedMotion);
    },
    board(onLeave: () => void) {
      const ride = boardFerry(host, { onLeave, vessel });
      vessel = undefined;
      view.frame.visible = false; distance.visible = true;
      ride.band.add(musicians); ride.root.add(birds);
      ride.cars.forEach((mount, i) => mount.add(cars[i]));
      fans.place(ride.root);
      light = deckLight(ride.root, musicians);
      return ride;
    },
    perform(s: Score, ride: FerryRide) {
      play(s); train(s); flock(s); watch(s, host.camera.position); light?.(s);
      for (const coach of coaches) coach(s);
      fans.dance(s, ride.walker, host.reducedMotion);
    },
    dispose() {
      vessel?.dispose();
      disposeArt(set); disposeArt(distance); disposeArt(view.frame);
    },
  };
}

export function trainConcert(host: ConcertHost) {
  const { camera, green } = host, ui = trainControls();
  let first = true, returned = false, phase: 'car' | 'loading' | 'green' | 'intro' | 'deck' | 'arrival' = 'car';
  let ride: FerryRide | null = null, sound: ReturnType<typeof trainSound> | null = null;
  let art: ReturnType<typeof scenery> | null = null;
  let old: { eye: THREE.Vector3; aim: THREE.Quaternion; fov: number; near: number } | null = null;
  let idle = 0;
  function show(next: typeof phase) {
    phase = next; ui.show(phase, returned);
  }
  function start() {
    if (phase !== 'car' || !host.canEnter()) return;
    first = false;
    old = { eye: camera.position.clone(), aim: camera.quaternion.clone(), fov: camera.fov, near: camera.near };
    host.hold(true);
    art = scenery(host);
    art.view.aim(green.floorY);
    art.view.frame.visible = false;
    show('loading');
  }
  function backToCar() {
    if (!old) return;
    art?.dispose(); art = null;
    camera.position.copy(old.eye); camera.quaternion.copy(old.aim);
    camera.fov = old.fov; camera.near = old.near; camera.updateProjectionMatrix();
    old = null;
    show('car');
    host.hold(false);
  }
  function backToGreen() {
    sound?.stop(); sound = null; ride = null;
    art!.view.aim(green.floorY);
    art!.stage(); ui.steam(0);
    idle = 0;
    show('green');
  }
  function leave() {
    if (host.paused()) return;
    if (ride) ride.leave();
    else if (sound) backToGreen();
    else backToCar();
  }
  function play() {
    if (phase !== 'green' || host.paused()) return;
    sound = trainSound(() => {
      if (ride) ride.leave(); else backToGreen();
      ui.message('The song could not play. Try again or go back to the car.');
    }, host.pause);
    show('intro'); ui.muted(false);
    sound.play();
  }
  ui.invite.onclick = start; ui.action.onclick = play;
  ui.pause.onclick = host.pause; ui.leave.onclick = leave;
  ui.mute.onclick = () => { if (sound) { sound.mute(); ui.muted(sound.muted); } };
  function keyDown(event: KeyboardEvent) {
    if (ride) { ride.keyDown(event); return; }
    event.stopImmediatePropagation();
    if (event.code === 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && (event.code === 'Enter' || event.code === 'Space')) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'Escape') leave();
    if (event.code === 'Enter' || event.code === 'Space') play();
  }
  const controls = { keyDown, release: () => ride?.release() };
  function update(dt: number) {
    if (!art || host.paused()) return;
    green.update(camera.position, performance.now());
    if (phase === 'loading') {
      art.view.aim(green.floorY);
      if (green.floorY === null) return;
      backToGreen();
    }
    const t = sound ? cueTime(sound.song.currentTime) : 0;
    const s = score(t);
    stageLight(host.light, s);
    if (!ride && t >= BOARD) {
      ride = art.board(backToGreen);
      returned = true;
      show('deck');
    }
    if (ride) {
      ride.setCrossing(passage(t)); ride.update(dt); art.perform(s, ride);
      if (phase !== 'arrival' && sound?.song.ended) show('arrival');
    } else {
      art.view.aim(green.floorY);
      idle += dt;
      art.opening(sound ? s : score(idle % .8), !sound && returned);
    }
    ui.steam(s.steam);
    sound?.graph?.update(s, ride);
  }
  return {
    start, update,
    syncPause() {
      if (host.paused()) ride?.release();
      sound?.pause(host.paused());
    },
    get first() { return first; },
    get ride() { return phase === 'car' ? null : controls; },
    get phase() { return phase; },
    get deck() { return ride; },
    get sound() { return sound; },
  };
}
