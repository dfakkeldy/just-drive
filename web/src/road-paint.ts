import { fixtureFaces, type Destructible } from './areas/destructible';
import * as THREE from 'three';
import data from './observed-road-paint.json';
import { artTag } from './art-tags';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Terrain } from './terrain';

type ReplacedEnd = { street:string; baseEnd:number };
type Box = [number, number, number, number];
type Piece = [x: number, z: number][];
/** 50 m of one mesh: its corners, its pieces and the pieces of other spans that touch them, its box on the land, the
 * corners it shares with other spans, the ground it was last laid on, whether that
 * ground is drawn near the camera, and, for each corner without a known height, how far off its borrowed height is. */
type WallEnd = { road: [number, number]; face: [number, number]; back: [number, number]; top: number; lift: number };
type Span = { mesh: THREE.Mesh; from: number; to: number; pieces: Piece[]; box: Box; shared: Shared[]; stamp: string; laid: boolean; seen: boolean; gaps: Map<number, number>; lifts?: Map<number, number>; foot?: Map<number, WallEnd>; level?: Map<number,[number,number]> };
/** Corner `at` of a span is also corner `there` of `span`. */
type Shared = { at: number; span: Span; there: number };
type Chunk = { mesh: THREE.Mesh; spans: Span[] };

/** Paint that was never laid waits here, far under the ground. */
const BURIED = -100;

const emptyBox = (): Box => [Infinity, Infinity, -Infinity, -Infinity];
function grow(box: Box, x: number, z: number) {
  box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
  box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
}

const corner = (x: number, z: number) => x + ',' + z;

/** Spans are laid one at a time, so each must know the pieces across its ends and the corners it shares. */
function joinSpans(spans: Span[]) {
  const owners = new Map<string, { span: Span; at: number }[]>();
  for (const span of spans) {
    const pos = span.mesh.geometry.getAttribute('position');
    for (let at = span.from; at < span.to; at++) {
      if(span.level?.has(at))continue;
      const key = corner(pos.getX(at), pos.getZ(at));
      const here = owners.get(key);
      if (here) here.push({ span, at }); else owners.set(key, [{ span, at }]);
    }
  }
  for (const here of owners.values()) for (const a of here) for (const b of here) {
    if (a.span !== b.span) a.span.shared.push({ at: a.at, span: b.span, there: b.at });
  }
  const own = spans.map(span => [...span.pieces]);
  for (const [i, pieces] of own.entries()) for (const piece of pieces) {
    const touching = new Set(piece.flatMap(([x, z]) => owners.get(corner(x, z))!.map(owner => owner.span)));
    touching.delete(spans[i]);
    for (const span of touching) span.pieces.push(piece);
  }
}

