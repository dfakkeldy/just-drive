import { pushOut, type Pushable, type Solid } from './parked';
import { CAR_SPEC, type VehicleSpec } from './vehicle-spec';
import type { Building } from './buildings';
import type { Road } from './roads';

export type BuildingSolidInput = Pick<Building, 'x' | 'y' | 'axisDeg' | 'length' | 'width' | 'shape'>;

const DEG_TO_RAD = Math.PI / 180;
const SOLID_CELL = 32;
const MIN_TRIMMED_HALF = 0.5;
const DEFAULT_HALF_WIDTH = [0, 3.6, 3.0, 2.6];
const cellKey = (i: number, j: number): number => (i + 0x8000) * 0x10000 + (j + 0x8000);

const envelopeReach = new WeakMap<VehicleSpec['envelope'], number>();
function bodyReach(spec?: VehicleSpec): number {
  const env = (spec ?? CAR_SPEC).envelope;
  let reach = envelopeReach.get(env);
  if (reach === undefined) {
    let far = 0;
    for (let i = 0; i < env.circles.length; i++) {
      const d = Math.hypot(env.circles[i], env.circleSides?.[i] ?? 0);
      if (d > far) far = d;
    }
    reach = Math.max(env.reach, far + env.radius);
    envelopeReach.set(env, reach);
  }
  return reach;
}

/** Convert one drawn building record into its ground-plane solid rectangle, matching Buildings' drawn walls. */
export function buildingSolid(b: BuildingSolidInput, village: readonly [number, number]): Solid | null {
  const x = b.x - village[0], z = village[1] - b.y;
  if (b.shape === 'tank') {
    const radius = b.length / 2;
    if (!(radius > 0)) return null;
    return { x, z, half: radius, halfWidth: radius, heading: 0 };
  }
  const half = b.length / 2, halfWidth = b.width / 2;
  if (!(half > 0 && halfWidth > 0)) return null;
  return { x, z, half, halfWidth, heading: b.axisDeg * DEG_TO_RAD };
}

/**
 * Trim only the wall face of any surveyed building that overlaps a public road surface (kinds 1..3),
 * returning adjusted Building records shared by both Buildings rendering and BuildingSolids contacts
 * so drawn walls and solid walls match identically.
 */
export function clearBuildingsForRoads<T extends BuildingSolidInput>(
  list: readonly T[],
  village: readonly [number, number],
  roads: readonly (Pick<Road, 'kind' | 'pts'> & { halfWidth?: number })[],
): T[] {
  const [vx0, vy0] = village;
  const pub: { clearR: number; pts: [number, number][]; x0: number; z0: number; x1: number; z1: number }[] = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.kind < 1 || r.kind > 3 || r.pts.length < 2) continue;
    const clearR = r.halfWidth || (DEFAULT_HALF_WIDTH[r.kind] ?? 2.6);
    const pts: [number, number][] = new Array(r.pts.length);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let j = 0; j < r.pts.length; j++) {
      const px = r.pts[j][0] - vx0, pz = vy0 - r.pts[j][1];
      pts[j] = [px, pz];
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (pz < z0) z0 = pz;
      if (pz > z1) z1 = pz;
    }
    pub.push({ clearR, pts, x0, z0, x1, z1 });
  }
  if (!pub.length) return list as T[];

  const out: T[] = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.shape === 'tank') { out[i] = b; continue; }
    const s = buildingSolid(b, village);
    if (!s) { out[i] = b; continue; }
    const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
    const ax = sin, az = -cos;
    const vx = cos, vz = sin;
    const ex = Math.abs(sin) * s.half + Math.abs(cos) * s.halfWidth;
    const ez = Math.abs(cos) * s.half + Math.abs(sin) * s.halfWidth;
    let uMin = -s.half, uMax = s.half;
    let vMin = -s.halfWidth, vMax = s.halfWidth;
    let trimmed = false;

    for (let ri = 0; ri < pub.length; ri++) {
      const r = pub[ri], clearR = r.clearR;
      if (s.x + ex < r.x0 - clearR || s.x - ex > r.x1 + clearR || s.z + ez < r.z0 - clearR || s.z - ez > r.z1 + clearR) continue;
      for (let seg = 0; seg + 1 < r.pts.length; seg++) {
        const p0 = r.pts[seg], p1 = r.pts[seg + 1];
        if (s.x + ex < Math.min(p0[0], p1[0]) - clearR || s.x - ex > Math.max(p0[0], p1[0]) + clearR
          || s.z + ez < Math.min(p0[1], p1[1]) - clearR || s.z - ez > Math.max(p0[1], p1[1]) + clearR) continue;
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const steps = Math.max(1, Math.ceil(len));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const px = p0[0] + (p1[0] - p0[0]) * t - s.x;
          const pz = p0[1] + (p1[1] - p0[1]) * t - s.z;
          const a = px * ax + pz * az;
          const c = px * vx + pz * vz;
          const qa = Math.max(uMin, Math.min(uMax, a));
          const qc = Math.max(vMin, Math.min(vMax, c));
          const da = a - qa, dc = c - qc;
          const d = Math.hypot(da, dc);
          if (d >= clearR) continue;
          if (d === 0) {
            const duPos = uMax - a, duNeg = a - uMin, dvPos = vMax - c, dvNeg = c - vMin;
            const minEdge = Math.min(duPos, duNeg, dvPos, dvNeg);
            if (minEdge === duPos) uMax = Math.min(uMax, a - clearR);
            else if (minEdge === duNeg) uMin = Math.max(uMin, a + clearR);
            else if (minEdge === dvPos) vMax = Math.min(vMax, c - clearR);
            else vMin = Math.max(vMin, c + clearR);
          } else if (Math.abs(da) >= Math.abs(dc)) {
            const need = Math.sqrt(Math.max(0, clearR * clearR - dc * dc));
            if (da > 0) uMax = Math.min(uMax, a - need);
            else uMin = Math.max(uMin, a + need);
          } else {
            const need = Math.sqrt(Math.max(0, clearR * clearR - da * da));
            if (dc > 0) vMax = Math.min(vMax, c - need);
            else vMin = Math.max(vMin, c + need);
          }
          trimmed = true;
        }
      }
    }

    if (!trimmed) { out[i] = b; continue; }
    const half = (uMax - uMin) / 2, halfWidth = (vMax - vMin) / 2;
    if (!(half >= MIN_TRIMMED_HALF && halfWidth >= MIN_TRIMMED_HALF)) { out[i] = b; continue; }
    const du = (uMin + uMax) / 2, dv = (vMin + vMax) / 2;
    const dx = ax * du + vx * dv, dz = az * du + vz * dv;
    out[i] = { ...b, x: b.x + dx, y: b.y - dz, length: half * 2, width: halfWidth * 2 };
  }
  return out;
}

