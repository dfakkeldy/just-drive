import * as THREE from 'three';
import data from './observed-road-paint.json';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Terrain } from './terrain';

type Box = [number, number, number, number];
type Piece = [x: number, z: number][];
/** 50 m of one mesh: its corners, its pieces and the pieces of other spans that touch them, their box on the land, and
 * the ground they were last laid on. */
type Span = { from: number; to: number; pieces: Piece[]; box: Box; stamp: string; laid: boolean };
type Chunk = { box: Box; mesh: THREE.Mesh; spans: Span[] };

/** Paint that was never laid waits here, far under the ground. */
const BURIED = -100;

const emptyBox = (): Box => [Infinity, Infinity, -Infinity, -Infinity];
function grow(box: Box, x: number, z: number) {
  box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
  box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
}

const corner = (x: number, z: number) => x + ',' + z;

/** Spans are laid one at a time, so each must know the pieces across its ends. */
function joinSpans(spans: Span[]) {
  const owners = new Map<string, Set<Span>>();
  const own = spans.map(span => [...span.pieces]);
  for (const [i, pieces] of own.entries()) for (const [x, z] of pieces.flat()) {
    const key = corner(x, z);
    if (!owners.has(key)) owners.set(key, new Set());
    owners.get(key)!.add(spans[i]);
  }
  for (const [i, pieces] of own.entries()) for (const piece of pieces) {
    const touching = new Set(piece.flatMap(([x, z]) => [...owners.get(corner(x, z))!]));
    touching.delete(spans[i]);
    for (const span of touching) span.pieces.push(piece);
  }
}

function makeChunk(shapes: PaintShape[], origin: readonly [number, number], material: THREE.Material): Chunk {
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const box = emptyBox(), spans: Span[] = [];
  const part = (shape: PaintShape) => Math.floor(shape.station / 50);
  shapes.sort((a, b) => part(a) - part(b));
  for (const [i, shape] of shapes.entries()) {
    if (!i || part(shape) !== part(shapes[i - 1])) spans.push({ from: positions.length / 3, to: 0, pieces: [], box: emptyBox(), stamp: '', laid: false });
    const span = spans.at(-1)!;
    const base = positions.length / 3;
    // Stronger than the numbers in shaders.ts: the ground is lit differently, and this looks the same beside it.
    const rgb = shape.colour === 'yellow' ? [1.15, 0.80, 0.12] : [1.0, 0.95, 0.82];
    const piece: Piece = shape.points.map(([e, n]) => [Math.fround(e - origin[0]), Math.fround(origin[1] - n)]);
    span.pieces.push(piece);
    for (const [x, z] of piece) {
      positions.push(x, BURIED, z);
      colours.push(...rgb);
      grow(box, x, z); grow(span.box, x, z);
    }
    span.to = positions.length / 3;
    for (let i = 2; i < shape.points.length; i++) indices.push(base, base + i - 1, base + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  // Streets are nearly level: one upward normal gives the light of the road around the paint.
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { box, mesh, spans };
}

/** Lay one span on the drawn ground. Ground behind the camera is not drawn: a corner there takes the height of the
 * loaded ground, or of the nearest known corner, so no piece of paint reaches into view as a spike. */
function lay(span: Span, pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, terrain: Terrain): boolean {
  const known: [number, number, number][] = [], missing: [number, number, number][] = [];
  for (let i = span.from; i < span.to; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = terrain.meshHeightAt(x, z, true) ?? terrain.meshHeightAt(x, z);
    if (y === null) missing.push([i, x, z]);
    else { known.push([x, y, z]); pos.setY(i, y + 0.028); }
  }
  if (!known.length) return false;
  for (const [i, x, z] of missing) {
    let near = Infinity;
    for (const k of known) {
      const gap = Math.hypot(k[0] - x, k[2] - z);
      if (gap < near) { near = gap; pos.setY(i, k[1] + 0.028); }
    }
  }
  if (missing.length) return true;
  // A piece is flat, so a crest in the road can come through its middle. Lift its corners, and the same corners of
  // its neighbours, so no crack opens between them.
  const heights = new Map(known.map(([x, y, z]) => [corner(x, z), y])), rises = new Map<string, number>();
  for (const piece of span.pieces) {
    let x = 0, y = 0, z = 0;
    for (const [px, pz] of piece) {
      const ground = heights.get(corner(px, pz)) ?? terrain.meshHeightAt(px, pz, true) ?? terrain.meshHeightAt(px, pz) ?? Infinity;
      x += px / piece.length; y += ground / piece.length; z += pz / piece.length;
    }
    const rise = (terrain.meshHeightAt(x, z, true) ?? -Infinity) - y;
    if (rise > 0.005) for (const [px, pz] of piece) rises.set(corner(px, pz), Math.max(rise, rises.get(corner(px, pz)) ?? 0));
  }
  if (rises.size) for (let i = span.from; i < span.to; i++) pos.setY(i, pos.getY(i) + (rises.get(corner(pos.getX(i), pos.getZ(i))) ?? 0));
  return true;
}

export class RoadPaint {
  readonly group = new THREE.Group();
  private readonly chunks: Chunk[] = [];
  private readonly range: number;
  private readonly material = new THREE.MeshLambertMaterial({
    vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  private disposed = false;

  constructor(roads: readonly Road[], area: string, origin: readonly [number, number], low: boolean, era: string) {
    this.range = low ? 300 : 500;
    if (era === '1884') return;
    const batches = new Map<string, PaintShape[]>();
    for (const shape of paintShapes(data.streets, roads, area, low)) {
      const key = shape.street + ':' + Math.floor(shape.station / 250);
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

  /** The paint of one area and era, or null when the land has no street with a measured width there. */
  static forArea(roads: readonly Road[], area: string, origin: readonly [number, number], low: boolean, era: string): RoadPaint | null {
    const paint = new RoadPaint(roads, area, origin, low, era);
    return paint.chunks.length ? paint : null;
  }

  update(terrain: Terrain, camera: THREE.Vector3) {
    for (const chunk of this.chunks) {
      const { mesh, box } = chunk;
      const [x0, z0, x1, z1] = box;
      mesh.visible = false;
      const dx = Math.max(x0 - camera.x, camera.x - x1, 0);
      const dz = Math.max(z0 - camera.z, camera.z - z1, 0);
      if (dx * dx + dz * dz > this.range * this.range) continue;
      const geo = mesh.geometry, pos = geo.getAttribute('position');
      let changed = false;
      for (const span of chunk.spans) {
        const stamp = terrain.drawnOver(...span.box);
        if (stamp && stamp !== span.stamp) { span.stamp = stamp; span.laid = lay(span, pos, terrain); changed ||= span.laid; }
        mesh.visible ||= !!stamp && span.laid;
      }
      if (changed) { pos.needsUpdate = true; geo.computeBoundingSphere(); }
    }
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
