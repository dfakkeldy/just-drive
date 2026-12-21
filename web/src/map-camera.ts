import { MathUtils, Quaternion, Euler, Vector3, type PerspectiveCamera } from 'three';
import { nearestBounds, type Bounds } from './playable-bounds';
import type { Terrain } from './terrain';

export interface MapArea { bounds: Bounds | null; boundsExtension: Bounds | null }
export interface Pixel { x: number; y: number }
const clamp = MathUtils.clamp;
const START = 320;
const MIN = 36;
const MAX_TILT = 49 * Math.PI / 180;

/** Orbit a point on the land. At zero tilt the screen's top edge is north, even at the pole of the orbit. */
export class MapCamera {
  readonly focus = new Vector3();
  readonly eye = new Vector3();
  readonly rotation = new Quaternion();
  tilt = 0;
  bearing = 0;
  distance = START;
  private readonly angles = new Euler();
  private readonly direction = new Vector3();
  private goal = START;
  private anchor?: Pixel;
  private width = 1;
  private height = 1;
  private focal = 1;
  private limit = START;

  constructor(private terrain: Pick<Terrain, 'heightAt' | 'seaLevel'>, readonly area: MapArea) {}

  reset({ x, z }: { x: number; z: number }): void {
    this.focus.set(x, 0, z);
    this.distance = this.goal = START;
    this.tilt = this.bearing = 0;
    this.pose();
  }

  get metresPerPixel(): number { return this.distance / this.focal; }

  private ground(x: number, z: number): number {
    const sea = this.terrain.seaLevel;
    return Math.max(sea, this.terrain.heightAt(x, z) ?? sea);
  }

  private pose(): void {
    const p = this.focus, { bounds, boundsExtension } = this.area;
    if (bounds) {
      const b = boundsExtension ? nearestBounds(p.x, p.z, bounds, boundsExtension) : bounds;
      p.x = clamp(p.x, b[0], b[2]); p.z = clamp(p.z, b[1], b[3]);
    }
    p.y = this.ground(p.x, p.z);
    this.rotation.setFromEuler(this.angles.set(this.tilt - Math.PI / 2, -this.bearing, 0, 'YXZ'));
    this.eye.set(0, 0, this.distance).applyQuaternion(this.rotation).add(p);
    // A hill behind the point of interest can be higher than the point itself.
    this.eye.y = Math.max(this.eye.y, this.ground(this.eye.x, this.eye.z) + 16);
  }

  private ray(p: Pixel): Vector3 {
    return this.direction.set((p.x - this.width / 2) / this.focal, (this.height / 2 - p.y) / this.focal, -1).applyQuaternion(this.rotation);
  }

  /** Intersect the pointer with the height field, including the sea over submerged terrain. */
  pick(p: Pixel): Vector3 {
    const dir = this.ray(p), hit = new Vector3();
    let lo = 0, hi = (this.eye.y - this.terrain.seaLevel) / -dir.y;
    for (let i = 0; i < 20; i++) {
      const t = (lo + hi) * .5;
      hit.copy(this.eye).addScaledVector(dir, t);
      if (hit.y > this.ground(hit.x, hit.z)) lo = t;
      else hi = t;
    }
    return hit;
  }

  /** Keep the ground grabbed by the pointer under it, including when the centre moves uphill. */
  private align(hit: Vector3, p: Pixel): void {
    const ray = this.ray(p);
    for (let i = 0; i < 3; i++) {
      const t = (hit.y - this.eye.y) / ray.y;
      if (t <= 0) break;
      const dx = hit.x - this.eye.x - t * ray.x, dz = hit.z - this.eye.z - t * ray.z;
      if (Math.abs(dx) + Math.abs(dz) < .001) break;
      this.focus.x += dx; this.focus.z += dz;
      this.pose();
    }
  }

  pan(from: Pixel, to: Pixel): void {
    this.goal = this.distance;
    this.align(this.pick(from), to);
  }

  orbit(yaw: number, pitch: number): void {
    this.goal = this.distance;
    this.bearing += yaw;
    this.tilt = clamp(this.tilt + pitch, 0, MAX_TILT);
    this.pose();
  }

  zoom(factor: number, anchor?: Pixel, instant = false): void {
    this.anchor = anchor;
    this.goal = clamp(this.goal / factor, MIN, this.limit);
    if (instant) this.step(1);
  }

  private step(blend: number): void {
    if (this.goal === this.distance) return;
    const hit = this.anchor && this.pick(this.anchor);
    this.distance = Math.abs(this.distance - this.goal) < .01 ? this.goal : MathUtils.lerp(this.distance, this.goal, blend);
    this.pose();
    if (hit && this.anchor) this.align(hit, this.anchor);
  }

  frame(camera: PerspectiveCamera, width: number, height: number, dt: number): void {
    this.width = width; this.height = height;
    this.focal = height / (2 * Math.tan(camera.getEffectiveFOV() * Math.PI / 360));
    const b = this.area.bounds, extra = this.area.boundsExtension;
    this.limit = b ? Math.max(START, 1.1 * this.focal * Math.max(
      (Math.max(b[2], extra?.[2] ?? b[2]) - Math.min(b[0], extra?.[0] ?? b[0])) / width,
      (b[3] - (extra?.[1] ?? b[1])) / height)) : 30000;
    this.goal = Math.min(this.goal, this.limit);
    this.pose(); // newly streamed ground
    this.step(1 - Math.exp(-18 * dt));
    camera.position.copy(this.eye);
    camera.quaternion.copy(this.rotation);
  }
}
