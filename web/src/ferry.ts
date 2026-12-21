import * as THREE from 'three';
import { ferryControls } from './ferry-controls';
import { crossing, DECK, EYE, floorHeight, SHOW, walkDeck, type Walker } from './ferry-deck';
import { ferryShadows, ferrySigns, ferrySteel } from './ferry-model';
import { ferryWater } from './ferry-water';

export interface FerryHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  village: readonly [number, number];
  seaLevel: number;
  touch: boolean;
  reducedMotion: boolean;
  paused: () => boolean;
}

export type FerryRide = ReturnType<typeof boardFerry>;

/** The show can prepare its first boat without taking the camera or accepting input.
 * Boarding takes ownership of the model. Before that, the caller can discard it. */
export function prepareFerry() {
  const hull = new THREE.Group();
  hull.add(ferrySteel(), ferrySigns(), ferryShadows());
  const wash = ferryWater(hull);
  function dispose() {
    hull.removeFromParent();
    hull.traverse(child => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        child.material.map?.dispose();
        child.material.dispose();
        if (child instanceof THREE.InstancedMesh) child.dispose();
      }
    });
  }
  return { hull, wash, dispose };
}

/** The caller holds the drive, calls setCrossing(0..1) and update(seconds) before
 * drawing the world, and resumes it in onLeave. It owns anything it hangs on the
 * mounts. All mounts keep the deck axes. The audience looks toward +X and -Z.
 * Forward keydown events to keyDown in capture phase, before map and drive keys.
 * Call release on pause. Top-level show controls can use the ferryShow class. */
export function boardFerry(host: FerryHost, options: { onLeave: () => void; vessel?: ReturnType<typeof prepareFerry> }) {
  const { camera, village } = host;
  const old = { position: camera.position.clone(), rotation: camera.quaternion.clone(), near: camera.near, fov: camera.fov };
  const vessel = options.vessel ?? prepareFerry();
  const root = new THREE.Group();
  root.name = 'Scotia II';
  root.add(vessel.hull);
  function mount(name: string, at: { x: number; z: number }) {
    const group = new THREE.Group();
    group.name = name; group.position.set(at.x, 0, at.z); root.add(group);
    return group;
  }
  const band = mount('Band', SHOW.band);
  const cars = SHOW.cars.map((p, i) => mount(i ? 'Aft car' : 'Forward car', p));
  const walker: Walker = { x: SHOW.audience.x, z: SHOW.audience.z, level: 'deck' };
  const gaze = { heading: SHOW.audience.heading, pitch: -0.045 };
  let active = true, progress = 0, time = 0, lastMotion = -Infinity;
  const controls = ferryControls(host.touch, host.paused, leave);
  host.scene.add(root);
  camera.near = 0.115;

  function update(dt: number) {
    if (!active || host.paused()) return;
    const move = controls.read(dt);
    gaze.heading += move.turn;
    gaze.pitch = THREE.MathUtils.clamp(gaze.pitch + move.tilt, -1.45, 1.4);
    const s = Math.sin(gaze.heading), c = Math.cos(gaze.heading);
    walkDeck(walker, move.right * c + move.ahead * s, move.right * s - move.ahead * c);
    time += dt;
    const pose = crossing(progress);
    // Heave is deliberately small. Both the camera and every mount inherit it.
    const heave = host.reducedMotion ? 0 : 0.047 * Math.sin(time * 1.33) + 0.018 * Math.sin(time * 2.14);
    const x = pose.e - village[0], z = village[1] - pose.n;
    // A stationary cue can nudge the ferry a metre or two. Start the wake only
    // on continuing motion. Allow a show clock to tick less often than the display.
    const distance = Math.hypot(x - root.position.x, z - root.position.z);
    const sailing = dt > 0 && distance > 0 && distance < 10;
    const speed = sailing && time - lastMotion < 0.25 ? Math.min(16, distance / dt) : 0;
    if (sailing) lastMotion = time;
    else if (distance > 0) lastMotion = -Infinity;
    root.position.set(x, host.seaLevel + DECK.freeboard + heave, z);
    root.rotation.y = -pose.heading;
    vessel.wash(dt, time, speed, heave);
    const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.585 / camera.aspect)), 58, 105);
    if (camera.fov !== fov || dt === 0) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.position.set(walker.x, floorHeight(walker) + EYE, walker.z).applyQuaternion(root.quaternion).add(root.position);
    camera.rotation.set(gaze.pitch, -gaze.heading - pose.heading, 0, 'YXZ');
  }
  function leave() {
    if (!active) return;
    active = false;
    controls.dispose();
    root.removeFromParent();
    vessel.dispose();
    camera.position.copy(old.position); camera.quaternion.copy(old.rotation);
    camera.near = old.near; camera.fov = old.fov; camera.updateProjectionMatrix();
    options.onLeave();
  }
  update(0);
  return {
    root, band, cars, walker, gaze, update, leave, release: controls.release, keyDown: controls.keyDown,
    get active() { return active; },
    get progress() { return progress; },
    setCrossing(value: number) { if (Number.isFinite(value)) progress = THREE.MathUtils.clamp(value, 0, 1); },
  };
}
