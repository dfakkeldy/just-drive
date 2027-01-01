import * as THREE from 'three';
import { Mesher, type RGB } from './yard-kit';
import { PARKED_COLOURS, vehicleShape } from './parked';
import type { TrafficCar } from './ambient-traffic';

export type Model = 'car' | 'pickup' | 'truck';
export const DRAW = 410;
const colours = [8, 9, 2, 6, 4, 1].map(i => new THREE.Color(PARKED_COLOURS[i]));
const size = { car: [2.25, .9], pickup: [2.85, 1], truck: [4, 1.16] };
const glass: RGB = [.045, .08, .12], tyre: RGB = [.025, .024, .023];

function shape(model: Model, colour: THREE.Color, far: boolean) {
  const m = new Mesher(), body: RGB = [colour.r, colour.g, colour.b];
  const [half, w] = size[model];
  if (model === 'truck') {
    m.box(-1.32, 2.07, 0, 5.34, 2.46, 2.3, [.71, .7, .65]);
    m.box(2.63, 1.31, 0, 2.62, 1.68, 2.2, body);
    m.box(2.52, 2.23, 0, 2.46, .85, 2.14, glass);
    m.box(2.48, 2.7, 0, 2.62, .19, 2.21, body);
    m.box(0, .71, 0, 8, .49, 2, tyre);
    if (!far) {
      for (const s of [-1, 1]) {
        for (const x of [-2.96, -1.87, 2.87]) m.cyl(x, .5, s*.96, .5, .37, tyre, 'z', 8);
        m.box(3.96, 1, s*.8, .05, .2, .4, [.9,.9,.82]);
        m.box(-4, .86, s*.91, .05, .16, .32, [.5,.04,.03]);
      }
      m.box(3.96, 1.38, 0, .06, .78, 1.15, tyre);
    }
  } else if (far) {
    m.box(0, .67, 0, 2*half, .85, 2*w, body);
    m.box(model === 'pickup' ? .5 : -.3, 1.26, 0, 2.46, model === 'pickup' ? .96 : .53, w*1.8, glass);
  } else vehicleShape(m, model === 'pickup' ? 2 : 0, null, body);
  return m.geometry();
}

// Keep the contact meshes separate for panel damage. Send one buffer to
// the GPU, including any bent panels. Never modify the shared originals.
export class TrafficFleet extends THREE.Group {
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly batch: THREE.Mesh;
  private readonly positionBuffer: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly point = new THREE.Vector3();
  private readonly paint = new Map<TrafficCar, number>();
  eye?: THREE.Vector3;
  constructor(private readonly cars: TrafficCar[], private readonly low: boolean, material: THREE.MeshLambertMaterial) {
    super();
    const geometry = new THREE.BufferGeometry();
    const buffer = (key: string, n: number) => {
      const attr = new THREE.BufferAttribute(new Float32Array(cars.length * 360 * 3 * n), n);
      geometry.setAttribute(key, attr.setUsage(THREE.DynamicDrawUsage));
      return attr;
    };
    this.positionBuffer = buffer('position', 3);
    this.normal = buffer('normal', 3);
    this.color = buffer('color', 3);
    this.batch = new THREE.Mesh(geometry, material);
    this.batch.frustumCulled = false;
    this.add(this.batch);
    cars.forEach((c, i) => this.dress(c, 'car', i));
  }
  private geometryFor(model: Model, paint: number, far: boolean) {
    const key = model + paint + far;
    let g = this.shapes.get(key);
    if (!g) {
      g = shape(model, colours[paint], far);
      this.shapes.set(key, g);
    }
    return g;
  }
  paintOf(c: TrafficCar) { return this.paint.get(c)!; }
  dress(c: TrafficCar, model: Model, paint: number) {
    c.model = model;
    this.paint.set(c, paint % colours.length);
    c.mesh.geometry = this.geometryFor(model, paint % colours.length, false);
    [c.solid.half, c.solid.halfWidth] = size[model];
  }
  override updateMatrixWorld(force?: boolean) {
    if (!this.visible || this.parent?.visible===false) return;
    let end = 0;
    for (const c of this.cars) {
      const mesh = c.mesh;
      if (!c.active || !mesh.visible) continue;
      const distance = this.eye?.distanceTo(mesh.position) ?? 0;
      if (distance >= DRAW) continue;
      const fade = Math.min(1, (DRAW - distance) / 80);
      const far = distance > (this.low ? 65 : 115);
      const paint = this.paintOf(c);
      const intact = mesh.geometry === this.geometryFor(c.model, paint, false);
      const g = far && intact ? this.geometryFor(c.model, paint, true) : mesh.geometry;
      const { position, normal, color } = g.attributes;
      mesh.updateMatrix();
      for (let i = 0; i < position.count; i++, end++) {
        // Ease the distant silhouette down to a pixel using the same
        // opaque shader as nearby cars. Smoke still sorts in front.
        const p = this.point.fromBufferAttribute(position, i).multiplyScalar(fade).applyMatrix4(mesh.matrix);
        this.positionBuffer.setXYZ(end, p.x, p.y, p.z);
        p.fromBufferAttribute(normal, i).applyQuaternion(mesh.quaternion);
        this.normal.setXYZ(end, p.x, p.y, p.z);
        this.color.setXYZ(end, color.getX(i), color.getY(i), color.getZ(i));
      }
    }
    this.batch.visible = end > 0;
    this.batch.geometry.setDrawRange(0, end);
    if (end) for (const a of [this.positionBuffer, this.normal, this.color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, end*a.itemSize);
      a.needsUpdate = true;
    }
    super.updateMatrixWorld(force);
  }
}
