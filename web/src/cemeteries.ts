import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TONES } from './cemetery-graves';
import type { Terrain, Manifest } from './terrain';
import type { Place } from './places';
import { freezeLocalTransform } from './scene-freeze';
import { pushOut, type Pushable, type Solid } from './parked';
import { HEDGE_THICK, cemeteryPlaces, distance, drawnSolids, edgeKind, fenceSegments, inside, stoneLayout, type Cemetery, type CemeteryFile, type Point } from './cemetery-rules';

/** Anonymous shapes: no text and no textures. Kinds 0 to 2 are decorative; 3 to 8 are unit shapes scaled to a measured marker. */
export function stoneGeometry(kind: number, low: boolean): THREE.BufferGeometry {
  const block = (w: number, h: number, t: number, y = 0) => new THREE.BoxGeometry(w, h, t).translate(0, y + h / 2, 0);
  const slab = (outline: [number, number][]) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
  };
  if (kind === 3) {                                            // rounded tablet: an elliptic head on straight sides
    if (low) return block(1, 0.88, 1);
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0); shape.lineTo(0.5, 0); shape.lineTo(0.5, 0.75);
    shape.absellipse(0, 0.75, 0.5, 0.25, 0, Math.PI, false); shape.lineTo(-0.5, 0);
    return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -0.5);
  }
  if (kind === 4) return low ? block(1, 0.9, 1)                // shouldered tablet: square shoulders and a low peak
    : slab([[-0.5, 0], [0.5, 0], [0.5, 0.8], [0.36, 0.86], [0.22, 0.88], [0, 1], [-0.22, 0.88], [-0.36, 0.86], [-0.5, 0.8]]);
  if (kind === 5 || kind === 6 || kind === 8) {
    const parts = kind === 5
      ? [block(1, 0.28, 1), block(0.76, 0.58, 0.76, 0.28), block(0.84, 0.14, 0.84, 0.86)]          // pedestal: base, die and cap
      : kind === 6
      ? [block(1, 0.22, 1), block(0.68, 0.32, 0.68, 0.22), block(0.18, 0.46, 0.18, 0.54), block(0.76, 0.085, 0.18, 0.77),
        new THREE.TorusGeometry(1, 0.22, 6, 16).scale(0.24, 0.095, 0.14).translate(0, 0.812, 0)]   // ringed Celtic cross on a stepped die
      : [block(0.56, 0.08, 1), block(0.18, 1, 0.36), block(1, 0.14, 0.36, 0.66), block(0.34, 0.26, 0.44, 0.6)];   // slender cast-iron cross/frame
    const merged = mergeGeometries(low ? parts.slice(0, kind === 5 ? 2 : kind === 6 ? 4 : 3) : parts);
    if (!merged) throw new Error('stone parts must merge');
    return merged;
  }
  if (kind === 7) return block(1, 1, 1);                       // small post
  if (kind === 2) return new THREE.BoxGeometry(0.7, 0.32, 0.42).translate(0, 0.16, 0);
  if (kind === 0 || low) return new THREE.BoxGeometry(0.62, 0.85, 0.18).translate(0, 0.425, 0);
  const shape = new THREE.Shape();
  shape.moveTo(-0.31, 0); shape.lineTo(0.31, 0); shape.lineTo(0.31, 0.62);
  shape.absarc(0, 0.62, 0.31, 0, Math.PI, false); shape.lineTo(-0.31, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.09);
}
interface Fitted {
  mesh: THREE.InstancedMesh; samples: { a: Point; b?: Point; turn?: number; size?: [number, number, number] }[];
  /** The last fitted ground heights at each sample's a and b. NaN means no height (null); fitted is false until the first fit. */
  ya: Float64Array; yb: Float64Array; fitted: boolean;
  /** The coarsest land level that may fit each sample's a and b: the finest level that has its tile, at most 6. -1 means no level has it. */
  capA: Int8Array; capB: Int8Array;
  /** A wall piece's height and thickness (a hedge is lower and thicker than the wall). */
  height?: number; thick?: number;
}
interface Site {
  cemetery: Cemetery; group: THREE.Group; center: Point; radius: number; fitted: Fitted[]; solids: Solid[];
}
/** Shear the unit box: its end faces stay vertical at the baked endpoints on every slope. */
export function wallMatrix(a: Point, b: Point, ya: number, yb: number, origin: Point, target = new THREE.Matrix4(), height = 1, thick = 0.3): THREE.Matrix4 {
  const dx = b[0] - a[0], dz = a[1] - b[1], len = distance(a, b);
  return target.set(dx, 0, -dz / len * thick, (a[0] + b[0]) / 2 - origin[0],
    yb - ya, height, 0, (ya + yb) / 2 + 0.45 * height,
    dz, 0, dx / len * thick, origin[1] - (a[1] + b[1]) / 2,
    0, 0, 0, 1);
}
/** Two heights match when they are equal or both missing (NaN). */
const same = (a: number, b: number): boolean => a === b || (Number.isNaN(a) && Number.isNaN(b));
export class Cemeteries {
  readonly group = new THREE.Group();
  readonly places: Place[];
  private sites: Site[];
  private next = 0;
  private dummy = new THREE.Object3D();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  /** In every picture, with no instance to draw: it keeps the shader built (see the constructor). */
  keeper: THREE.InstancedMesh | null = null;