interface CellBucket {
  solids: Solid[];
  ids: number[];
}

/**
 * Spatial-grid solid resolver for drawn ordinary buildings.
 * Feeds the existing pushOut contact path through AreaContacts with zero per-step allocations.
 */
export class BuildingSolids {
  readonly solids: readonly Solid[];
  private readonly cells = new Map<number, CellBucket>();
  private readonly seen: Uint32Array;
  private readonly work: Solid[] = [];
  private stamp = 0;

  constructor(list: readonly BuildingSolidInput[], village: readonly [number, number]) {
    const solids: Solid[] = [];
    for (let i = 0; i < list.length; i++) {
      const solid = buildingSolid(list[i], village);
      if (!solid) continue;
      const id = solids.length;
      solids.push(solid);
      const sin = Math.abs(Math.sin(solid.heading)), cos = Math.abs(Math.cos(solid.heading));
      const ex = sin * solid.half + cos * solid.halfWidth;
      const ez = cos * solid.half + sin * solid.halfWidth;
      const x0 = Math.floor((solid.x - ex) / SOLID_CELL);
      const x1 = Math.floor((solid.x + ex) / SOLID_CELL);
      const z0 = Math.floor((solid.z - ez) / SOLID_CELL);
      const z1 = Math.floor((solid.z + ez) / SOLID_CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = cellKey(cx, cz);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = { solids: [], ids: [] };
            this.cells.set(key, bucket);
          }
          bucket.solids.push(solid);
          bucket.ids.push(id);
        }
      }
    }
    this.solids = solids;
    this.seen = new Uint32Array(solids.length);
  }

  /** In a destructive drive only, the live car can break an individual wall.
   * Placement probes always query the intact footprint. */
  contact?: (body: Pushable, solids: readonly Solid[]) => void;
  private resolve(body: Pushable, solids: readonly Solid[]) {
    if (this.contact) this.contact(body, solids);
    else pushOut(body, solids, true);
  }

  resolveSolids(body: Pushable): void {
    const reach = bodyReach(body.spec);
    const x0 = Math.floor((body.x - reach) / SOLID_CELL);
    const x1 = Math.floor((body.x + reach) / SOLID_CELL);
    const z0 = Math.floor((body.z - reach) / SOLID_CELL);
    const z1 = Math.floor((body.z + reach) / SOLID_CELL);
    if (x0 === x1 && z0 === z1) {
      const bucket = this.cells.get(cellKey(x0, z0));
      if (bucket) this.resolve(body, bucket.solids);
      return;
    }
    let first: CellBucket | null = null;
    let multi = false;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this.cells.get(cellKey(cx, cz));
        if (!bucket) continue;
        if (!first) { first = bucket; continue; }
        if (!multi) {
          multi = true;
          let stamp = ++this.stamp;
          if (stamp === 0xffffffff) { this.seen.fill(0); stamp = this.stamp = 1; }
          this.work.length = 0;
          for (let i = 0; i < first.solids.length; i++) {
            const id = first.ids[i];
            this.seen[id] = stamp;
            this.work.push(first.solids[i]);
          }
        }
        const stamp = this.stamp;
        for (let i = 0; i < bucket.solids.length; i++) {
          const id = bucket.ids[i];
          if (this.seen[id] !== stamp) {
            this.seen[id] = stamp;
            this.work.push(bucket.solids[i]);
          }
        }
      }
    }
    if (multi) this.resolve(body, this.work);
    else if (first) this.resolve(body, first.solids);
  }
}
