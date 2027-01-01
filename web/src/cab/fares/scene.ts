/** What a cab shift looks like: who waits, gets in, rides and leaves, the mark at the stop, and the view at a stop. */
import * as THREE from 'three';
import { cabinLight, type CabRig } from '../model';
import { along, DOOR_TIME, STEP_TIME, WALK_SPEED, type CabJob, type Point } from './job';
import { Figure } from './people';

export interface FareWorld {
  readonly scene: THREE.Scene; readonly low: boolean; readonly rig: CabRig;
  readonly vehicle: { readonly x: number; readonly y: number; readonly z: number; readonly heading: number; readonly speed: number };
  /** The height where a person stands, or null while the land loads. */
  ground(x: number, z: number): number | null;
  /** No building and no tree over this point. */
  open(x: number, z: number): boolean;
  /** How dark it is, 0 by day to 1. */
  readonly dark: number;
  /** Start to build every shader of the world that has not been drawn yet. The view at a stop looks in new directions,
   *  and a shader that is first built there holds the picture. The graphics card does this beside the drive to the first stop. */
  prepare(): void;
}
/** Somebody who got out walks away from the street, and is gone when the cab is this far, metres. */
const GONE = 55;
/** The view at a stop goes on for this long after the cab leaves, seconds. */
const LINGER = 2.4;
/** Places for the camera, from the middle of the cab: metres ahead, to the right, and up. The best one first. */
const VIEWS = [[6.4, 4.1, 1.75], [7.2, 2.2, 1.7], [-6.6, 3.9, 1.9], [7.6, -.6, 1.9], [-7.4, 1.9, 2]] as const;
const AMBER = 0xffb14d;

