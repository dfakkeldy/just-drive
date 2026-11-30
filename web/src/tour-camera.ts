/**
 * Cinematic camera controller for Self-Driving Tour Mode.
 * Holds a slow chase view with gentle transitions to high follow, side view past lit houses, and seat view.
 */
import * as THREE from 'three';
import type { Terrain } from './terrain';
import type { Vehicle } from './vehicle';
import { TourCameraDirector, wrapAngle, type TourCameraShot } from './tour-rules';

const smooth = (t: number) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };
const SHOTS = {
  chase: [7.4, 0.14, 2, 0.15, 0.55, 2.65, 14, 0, 1.45, 54],
  high: [13.5, 0.16, 2.5, 0.12, 1.4, 7, 20, 0, 1.6, 52],
  side: [-2.2, 0, 0, 0.18, 1.4, 2.45, 6.5, -4.2, 1.8, 52],
} as const;

export class TourCamera {
  readonly director: TourCameraDirector;
  private ready = false; private hdg = 0; private t = 0;
  private readonly pos = new THREE.Vector3(); private readonly look = new THREE.Vector3();
  private readonly aimP = new THREE.Vector3(); private readonly aimL = new THREE.Vector3();
  private readonly pA = new Float64Array(7); private readonly pB = new Float64Array(7);

  constructor(pinnedView: 'chase' | 'seat' | null = null) { this.director = new TourCameraDirector(pinnedView); }
  get shot(): TourCameraShot { return this.director.shot; }
  snap(): void { this.ready = false; }
  reset(): void { this.director.reset(); this.ready = false; }

  private fill(shot: TourCameraShot, speed: number, o: Float64Array): void {
    const c = SHOTS[shot === 'seat' ? 'chase' : shot], d = this.director.sideDir;
    o[0] = shot === 'side' ? c[0] + Math.sin(this.t * c[3]) * c[4] : c[0] + Math.min(Math.abs(speed) * c[1], c[2]);
    o[1] = shot === 'side' ? d * 5.2 : Math.sin(this.t * c[3]) * c[4];
    o[2] = c[5]; o[3] = c[6]; o[4] = shot === 'side' ? d * c[7] : 0; o[5] = c[8]; o[6] = c[9];
  }

  update(cam: THREE.PerspectiveCamera, dt: number, v: Vehicle, eye: THREE.Object3D, terrain: Terrain, houses: number, houseSide: -1 | 0 | 1): void {
    const s = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0, d = this.director;
    this.t += s; d.update(s, houses, houseSide);
    if (d.shot === 'seat') {
      eye.getWorldPosition(cam.position); cam.rotation.set(v.pitch * 0.8, -v.heading, 0);
      if (cam.fov !== 66) { cam.fov = 66; cam.updateProjectionMatrix(); }
      this.ready = false; return;
    }
    const want = Math.hypot(v.vx, v.vz) > 1.5 && v.speed > 0 ? Math.atan2(v.vx, -v.vz) : v.heading;
    this.hdg = this.ready ? this.hdg + wrapAngle(want - this.hdg) * (1 - Math.exp(-2.4 * s)) : want;
    const k = smooth(d.blend);
    this.fill(d.previous === 'seat' ? d.shot : d.previous, v.speed, this.pA); this.fill(d.shot, v.speed, this.pB);
    const m = (i: number) => this.pA[i] + (this.pB[i] - this.pA[i]) * k;
    const back = m(0), side = m(1), height = m(2), la = m(3), ls = m(4), lh = m(5), fov = m(6);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const sin = Math.sin(this.hdg), cos = Math.cos(this.hdg), tx = v.x - sin * back + cos * side, tz = v.z + cos * back + sin * side;
    let ty = v.y + height;
    const g1 = terrain.surfaceAt(tx, tz, v.y), g2 = terrain.surfaceAt((tx + v.x) * 0.5, (tz + v.z) * 0.5, v.y);
    if (g1) ty = Math.max(ty, g1.ground + g1.canopy * 0.5 + 1.35);
    if (g2) ty = Math.max(ty, g2.ground + 1.2);
    const damp = this.ready ? 1 - Math.exp(-3.4 * s) : 1;
    this.pos.lerp(this.aimP.set(tx, ty, tz), damp);
    this.look.lerp(this.aimL.set(v.x + Math.sin(v.heading) * la + cos * ls, v.y + lh, v.z - Math.cos(v.heading) * la + sin * ls), damp);
    cam.position.copy(this.pos); cam.lookAt(this.look); this.ready = true;
  }
}