  static async load(manifest: Manifest, getJson: (path: string) => Promise<unknown>, terrain: Terrain, low: boolean, area: string): Promise<Cemeteries | null> {
    const entry = (manifest as Manifest & { cemeteries?: { file: string; count: number } }).cemeteries;
    if (!entry) return null;
    try {
      const data = await getJson(entry.file) as CemeteryFile;
      if (data.crs !== 'EPSG:2961' || data.area !== area || data.cemeteries.length !== entry.count || data.cemeteries.some(c => !Array.isArray(c.wall) || !Array.isArray(c.stoneArea) || !Array.isArray(c.openings))) throw new Error('Invalid cemetery pack');
      return new Cemeteries(data.cemeteries, manifest.village, terrain, low, area as Place['area']);
    } catch (error) {
      console.warn('cemeteries unavailable', error);
      return null;
    }
  }

  constructor(readonly list: Cemetery[], private origin: Point, private terrain: Terrain, private low: boolean, area: Place['area']) {
    this.group.name = 'cemeteries';
    freezeLocalTransform(this.group);
    const levels = Object.entries(terrain.manifest.levels).map(([level, keys]) => ({ level: Number(level), size: terrain.manifest.size / 2 ** Number(level), have: new Set(keys) })).sort((a, b) => b.level - a.level);
    // The manifest's levels never change, so each sample's cap is worked out once here, not on every tick.
    // Use mid land while fine tiles stream in, then refit. Requiring level 8 would leave gaps
    // in an oblique view where the terrain correctly selects coarser tiles.
    const m = terrain.manifest;
    const cap = (p: Point): number => {
      const finest = levels.find(l => l.have.has(`${Math.floor((p[0] - m.origin[0]) / l.size)}_${Math.floor((m.origin[1] - p[1]) / l.size)}`));
      return finest ? Math.min(finest.level, 6) : -1;
    };
    this.places = cemeteryPlaces(list, area);
    // One geometry per stone kind, shared by every site that shows it. The phone draws kind 1 as kind 0.
    const withWhite = (g: THREE.BufferGeometry) => {
      if (!g.hasAttribute('color')) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
      return g;
    };
    const wall = withWhite(new THREE.BoxGeometry(1, 1, 1)), shapes = new Map<number, THREE.BufferGeometry>();
    const shape = (kind: number) => shapes.get(kind) ?? shapes.set(kind, withWhite(stoneGeometry(kind, low))).get(kind)!;
    this.sites = list.map(c => {
      const group = new THREE.Group(); group.visible = false; freezeLocalTransform(group); this.group.add(group);
      const xs = c.ring.map(p => p[0]), ys = c.ring.map(p => p[1]);
      const center: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const radius = Math.max(...c.ring.map(p => distance(p, center)));
      const fitted: Fitted[] = [], segments = fenceSegments(c, low ? 6 : 3);
      const add = (geometry: THREE.BufferGeometry, samples: Fitted['samples'], color: (i: number) => THREE.Color, height?: number, thick?: number) => {
        if (!samples.length) return;
        const mesh = new THREE.InstancedMesh(geometry, this.material, samples.length);
        // Instance bounds are refreshed after ground fitting, so off-screen sites cost no draw calls.
        samples.forEach((_, i) => { mesh.setMatrixAt(i, this.zero); mesh.setColorAt(i, color(i)); });
        freezeLocalTransform(mesh); group.add(mesh); fitted.push({ mesh, samples, ya: new Float64Array(samples.length), yb: new Float64Array(samples.length), fitted: false,
          capA: Int8Array.from(samples, s => cap(s.a)), capB: Int8Array.from(samples, s => s.b ? cap(s.b) : -1), height, thick });
      };
      // A road-side edge can be open (no wall drawn) or a low clipped hedge (ROAD_EDGES).
      add(wall, segments.filter(([a, b]) => edgeKind(area, a, b) === 'wall').map(([a, b]) => ({ a, b })), () => new THREE.Color(0x73776f));
      add(wall, segments.filter(([a, b]) => edgeKind(area, a, b) === 'hedge').map(([a, b]) => ({ a, b })), i => new THREE.Color(0x3d5a34).multiplyScalar(0.92 + 0.16 * ((i * 7) % 5) / 4), 0.85, HEDGE_THICK);
      const stones = stoneLayout(c, low), drawn = (kind: number) => low && kind === 1 ? 0 : kind;
      for (const kind of [...new Set(stones.map(s => drawn(s.kind)))].sort((a, b) => a - b)) {
        const mine = stones.filter(s => drawn(s.kind) === kind);
        add(shape(kind), mine.map(s => ({ a: s.point, turn: s.turn, size: s.size })), i => {
          const tone = mine[i].tone, shade = mine[i].shade;
          return tone !== undefined ? new THREE.Color().setRGB(...TONES[tone]) : new THREE.Color().setRGB(0.32 + shade * 0.12, 0.33 + shade * 0.12, 0.32 + shade * 0.13);
        });
      }
      return { cemetery: c, group, center, radius, fitted, solids: drawnSolids(c, origin, area, low ? 6 : 3) };
    });
    // The sites start hidden, so three.js would build their shader at first sight, in the middle of a drive.
    // This mesh is in every picture with no instance to draw. three.js prepares the material of each mesh in its
    // draw list before it looks at the instance count, so the shader for the present lights and shadows is built
    // with the scene, and three.js builds it again by its own rules (shadow switch, other lamps, restored context).
    // It makes no draw call. It needs the instance colours: without them three.js builds a different shader.
    if (!list.length) return;
    const keeper = new THREE.InstancedMesh(wall, this.material, 1);
    keeper.setMatrixAt(0, this.zero); keeper.setColorAt(0, new THREE.Color(0xffffff));
    keeper.count = 0; keeper.frustumCulled = false; freezeLocalTransform(keeper);
    this.group.add(keeper); this.keeper = keeper;
  }
  /** Reuse the grass and props boundary hooks; trees do not read this predicate. Map coordinates. */
  /** Within `margin` metres of a burial ground's bounding circle (map coordinates): instant-replay marks there stay quiet. */
  /** Each cemetery as a circle in world x, z round its whole ground, with a margin: where room games score nothing. */
  zones(margin = 10): { x: number; z: number; radius: number }[] {
    return this.sites.map(s => ({ x: s.center[0] - this.origin[0], z: this.origin[1] - s.center[1], radius: s.radius + margin }));
  }
  readonly near = (east: number, north: number, margin: number): boolean => this.sites.some(s => Math.hypot(east - s.center[0], north - s.center[1]) <= s.radius * Math.SQRT2 + margin);
  readonly excludes = (east: number, north: number): boolean => this.sites.some(s => Math.abs(east - s.center[0]) <= s.radius && Math.abs(north - s.center[1]) <= s.radius && inside([east, north], s.cemetery.ring));

