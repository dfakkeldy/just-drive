import * as THREE from 'three';
import data from './observed-road-paint.json';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Terrain } from './terrain';

type Box = [number, number, number, number];
/** 50 m of one mesh: its corners, their box on the land, and the ground they were last laid on. */
type Span = { from: number; to: number; box: Box; stamp: string; laid: boolean };
type Chunk = { box: Box; mesh: THREE.Mesh; spans: Span[] };

/** Paint that was never laid waits here, far under the ground. */
const BURIED = -100;

const emptyBox = (): Box => [Infinity, Infinity, -Infinity, -Infinity];
function grow(box: Box, x: number, z: number) {
  box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
  box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
}

function makeChunk(shapes: PaintShape[], origin: readonly [number, number], material: THREE.Material): Chunk {
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const box = emptyBox(), spans: Span[] = [];
  const part = (shape: PaintShape) => Math.floor(shape.station / 50);
  shapes.sort((a, b) => part(a) - part(b));
  for (const [i, shape] of shapes.entries()) {
    if (!i || part(shape) !== part(shapes[i - 1])) spans.push({ from: positions.length / 3, to: 0, box: emptyBox(), stamp: '', laid: false });
    const span = spans.at(-1)!;
    const base = positions.length / 3;
    const rgb = shape.colour === 'yellow' ? [0.55, 0.40, 0.04] : [0.55, 0.55, 0.52];
    for (const [e, n] of shape.points) {
      const x = e - origin[0], z = origin[1] - n;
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

/** Lay one span on the drawn ground. Ground behind the camera is not drawn and has no height: a corner there keeps its
 * old height, or takes its neighbour's, so no piece of paint reaches into view as a spike. */
function lay(span: Span, pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, terrain: Terrain): boolean {
  const heights: (number | null)[] = [];
  for (let i = span.from; i < span.to; i++) heights.push(terrain.meshHeightAt(pos.getX(i), pos.getZ(i), true));
  const known = heights.flatMap((y, k) => y === null ? [] : [k]);
  if (!known.length) return false;
  const gap = (k: number, i: number) => Math.hypot(pos.getX(span.from + k) - pos.getX(i), pos.getZ(span.from + k) - pos.getZ(i));
  let next = 0;
  for (const [k, y] of heights.entries()) {
    const i = span.from + k;
    if (known[next] < k && next < known.length - 1) next++;
    if (y === null && pos.getY(i) !== BURIED) continue;
    const before = known[Math.max(next - 1, 0)], after = known[next];
    pos.setY(i, (y ?? heights[gap(before, i) < gap(after, i) ? before : after]!) + 0.028);
  }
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