function makeChunk(shapes: PaintShape[], origin: readonly [number, number], material: THREE.Material): Chunk {
  const geometry = new THREE.BufferGeometry(), mesh = new THREE.Mesh(geometry, material);
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const spans: Span[] = [];
  const fixtures = new Map<Destructible, [number,number][]>();
  const part = (shape: PaintShape) => Math.floor(shape.station / 50);
  shapes.sort((a, b) => part(a) - part(b));
  for (const [i, shape] of shapes.entries()) {
    if (!i || part(shape) !== part(shapes[i - 1])) spans.push({ mesh, from: positions.length / 3, to: 0, pieces: [], box: emptyBox(), shared: [], stamp: '', laid: false, seen: false, gaps: new Map() });
    const span = spans.at(-1)!;
    const base = positions.length / 3;
    // Stronger than the numbers in shaders.ts: the ground is lit differently, and this looks the same beside it.
    const yellow = shape.worn ? [0.68, 0.51, 0.15] : [1.15, 0.80, 0.12];
    const rgb = shape.tint ?? (shape.colour === 'yellow' ? yellow : [1.0, 0.95, 0.82]);
    const piece: Piece = shape.points.map(([e, n]) => [Math.fround(e - origin[0]), Math.fround(origin[1] - n)]);
    const level=shape.levelAt;
    const root:[number,number]|undefined=level ? [level[0]-origin[0],origin[1]-level[1]] : undefined;
    if(root)grow(span.box,...root);
    else span.pieces.push(piece);
    for (const [i, [x, z]] of piece.entries()) {
      if(root)(span.level ??= new Map()).set(positions.length/3,root);
      const at = shape.foot?.[i];
      if (at) {
        const toWorld = ([e, n]: [number, number]): [number, number] => [e - origin[0], origin[1] - n];
        const road = toWorld(at.road), face = toWorld(at.face), back = toWorld(at.back);
        (span.foot ??= new Map()).set(positions.length / 3, { road, face, back,
          top: at.top, lift: shape.heights?.[i] ?? 0 });
        grow(span.box, ...road);
        grow(span.box, ...face);
        grow(span.box, ...back);
      }
      const lift = shape.heights?.[i] ?? shape.lift;
      if (lift) (span.lifts ??= new Map()).set(positions.length / 3, lift);
      positions.push(x, BURIED, z);
      colours.push(...rgb);
      grow(span.box, x, z);
    }
    span.to = positions.length / 3;
    const first=indices.length;
    for (let i = 2; i < shape.points.length; i++) {
      indices.push(base, base + i - 1, base + i);
      // A chair slat or beam can be seen from both sides.
      if(level)indices.push(base,base+i,base+i-1);
    }
    const target=fixtureFaces.get(shape);
    if(target){
      const pieces=fixtures.get(target)??[], last=pieces.at(-1);
      if(last && last[1]===first)last[1]=indices.length;
      else pieces.push([first,indices.length]);
      fixtures.set(target,pieces);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  // Streets are nearly level: one upward normal gives the light of the road around the paint.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  geometry.setIndex(indices);
  for(const [target,pieces] of fixtures)for(const [first,end] of pieces){
    const index=geometry.index!, saved=index.array.slice(first,end);
    target.toggle(down=>{
      if(down)index.array.fill(saved[0],first,end);
      else index.array.set(saved,first);
      index.addUpdateRange(first,end-first);
      index.needsUpdate=true;
    });
  }
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { mesh, spans };
}

/** Lay one span on the drawn ground. Ground behind the camera is not drawn: a corner there takes the height of the
 * loaded ground, or of the nearest known corner, so no piece of paint reaches into view as a spike. */
function lay(span: Span, terrain: Terrain): boolean {
  const pos = span.mesh.geometry.getAttribute('position');
  const heights = new Map<string, number | null>();
  const ground = (x: number, z: number) => {
    const key = corner(x, z);
    let y = heights.get(key);
    if (y === undefined) heights.set(key, y = terrain.meshHeightAt(x, z, true) ?? terrain.meshHeightAt(x, z));
    return y;
  };
  // A piece is flat, so a crest in the road can come through its middle. Lift its corners, and the same corners of
  // its neighbours, so no crack opens between them.
  const rises = new Map<string, number>();
  for (const piece of span.pieces) {
    let x = 0, y = 0, z = 0;
    for (const [px, pz] of piece) { x += px / piece.length; y += (ground(px, pz) ?? NaN) / piece.length; z += pz / piece.length; }
    if (Number.isNaN(y)) continue;
    const rise = (ground(x, z) ?? -Infinity) - y;
    if (rise > 0.005) for (const [px, pz] of piece) rises.set(corner(px, pz), Math.max(rise, rises.get(corner(px, pz)) ?? 0));
  }
  span.gaps.clear();
  const known: [number, number, number][] = [], missing: [number, number, number][] = [];
  for (let i = span.from; i < span.to; i++) {
    const foot = span.foot?.get(i);
    const base=span.level?.get(i),probe=base ?? foot?.road;
    const x = probe?.[0] ?? pos.getX(i), z = probe?.[1] ?? pos.getZ(i), y = ground(x, z);
    if (foot && y !== null && foot.lift > 0) {
      const bank = Math.max(ground(...foot.face) ?? y, ground(...foot.back) ?? y);
      const height = Math.max(foot.top, bank - y + .32);
      span.lifts!.set(i, height * foot.lift / foot.top);
    }
    if (y === null) missing.push([i, x, z]);
    else { known.push([x, y, z]); pos.setY(i, y + 0.028 + (span.lifts?.get(i) ?? 0) + (base ? 0 : rises.get(corner(x, z)) ?? 0)); }
  }
  for (const [i, x, z] of known.length ? missing : []) {
    let near = Infinity;
    for (const k of known) {
      const gap = Math.hypot(k[0] - x, k[2] - z);
      if (gap < near) { near = gap; pos.setY(i, k[1] + 0.028 + (span.lifts?.get(i) ?? 0)); span.gaps.set(i, gap); }
    }
  }
  return known.length > 0;
}

export class RoadPaint {
  readonly group = new THREE.Group();
  private readonly chunks: Chunk[] = [];
  private readonly range: number;
  private readonly material = new THREE.MeshLambertMaterial({
    vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  /** Paint lies on the road, so the road's night light falls on it too (night.ts). */
  get groundMaterials(): readonly THREE.MeshLambertMaterial[] { return [this.material]; }
  private readonly stale: Span[] = [];
  private disposed = false;

  constructor(roads: readonly Road[], area: string, origin: readonly [number, number], low: boolean, era: string,
    surfaces: PaintShape[] = [], replacedApproaches?: ReadonlySet<string>, replacedEnd?: ReplacedEnd,
    replacedLines?: ReadonlySet<string>) {
    artTag(this.material, 'lanePaint');
    this.range = low ? 300 : 500;
    if (era === '1884') return;
    const batches = new Map<string, PaintShape[]>();
    // When the road moves, draw its fitted stripe and stop bar once.
    const streets=replacedLines?.size ? data.streets.filter(s=>!replacedLines.has(s.name)) : data.streets;
    const mapped = paintShapes(streets, roads, area, low);
    // A fitted approach can replace the narrow taper at either end.
    // Keep the rest of the original stripes up to the join.
    const layers = replacedApproaches?.size || replacedEnd ? mapped.filter(s =>
      !(s.station < 0 && replacedApproaches?.has(s.street)) &&
      !(s.station > s.baseEnd && replacedEnd?.street===s.street && Math.abs(replacedEnd.baseEnd-s.baseEnd)<.01)) : mapped;
    for (const shape of layers.concat(surfaces)) {
      // In town one large square would draw even the curbs and stair
      // details a kilometre away. Let distant blocks leave the frame.
      // Keep the longer batches for the sparse rural and highway lines.
      const length = low && !shape.tint ? 1000 : 250;
      const last = Math.ceil(shape.baseEnd / length) - 1;
      const anchor=shape.levelAt ?? shape.points[0];
      const key = shape.tint
        ? 'street:' + Math.floor(anchor[0] / length) + ':' + Math.floor(anchor[1] / length)
        : (shape.surveyKey ?? shape.street) + ':' + Math.max(0, Math.min(Math.floor(shape.station / length), last));
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(shape);
    }
    for (const shapes of batches.values()) {
      const chunk = makeChunk(shapes, origin, this.material);
      this.chunks.push(chunk);
      this.group.add(chunk.mesh);
    }
    joinSpans(this.chunks.flatMap(chunk => chunk.spans));
  }

  /** The paint of one area and era, or null when the land has no matching street. */
  static forArea(roads: readonly Road[], area: string, origin: readonly [number, number], low: boolean, era: string,
    surfaces?: PaintShape[], replacedApproaches?: ReadonlySet<string>, replacedEnd?: ReplacedEnd,
    replacedLines?: ReadonlySet<string>): RoadPaint | null {
    const paint = new RoadPaint(roads, area, origin, low, era, surfaces, replacedApproaches, replacedEnd, replacedLines);
    if (paint.chunks.length) return paint;
    paint.dispose();
    return null;
  }

  update(terrain: Terrain, camera: THREE.Vector3) {
    for (const { spans } of this.chunks) {
      // From the paint itself: a box round a whole slanting street also covers a lot of land with no paint.
      const near = spans.some(({ box }) => {
        const dx = Math.max(box[0] - camera.x, camera.x - box[2], 0);
        const dz = Math.max(box[1] - camera.z, camera.z - box[3], 0);
        return dx * dx + dz * dz <= this.range * this.range;
      });
      for (const span of spans) {
        const stamp = near ? terrain.drawnOver(span.box[0], span.box[1], span.box[2], span.box[3]) : '';
        span.seen = stamp !== '';
        if (span.seen && stamp !== span.stamp) { span.stamp = stamp; this.stale.push(span); }
      }
    }
    const changed = new Set<THREE.Mesh>();
    for (const span of this.stale) span.laid = lay(span, terrain);
    for (const span of this.stale) {
      if (!span.laid) continue;
      changed.add(span.mesh);
      // A shared corner has one height, or a crack opens: the better known one. Out of sight, the rest of the other span can be out of date
      // by now, so that span is laid again when it comes back.
      const pos = span.mesh.geometry.getAttribute('position');
      for (const { at, span: other, there } of span.shared) {
        if (!other.laid) continue;
        const otherPos = other.mesh.geometry.getAttribute('position');
        const gap = span.gaps.get(at) ?? 0, otherGap = other.gaps.get(there) ?? 0;
        const delta = (span.lifts?.get(at) ?? 0) - (other.lifts?.get(there) ?? 0);
        if (other.seen && gap > otherGap) { pos.setY(at, otherPos.getY(there) + delta); span.gaps.set(at, otherGap); continue; }
        otherPos.setY(there, pos.getY(at) - delta); other.gaps.set(there, gap);
        changed.add(other.mesh);
        if (!other.seen) other.stamp = '';
      }
    }
    for (const { mesh, spans } of this.chunks) mesh.visible = spans.some(span => span.seen && span.laid);
    this.stale.length = 0;
    for (const { geometry } of changed) { geometry.getAttribute('position').needsUpdate = true; geometry.computeBoundingSphere(); }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const { mesh } of this.chunks) mesh.geometry.dispose();
    this.chunks.length = 0;
    this.group.clear();
    this.material.dispose();
  }
}
