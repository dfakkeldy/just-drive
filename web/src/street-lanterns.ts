import { Tipping, type Tilt } from './areas/tipping';
import * as THREE from 'three';
import type { Terrain } from './terrain';
import { untoned } from './finish-shaders';
import observed from './observed-street-lamps.json';

type Lamp = typeof observed.areas.pointtupper[number];
const areas: Record<string, Lamp[]> = observed.areas;
const BANNERS = [0x7a2a22, 0x26304a, 0x1f6b4a, 0xb9c6c4];
const BLACK = 0x161719, METAL = 0x9aa09e, LENS = 0xf3efdc;
const BURIED = -100;
const V = THREE.Vector3;

// Local x points to the road. Local z runs along the street.
class Batch {
  positions: number[] = [];
  colours: number[] = [];
  heights: number[] = [];
  ranges: number[] = [];
  position!: THREE.BufferAttribute;
  geometry = new THREE.BufferGeometry();

  add(shape: THREE.BufferGeometry, colour: number) {
    const points = shape.getAttribute('position'), index = shape.index;
    const c = new THREE.Color(colour);
    for (let i = 0; i < (index?.count ?? points.count); i++) {
      const j = index ? index.getX(i) : i;
      this.positions.push(points.getX(j), points.getY(j), points.getZ(j));
      this.colours.push(c.r, c.g, c.b);
    }
    shape.dispose();
  }

  place(x: number, z: number, bearing: number) {
    const dx = Math.sin(bearing), dz = -Math.cos(bearing);
    this.ranges.push(this.heights.length);
    for (let i = this.heights.length * 3; i < this.positions.length; i += 3) {
      const u = this.positions[i], w = this.positions[i + 2];
      this.positions[i] = x + u * dx - w * dz;
      this.heights.push(this.positions[i + 1]);
      this.positions[i + 1] += BURIED;
      this.positions[i + 2] = z + u * dz + w * dx;
    }
  }

  finish(material: THREE.Material) {
    this.ranges.push(this.heights.length);
    this.position = new THREE.Float32BufferAttribute(this.positions, 3);
    this.geometry.setAttribute('position', this.position);
    if (material.vertexColors) {
      this.geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
      this.geometry.computeVertexNormals();
    }
    this.positions = [];
    this.colours = [];
    return new THREE.Mesh(this.geometry, material);
  }

  ground(i: number, y: number) {
    for (let j = this.ranges[i]; j < this.ranges[i + 1]; j++) {
      this.position.setY(j, y + this.heights[j]);
    }
  }
}

function rod(body: Batch, a: THREE.Vector3, b: THREE.Vector3, sides: number) {
  const axis = b.clone().sub(a);
  const tube = new THREE.CylinderGeometry(0.012, 0.012, axis.length(), sides);
  tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()));
  const mid = a.lerp(b, 0.5);
  body.add(tube.translate(mid.x, mid.y, mid.z), BLACK);
}

function lantern(body: Batch, glass: Batch, height: number, colour: number, sides: number) {
  const rim = height - 0.16;
  body.add(new THREE.CylinderGeometry(0.05, 0.07, 5.15, sides).translate(0, 2.575, 0), BLACK);
  body.add(new THREE.CylinderGeometry(0.045, 0.25, 0.16, sides).translate(0, rim + 0.08, 0), BLACK);
  glass.add(new THREE.CylinderGeometry(0.18, 0.18, 0.04, sides).translate(0, rim - 0.02, 0), LENS);
  const thin = sides === 4 ? 3 : 4;
  for (let i = 0; i < 4; i++) {
    const x = Math.cos(i * Math.PI / 2), z = Math.sin(i * Math.PI / 2);
    rod(body, new V(0.04 * x, 5.14, 0.04 * z), new V(0.175 * x, rim - 0.03, 0.175 * z), thin);
  }
  for (const y of [3.3, 4.65]) rod(body, new V(0, y, 0), new V(0.65, y, 0), thin);
  for (const angle of [0, Math.PI]) {
    body.add(new THREE.PlaneGeometry(0.55, 1.35).rotateY(angle).translate(0.355, 3.975, 0), colour);
  }
}