  /** The fitted height at p, or null until land at level `cap` or finer is there. A cap of -1 (no level has the tile) is never fitted. */
  private ground(p: Point, cap: number): number | null {
    const x = p[0] - this.origin[0], z = this.origin[1] - p[1], s = this.terrain.surfaceAt(x, z);
    return s && cap >= 0 && s.level >= cap ? (this.terrain.meshHeightAt(x, z, true) ?? s.ground) : null;
  }
  update(camera: { x: number; z: number }, car?: { x: number; z: number }): void {
    const now = performance.now();
    if (now < this.next) return;
    this.next = now + 350;
    for (const site of this.sites) {
      const x = site.center[0] - this.origin[0], z = this.origin[1] - site.center[1];
      const far = Math.min(Math.hypot(camera.x - x, camera.z - z), car ? Math.hypot(car.x - x, car.z - z) : Infinity);
      site.group.visible = far < (this.low ? 600 : 1100) + site.radius;
      if (!site.group.visible) continue;
      for (const f of site.fitted) {
        // Compare the heights in place: a mesh refits only on its first pass or when a height changed.
        let changed = !f.fitted;
        for (let i = 0; i < f.samples.length; i++) {
          const s = f.samples[i], ya = this.ground(s.a, f.capA[i]) ?? NaN, yb = s.b ? this.ground(s.b, f.capB[i]) ?? NaN : NaN;
          if (!same(ya, f.ya[i]) || !same(yb, f.yb[i])) changed = true;
          // Keep the newest value (0 and -0 compare equal), so a refit draws exactly what this pass sampled.
          f.ya[i] = ya; f.yb[i] = yb;
        }
        if (!changed) continue;
        f.fitted = true;
        let shown = false;
        f.samples.forEach((s, i) => {
          const ya = f.ya[i], yb = f.yb[i];
          if (Number.isNaN(ya) || (s.b && Number.isNaN(yb))) { f.mesh.setMatrixAt(i, this.zero); return; }
          shown = true;
          if (s.b) {
            f.mesh.setMatrixAt(i, wallMatrix(s.a, s.b, ya, yb, this.origin, undefined, f.height, f.thick));
            return;
          } else {
            this.dummy.position.set(s.a[0] - this.origin[0], ya - 0.04, this.origin[1] - s.a[1]);
            this.dummy.rotation.set(0, s.turn ?? 0, 0); this.dummy.scale.set(...(s.size ?? [1, 1, 1]));
          }
          this.dummy.updateMatrix(); f.mesh.setMatrixAt(i, this.dummy.matrix);
        });
        f.mesh.instanceMatrix.needsUpdate = true;
        f.mesh.visible = shown;
        if (f.mesh.visible) f.mesh.computeBoundingSphere();
      }
    }
  }
  resolveSolids(car: Pushable): void {
    for (const s of this.sites) {
      const x = s.center[0] - this.origin[0], z = this.origin[1] - s.center[1];
      if (Math.hypot(car.x - x, car.z - z) < s.radius + 12) pushOut(car, s.solids);
    }
  }
}
