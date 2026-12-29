import * as THREE from 'three';
import { instanceBox } from './instance-box';
import type { Roads } from './roads';
import type { Terrain } from './terrain';
import { untoned } from './finish-shaders';
import { MEASURED_STREET, observedPoles, type SignalFace, type SignalLayout, SIGNAL_JUNCTIONS, signalLamp, signalStopDistance, type SignalStop } from './traffic-signal-rules';

const LAMP_NAMES = ['red', 'amber', 'green'] as const;
const LAMP_COLOURS = [0xff3020, 0xffb820, 0x28ff70] as const;
const LAMP_OFF = 0x080a08;

/** Heads within this distance of the camera take their ground height. */
export const GROUND_RANGE = 800;
/** Beyond this distance from every head the group is hidden (lamps 0.29 m across are sub-pixel there). */
export const DRAW_RANGE = 1000;
type Head = SignalFace & { y: number | null };
type Part = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4; height: number };
type Pole = { x: number; z: number; height: number; arm?: { heading: number; length: number };
  heads: SignalFace[]; pedestrians: SignalFace[] };

/** Half a tube over a lamp, with an outer and an inner face. A double-sided material would need its own shader program. */
function hood() {
  const tube = new THREE.CylinderGeometry(0.16, 0.16, 0.19, 4, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2);
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const outer = tube.getAttribute(name).array;
    geometry.setAttribute(name, new THREE.Float32BufferAttribute([...outer, ...outer.map(v => name === 'normal' ? -v : v)], 3));
  }
  const index = [...tube.index!.array], points = tube.getAttribute('position').count;
  geometry.setIndex([...index, ...[...index].reverse().map(i => i + points)]);
  tube.dispose();
  return geometry;
}