export class FareScene {
  private person: Figure | null = null;
  private of = 0;
  private readonly leaving: { figure: Figure; pts: readonly Point[]; m: number }[] = [];
  private readonly mark: THREE.Group; private readonly gem: THREE.Mesh; private readonly beam: THREE.Mesh;
  private time = 0;
  /** The clothes of everybody. In the dark a little light falls on them, so they can be seen away from a lamp. */
  private readonly cloth = new THREE.MeshLambertMaterial({ vertexColors: true }); private readonly seen = { value: 0 };
  private phase = '';
  private shot: { x: number; y: number; z: number; look: THREE.Vector3; cab: { x: number; z: number; heading: number } } | null = null;
  constructor(private readonly world: FareWorld, private readonly job: CabJob) {
    this.mark = new THREE.Group(); this.mark.name = 'Fare mark'; this.mark.visible = false;
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(.17), new THREE.MeshBasicMaterial({ color: AMBER, toneMapped: false })); this.gem.scale.y = 1.5;
    // A ring at the curb with a soft light over it. It fades to nothing at the top.
    const pos: number[] = [], index: number[] = [], alpha: number[] = [], n = world.low ? 20 : 36;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); for (const [r, y, o] of [[1.15, .06, .0], [1.3, .06, .85], [1.38, .06, .5], [1.38, 5.5, 0]]) { pos.push(x * r, y, z * r); alpha.push(1, .69, .3, o); } if (i) for (let k = 0; k < 3; k++) { const a0 = (i - 1) * 4 + k, b0 = i * 4 + k; index.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(alpha, 4)); g.setIndex(index);
    this.beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.beam.renderOrder = 3; this.mark.add(this.gem, this.beam); world.scene.add(this.mark);
    cabinLight(this.cloth, this.seen); this.seen.value = .16 * world.dark;
    const first = new Figure({ name: '', look: 0, bag: 'none' }, world.low, this.cloth), show = new THREE.Group(); this.mark.visible = true; show.add(first.root);
    world.scene.add(show); world.prepare(); show.removeFromParent(); first.dispose(); this.mark.visible = false;
  }
  /** What the checks read: who is drawn, and where. */
  get people(): { waiting: boolean; aboard: boolean; leaving: number; x: number; z: number } {
    const p = this.person, at = V.set(0, 0, 0); p?.root.getWorldPosition(at);
    return { waiting: !!p && p.root.parent === this.world.scene, aboard: !!p && p.root.parent === this.world.rig.body, leaving: this.leaving.length, x: at.x, z: at.z };
  }
  /** The player turns the view: back to the cab, and no more of this stop. True when there was a view to leave. */
  leaveView(): boolean { const on = !!this.shot; this.shot = null; return on; }
  /** For a replay, which shows the cab at another time: the door shuts, and everybody is out of the picture. The next frame of play puts them back. */
  still(): THREE.Object3D[] {
    this.world.rig.setDoor(0);
    if (this.person?.root.parent === this.world.rig.body) this.person.root.visible = false;
    return [this.mark, ...(this.person ? [this.person.root] : []), ...this.leaving.map(l => l.figure.root)];
  }
  /** The view from beside the stop is on. */
  get watching(): boolean { return !!this.shot; }

  update(dt: number): void {
    const { job, world } = this, { rig, vehicle: v } = world, call = job.call;
    this.time += dt;
    const phase = job.on ? job.phase : 'off', fresh = phase !== this.phase;
    // The passenger of this call. Nobody waits before the call is taken.
    const wanted = call && phase !== 'call' ? call.id : 0;
    if (this.of !== wanted) { if (this.person && this.of) this.leaveOrDrop(); this.of = wanted; if (call && wanted) this.person = new Figure(call.who, world.low, this.cloth); }
    rig.setDoor(job.doors);
    // Bright while a door is open, low on the way.
    const light = world.dark * (job.on ? job.locked ? .34 : .1 : 0); rig.cabin.value += (light - rig.cabin.value) * Math.min(1, dt * 3);
    if (fresh) { this.frame(phase); this.phase = phase; }
    const p = this.person;
    if (p && call) {
      const walk = job.walk, t = job.clock, stand = job.target;
      if (phase === 'pickup' && stand) {
        const near = Math.hypot(v.x - stand.x, v.z - stand.z), curb = job.curb;
        this.put(p, stand.x, stand.z, curb ? curb.heading - Math.PI / 2 : 0);
        // They see the cab come, and lift an arm.
        p.pose('stand', this.time, near < 75 ? Math.min(1, (75 - near) / 12) * (near < 7 ? 0 : 1) : 0);
      } else if (phase === 'boarding' && walk) {
        const walked = t * WALK_SPEED, wait = job.seconds - DOOR_TIME - STEP_TIME;
        if (t < wait) { const q = along(walk.pts, Math.min(walked, walk.length)); this.put(p, q.x, q.z, q.heading); p.pose(walked < walk.length ? 'walk' : 'stand', walked < walk.length ? walked : this.time); }
        else this.step(p, walk.pts[walk.pts.length - 1], Math.min(1, (t - wait) / STEP_TIME));
      } else if (phase === 'riding' || phase === 'alighting' && t < DOOR_TIME) this.sit(p);
      else if (phase === 'alighting' && walk) {
        const out = (t - DOOR_TIME) / STEP_TIME; this.last = walk.away;
        if (out < 1) this.step(p, walk.pts[0], 1 - out);
        else { this.person = null; world.scene.attach(p.root); this.leaving.push({ figure: p, pts: [...walk.pts, walk.away], m: 0 }); }
      }
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i], end = l.pts[l.pts.length - 1], length = l.pts.reduce((m, q, k) => k ? m + Math.hypot(q.x - l.pts[k - 1].x, q.z - l.pts[k - 1].z) : 0, 0);
      if (Math.hypot(v.x - end.x, v.z - end.z) > GONE) { l.figure.dispose(); this.leaving.splice(i, 1); continue; }
      l.m = Math.min(length, l.m + dt * WALK_SPEED * (l.figure.root.visible ? 1 : 0));
      const q = along(l.pts, l.m), done = l.m >= length;
      this.put(l.figure, q.x, q.z, q.heading); l.figure.pose(done ? 'stand' : 'walk', done ? this.time : l.m);
    }
    this.place();
  }
  /** The call is over: somebody at the curb walks away, and somebody in the cab is out of sight with it. */
  private leaveOrDrop(): void {
    const p = this.person!; this.person = null;
    if (p.root.parent === this.world.scene && p.root.visible && this.last) this.leaving.push({ figure: p, pts: [{ x: p.root.position.x, z: p.root.position.z }, this.last], m: 0 });
    else p.dispose();
  }
  private last: Point | null = null;
  private put(p: Figure, x: number, z: number, heading: number): void {
    const { scene, ground } = this.world, y = ground(x, z);
    if (p.root.parent !== scene) scene.add(p.root);
    p.root.visible = y !== null;
    p.root.position.set(x, y ?? 0, z); p.root.rotation.set(0, -heading, 0);
    const c = this.job.curb, s = this.job.stop; if (c && s && p === this.person) this.last = { x: x + Math.cos(c.heading) * s.walk, z: z + Math.sin(c.heading) * s.walk };
  }
  private sit(p: Figure): void {
    const { rig } = this.world, [x, y, z] = rig.seat;
    if (p.root.parent !== rig.body) rig.body.add(p.root);
    p.root.visible = true; p.root.position.set(x, y + .09 - p.hip, z); p.root.rotation.set(0, 0, 0); p.pose('sit', this.time);
  }
  /** Between the side of the street, 0, and the seat, 1. */
  private step(p: Figure, door: Point, t: number): void {
    const { rig, scene, ground, vehicle: v } = this.world, [x, y, z] = rig.seat, e = t * t * (3 - 2 * t);
    if (p.root.parent !== scene) scene.add(p.root);
    rig.body.updateWorldMatrix(true, false);
    const seat = V.set(x, y + .09 - p.hip, z).applyMatrix4(rig.body.matrixWorld), floor = ground(door.x, door.z) ?? v.y;
    p.root.visible = true; p.root.position.set(door.x + (seat.x - door.x) * e, floor + (seat.y - floor) * e + Math.sin(Math.PI * t) * .16, door.z + (seat.z - door.z) * e);
    // In through the door, then round to look ahead.
    p.root.rotation.set(0, -(v.heading - Math.PI / 2 * (1 - e)), 0); p.pose(t > .55 ? 'sit' : 'walk', t > .55 ? this.time : t * 1.2);
  }
  /** One small mark over the person to find. For a player who drives, also a ring and a light at the curb. */
  private place(): void {
    const { job, world } = this, go = job.on && (job.phase === 'pickup' || job.phase === 'riding'), at = go ? job.target : null, curb = go ? job.curb : null, y = at && world.ground(at.x, at.z), low = curb && world.ground(curb.x, curb.z);
    this.mark.visible = typeof y === 'number' && typeof low === 'number';
    if (!this.mark.visible || !at || !curb) return;
    this.gem.visible = job.phase === 'pickup'; this.gem.position.set(at.x, (y as number) + 2.35 + Math.sin(this.time * 2.2) * .07, at.z); this.gem.rotation.y = this.time * 1.4;
    this.beam.visible = !job.auto; this.beam.position.set(curb.x, low as number, curb.z);
  }

  /** A new phase: cut to the side of the street at a stop, when the cab drives itself. */
  private frame(phase: string): void {
    if (phase !== 'boarding' && phase !== 'alighting') { if (phase === 'off') this.shot = null; return; }
    if (!this.job.auto) { this.shot = null; return; }
    const { vehicle: v, ground, open } = this.world, s = Math.sin(v.heading), c = Math.cos(v.heading), at = (f: number, r: number): Point => ({ x: v.x + s * f + c * r, z: v.z - c * f + s * r });
    for (const [f, r, h] of VIEWS) {
      const eye = at(f, r), y = ground(eye.x, eye.z);
      if (y === null || Math.abs(y - v.y) > 1.6) continue;
      let clear = true;
      for (let t = 0; t <= 1 && clear; t += .2) { const q = at(f * (1 - t), r + (1.9 - r) * t), g = ground(q.x, q.z); clear = open(q.x, q.z) && g !== null && g < Math.max(y, v.y) + h - .5; }
      if (!clear) continue;
      this.shot = { x: eye.x, y: Math.max(y, v.y - .4) + h, z: eye.z, look: new THREE.Vector3(v.x + c * 1.3, v.y + 1.05, v.z + s * 1.3), cab: { x: v.x, z: v.z, heading: v.heading } };
      return;
    }
    this.shot = null;
  }
  /** The camera at a stop. False: the ordinary camera. */
  aim(camera: THREE.PerspectiveCamera, dt: number): boolean {
    const { job } = this, { vehicle: v } = this.world, shot = this.shot;
    if (!shot) return false;
    const done = !job.on || !job.auto || job.paused && !job.locked || (job.phase === 'riding' || job.phase === 'pickup') && job.clock > LINGER || Math.hypot(v.x - shot.cab.x, v.z - shot.cab.z) > 40;
    if (done) { this.shot = null; return false; }
    // Follow the person on foot, and then the cab as it pulls away.
    const who = this.person?.root.parent === this.world.scene ? this.person : this.leaving[this.leaving.length - 1]?.figure, go = job.phase === 'riding' || job.phase === 'pickup';
    W.set(v.x, v.y + 1, v.z); if (!go && who?.root.visible) { V.copy(who.root.position).setY(who.root.position.y + 1.05); W.lerp(V, job.phase === 'call' ? .85 : .6); }
    shot.look.lerp(W, Math.min(1, dt * (go ? 3 : 1.8)));
    camera.position.set(shot.x, shot.y, shot.z); camera.lookAt(shot.look);
    // An upright phone sees little to each side: open the lens until the door and the passenger fit.
    const fov = Math.max(46, Math.min(76, 2 * Math.atan(.36 / camera.aspect) * 180 / Math.PI));
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return true;
  }
  /** Nobody and nothing of the shift stays in the world. */
  clear(): void { this.person?.dispose(); this.person = null; this.of = 0; for (const l of this.leaving.splice(0)) l.figure.dispose(); this.mark.visible = false; this.shot = null; this.phase = ''; this.world.rig.setDoor(0); this.world.rig.sitBack(false); this.world.rig.cabin.value = 0; }
  dispose(): void { this.clear(); this.mark.removeFromParent(); this.cloth.dispose(); for (const m of [this.gem, this.beam]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
const V = new THREE.Vector3(), W = new THREE.Vector3();