function curved(body: Batch, glass: Batch, height: number, sides: number) {
  // Join rings along a quarter ellipse. Each ring faces along the pole.
  const points: number[] = [], indices: number[] = [];
  const steps = sides, rise = height - 6.5;
  for (let j = -1; j <= steps; j++) {
    const a = Math.max(0, j) * Math.PI / (2 * steps);
    const x = 2.6 * (1 - Math.cos(a)), y = j < 0 ? 0 : 6.5 + rise * Math.sin(a);
    const tilt = Math.atan2(2.6 * Math.sin(a), rise * Math.cos(a));
    const r = j < 0 ? 0.09 : 0.065 - 0.015 * j / steps;
    for (let i = 0; i < sides; i++) {
      const b = 2 * Math.PI * i / sides, u = r * Math.cos(b);
      points.push(x + u * Math.cos(tilt), y - u * Math.sin(tilt), r * Math.sin(b));
      if (j < 0) continue;
      const p = j * sides + i, q = j * sides + (i + 1) % sides;
      indices.push(p, p + sides, q, q, p + sides, q + sides);
    }
  }
  const pole = new THREE.BufferGeometry().setIndex(indices);
  pole.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  body.add(pole, METAL);
  body.add(new THREE.BoxGeometry(0.6, 0.1, 0.25).translate(2.6, height, 0), METAL);
  glass.add(new THREE.BoxGeometry(0.5, 0.03, 0.2).translate(2.6, height - 0.065, 0), LENS);
}

export class StreetLanterns {
  readonly group = new THREE.Group();
  readonly lamps: { x: number; z: number; y: number | null }[] = [];
  private readonly fallen = new Map<number,{parts:Tipping[]; tilt:Tilt}>();
  tip(i:number, tilt?:Tilt) {
    const {x,y,z}=this.lamps[i];
    if(y===null)return;
    const parts=this.fallen.get(i)?.parts ?? this.batches.map(b=>new Tipping(b.geometry,b.ranges[i],b.ranges[i+1],x,y,z));
    for(const t of parts)t.apply(y,tilt);
    if(tilt)this.fallen.set(i,{parts,tilt});else this.fallen.delete(i);
    for(const mesh of this.meshes)if(mesh instanceof THREE.InstancedMesh)mesh.boundingSphere=null;
  }
  private batches: Batch[];
  private meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  private nextGround = 0;

  static forArea(area: string, village: readonly [number, number], terrain: Terrain,
    modern: boolean, night: boolean, low: boolean): StreetLanterns | null {
    const lamps = areas[area];
    if (!modern || !Array.isArray(lamps) || !lamps.length) return null;
    return new StreetLanterns(lamps, village, terrain, night, low);
  }

  private constructor(data: Lamp[], village: readonly [number, number], private terrain: Terrain,
    night: boolean, low: boolean) {
    const body = new Batch(), glass = night ? new Batch() : body;
    this.batches = night ? [body, glass] : [body];
    const sides = low ? 4 : 8;
    data.forEach((lamp, i) => {
      const x = lamp.east - village[0], z = village[1] - lamp.north;
      this.lamps.push({ x, z, y: null });
      if (lamp.kind === 'curved') curved(body, glass, lamp.height, sides);
      else lantern(body, glass, lamp.height, BANNERS[i % 4], sides);
      for (const batch of this.batches) batch.place(x, z, THREE.MathUtils.degToRad(lamp.road));
    });
    this.meshes = [body.finish(new THREE.MeshLambertMaterial({ vertexColors: true }))];
    if (night) {
      // One coloured instance: the traffic lights draw this way, so both share one shader program.
      const lens = glass.finish(untoned(new THREE.MeshBasicMaterial({ toneMapped: false })));
      const lit = new THREE.InstancedMesh(lens.geometry, lens.material, 1);
      lit.setMatrixAt(0, new THREE.Matrix4());
      lit.setColorAt(0, new THREE.Color(0xffe2b0));
      this.meshes.push(lit);
    }
    this.group.add(...this.meshes);
    this.group.visible = false;
  }

  update(camera: THREE.Vector3): void {
    const now = performance.now(), tick = now >= this.nextGround;
    if (tick) this.nextGround = now + 500;
    let visible = false, changed = false;
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = this.lamps[i];
      const d2 = (camera.x - lamp.x) ** 2 + (camera.z - lamp.z) ** 2;
      if (tick && d2 <= 800 ** 2) {
        const y = this.terrain.heightAt(lamp.x, lamp.z);
        if (y !== null && y !== lamp.y) {
          lamp.y = y;
          changed = true;
          for (const batch of this.batches) batch.ground(i, y);
          const fallen=this.fallen.get(i); if(fallen)this.tip(i,fallen.tilt);
        }
      }
      if (lamp.y !== null && d2 <= 700 ** 2) visible = true;
    }
    this.group.visible = visible;
    if (changed) {
      for (const batch of this.batches) {
        batch.position.needsUpdate = true;
        batch.geometry.computeBoundingSphere();
      }
      // An instanced mesh keeps a sphere of its own, and the renderer culls by that one.
      for (const mesh of this.meshes) if (mesh instanceof THREE.InstancedMesh) mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.clear();
  }
}