export class TrafficSignals {
  readonly group = new THREE.Group();
  readonly stops: SignalStop[] = [];
  private seconds = 0;
  private heads: Head[] = [];
  private walks: SignalFace[] = [];
  private mounts: { pole: Pole; heads: Head[]; parts: Part[] }[] = [];
  /** Red, amber and green of head 0, then of head 1, and so on. */
  private lamps: THREE.InstancedMesh;
  private squares: THREE.InstancedMesh;
  private lastWalk: boolean[] = [];
  private color = new THREE.Color();
  /** The lamp each head showed last; compared in place each frame, so the frame allocates nothing. */
  private lastLamp: string[] = [];
  private groundTick = 0;
  constructor(area: string, village: readonly [number, number], roads: Roads, private terrain: Terrain, historical: boolean,
    layouts?: ReadonlyMap<string, SignalLayout>) {
    this.group.name = 'Evidence placed traffic signals';
    const poles: Pole[] = [];
    if (!historical) for (const junction of SIGNAL_JUNCTIONS) {
      if (junction.area !== area) continue;
      const cx = junction.east - village[0], cz = village[1] - junction.north;
      const approaches = junction.approaches.map(approach => {
        const dx = Math.sin(approach.heading), dz = Math.cos(approach.heading);
        return { ...approach, dx, dz, hit: roads.nearest(cx + dx * 18, cz + dz * 18, 12, r => r.name === approach.road) };
      });
      // The real poles stand beside the real width of the street. On land with the old, narrow street they would stand in
      // the grass, so the guessed poles stay there.
      const layout = approaches.every(a => a.hit) ? layouts?.get(junction.id) : undefined;
      const observed = layout || approaches.some(a => a.hit?.road.correction === MEASURED_STREET)
        ? observedPoles(junction, village, layout) : undefined;
      for (const { hit, dx, dz, ...approach } of approaches) {
        if (!hit) continue; // Never invent a pole when its mapped road is absent.
        const [bar, turn] = layout?.stopBars?.filter(s => s.road === approach.road && s.dx * dx + s.dz * dz > .9) ?? [];
        const stop: SignalStop = bar
          ? { x: bar.east - village[0], z: village[1] - bar.north, dx: bar.dx, dz: bar.dz,
            halfWidth: bar.halfWidth, phase: approach.phase, junction }
          : { x: hit.x + dx * 6, z: hit.z + dz * 6, dx, dz,
            halfWidth: hit.road.halfWidth, phase: approach.phase, junction };
        if (turn) stop.turn = { x: turn.east - village[0], z: village[1] - turn.north,
          dx: turn.dx, dz: turn.dz, halfWidth: turn.halfWidth };
        this.stops.push(stop);
        if (observed) continue;
        const shoulder = hit.road.halfWidth + 1.2;
        const x = hit.x + dz * shoulder, z = hit.z - dx * shoulder;
        poles.push({ x, z, height: 4.7, pedestrians: [],
          heads: [{ x, z, heading: approach.heading, height: 4.15, phase: approach.phase, junction }] });
      }
      // The civic drive is an unnamed link. The north-facing lamps
      // already stand on this junction, so it needs just its own bar.
      const exit=layout?.exit;
      if (exit && observed && roads.nearest(exit.east-village[0],village[1]-exit.north,5,
          road=>road.id===exit.road && !road.name && !road.bridge)) {
        this.stops.push({x:exit.east-village[0],z:village[1]-exit.north,dx:exit.dx,dz:exit.dz,
          halfWidth:exit.halfWidth,phase:exit.phase,junction});
      }
      if (observed) poles.push(...observed);
    }
    const { lamps, squares } = this.build(poles);
    this.lamps = lamps;
    this.squares = squares;
  }
  private build(poles: Pole[]) {
    const faces = poles.flatMap(p => p.heads);
    const count = faces.length, walks = poles.reduce((n, p) => n + p.pedestrians.length, 0);
    const plates = faces.filter(h => h.height === 5.7).length;
    const visors = faces.filter(h => h.height !== 4.15).length * 3;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    const batch = (geometry: THREE.BufferGeometry, size: number, color?: number) => {
      const material = color === undefined ? untoned(new THREE.MeshBasicMaterial({ toneMapped: false }))
        : new THREE.MeshLambertMaterial({ color });
      const mesh = new THREE.InstancedMesh(geometry, material, size);
      mesh.frustumCulled = false;
      mesh.visible = size > 0;   // an empty mesh would still compile its shader
      for (let i = 0; i < size; i++) mesh.setMatrixAt(i, hidden);
      this.group.add(mesh);
      return mesh;
    };
    // Keep all ten points of each lens, triangulated from the rim.
    const lens = new THREE.CircleGeometry(0.145, 10);
    lens.setIndex(Array.from({length:8},(_,i)=>[1,i+2,i+3]).flat());
    const posts = batch(new THREE.CylinderGeometry(0.075, 0.11, 1, 5), poles.length + poles.filter(p => p.arm).length, 0x858b89);
    const boxes = batch(instanceBox(), count + walks + plates, 0xe0a010);
    const lamps = batch(lens, count * LAMP_NAMES.length);
    const shades = batch(hood(), visors, 0x242622);
    const squares = batch(new THREE.PlaneGeometry(0.27, 0.27), walks);
    const pose = new THREE.Object3D();
    let post = 0, plate = count + walks, shade = 0;
    for (const pole of poles) {
      const heads = pole.heads.map(h => ({ ...h, y: null }));
      const parts: Part[] = [];
      this.mounts.push({ pole, heads, parts });
      // Store each transform once. Only its ground height changes as land loads.
      function place(mesh: THREE.InstancedMesh, index: number, at: { x: number; z: number },
        height: number, angle = 0, forward = 0, w = 1, h = 1, d = 1, tilt = 0) {
        pose.position.set(at.x + forward * Math.sin(angle), height, at.z + forward * Math.cos(angle));
        pose.rotation.set(tilt, angle, 0, 'YXZ');
        pose.scale.set(w, h, d);
        pose.updateMatrix();
        parts.push({ mesh, index, matrix: pose.matrix.clone(), height });
      }
      place(posts, post++, pole, pole.height / 2, 0, 0, 1, pole.height);
      if (pole.arm) {
        const { heading, length } = pole.arm;
        place(posts, post++, pole, pole.height - 0.35, heading, length / 2, 0.59, length, 0.59, Math.PI / 2);
      }
      for (const h of heads) {
        const i = this.heads.push(h) - 1, old = h.height === 4.15;
        if (old) place(boxes, i, h, h.height, h.heading, 0, 0.46, 1.15, 0.24);
        else place(boxes, i, h, h.height, h.heading, 0, 0.36, 1.05, 0.22);
        if (h.height === 5.7) place(boxes, plate++, h, h.height, h.heading, -0.135, 0.7, 1.35, 0.05);
        for (let lamp = 0; lamp < LAMP_NAMES.length; lamp++) {
          const y = h.height + (1 - lamp) * 0.34;
          place(lamps, i * LAMP_NAMES.length + lamp, h, y, h.heading, old ? 0.126 : 0.12);
          if (!old) place(shades, shade++, h, y, h.heading, 0.205);
        }
      }
      for (const h of pole.pedestrians) {
        const i = this.walks.push(h) - 1;
        place(boxes, count + i, h, h.height, h.heading, 0, 0.4, 0.4, 0.2);
        place(squares, i, h, h.height, h.heading, 0.11);
      }
    }
    this.group.visible = count > 0;
    return { lamps, squares };
  }
  /** The signals for one area and era, or null when no sourced approach matches a baked road there. */
  static forArea(area: string, village: readonly [number, number], roads: Roads, terrain: Terrain, historical: boolean,
    layouts?: ReadonlyMap<string, SignalLayout>): TrafficSignals | null {
    const signals = new TrafficSignals(area, village, roads, terrain, historical, layouts);
    return signals.stops.length ? signals : null;
  }
  /** Wire ambient traffic to this method. Uses the same clock and phases as the visible heads. */
  stopDistance(x: number, z: number, forwardX: number, forwardZ: number): number {
    return signalStopDistance(this.stops, this.seconds, x, z, forwardX, forwardZ);
  }
  update(dt: number, focus: THREE.Vector3, realDt = dt): void {
    if (!this.heads.length) return;
    this.seconds += Math.max(0, dt);
    this.groundTick -= Math.max(0, realDt);
    if (this.groundTick <= 0) {
      this.groundTick = 0.5;
      let nearest = Infinity;
      for (const { pole, heads, parts } of this.mounts) {
        let distance = Infinity;
        for (const h of heads) distance = Math.min(distance, Math.hypot(h.x - focus.x, h.z - focus.z));
        nearest = Math.min(nearest, distance);
        if (distance > GROUND_RANGE) continue;
        const y = this.terrain.heightAt(pole.x, pole.z);
        if (y === null || y === heads[0].y) continue;
        for (const h of heads) h.y = y;
        for (const part of parts) {
          part.matrix.elements[13] = y + part.height;
          part.mesh.setMatrixAt(part.index, part.matrix);
          part.mesh.instanceMatrix.needsUpdate = true;
        }
      }
      // The meshes are not frustum culled, so far from every junction the group itself goes: no draws.
      this.group.visible = nearest <= DRAW_RANGE;
    }
    let lit = false;
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i];
      const active = signalLamp(this.seconds, h.junction.offset, h.phase);
      if (this.lastLamp[i] === active) continue;
      this.lastLamp[i] = active; lit = true;
      for (let lamp = 0; lamp < LAMP_NAMES.length; lamp++) {
        this.color.setHex(LAMP_NAMES[lamp] === active ? LAMP_COLOURS[lamp] : LAMP_OFF);
        this.lamps.setColorAt(i * LAMP_NAMES.length + lamp, this.color);
      }
    }
    for (let i = 0; i < this.walks.length; i++) {
      const h = this.walks[i];
      const walk = signalLamp(this.seconds, h.junction.offset, h.phase) === 'green';
      if (this.lastWalk[i] === walk) continue;
      this.lastWalk[i] = walk;
      this.squares.setColorAt(i, this.color.setHex(walk ? 0xffffff : 0xff7a20));
      this.squares.instanceColor!.needsUpdate = true;
    }
    if (lit) this.lamps.instanceColor!.needsUpdate = true;
  }
}
