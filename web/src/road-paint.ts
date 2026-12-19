import * as THREE from 'three';
import data from './observed-road-paint.json';
import { paintShapes, type PaintShape } from './road-paint-rules';
import type { Road } from './roads';
import type { Terrain } from './terrain';

type Box = [number, number, number, number];
type Chunk = { box: Box; mesh: THREE.Mesh; stamp?: string; next: number };

function makeChunk(shapes: PaintShape[], origin: readonly [number, number], material: THREE.Material): Chunk {
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const shape of shapes) {
    const base = positions.length / 3;
    const rgb = shape.colour === 'yellow' ? [0.55, 0.40, 0.04] : [0.55, 0.55, 0.52];
    for (const [e, n] of shape.points) {
      const x = e - origin[0], z = origin[1] - n;
      positions.push(x, 0, z);
      colours.push(...rgb);
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z);
      box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z);
    }
    for (let i = 2; i < shape.points.length; i++) indices.push(base, base + i - 1, base + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.visible = false;
  return { box, mesh, next: 0 };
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
      const stamp = terrain.drawnOver(...box);
      if (!stamp) continue;
      const geo = mesh.geometry, pos = geo.getAttribute('position');
      if (stamp !== chunk.stamp) { chunk.stamp = stamp; chunk.next = 0; }
      if (chunk.next < pos.count) {
        // Where ground is still missing, go on from that corner next time and do not measure the rest again.
        for (; chunk.next < pos.count; chunk.next++) {
          const y = terrain.meshHeightAt(pos.getX(chunk.next), pos.getZ(chunk.next), true);
          if (y == null) break;
          pos.setY(chunk.next, y + 0.028);
        }
        if (chunk.next < pos.count) continue;
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
      }
      mesh.visible = true;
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
