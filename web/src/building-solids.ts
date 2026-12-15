import { pushOut, type Pushable, type Solid } from './parked';
import { CAR_SPEC, type VehicleSpec } from './vehicle-spec';
import type { Building } from './buildings';
import type { Road } from './roads';

export type BuildingSolidInput = Pick<Building, 'x' | 'y' | 'axisDeg' | 'length' | 'width' | 'shape'>;
export interface RoadSegmentIndex {
  forEachNearbySegment(x: number, z: number, reach: number, visit: (road: Road, segment: number) => void): void;
}

const DEG_TO_RAD = Math.PI / 180;
const SOLID_CELL = 32;
const MIN_TRIMMED_HALF = 0.5;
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
 * Trim only the face of a building solid that encroaches into a public road's travel lane
 * (lane offset + car radius + 5 cm margin), leaving non-encroaching walls and buildings exact.
 */
function clearPublicRoadLanes(solid: Solid, roads: RoadSegmentIndex): Solid | null {
  const sin = Math.sin(solid.heading), cos = Math.cos(solid.heading);
  const ax = sin, az = -cos;
  const vx = cos, vz = sin;
  const ex = Math.abs(sin) * solid.half + Math.abs(cos) * solid.halfWidth;
  const ez = Math.abs(cos) * solid.half + Math.abs(sin) * solid.halfWidth;
  const reach = Math.hypot(solid.half, solid.halfWidth) + 3.0;
  let uMin = -solid.half, uMax = solid.half;
  let vMin = -solid.halfWidth, vMax = solid.halfWidth;
  let trimmed = false;

  roads.forEachNearbySegment(solid.x, solid.z, reach, (road, seg) => {
    if (road.kind < 1 || road.kind > 3) return;
    const clearR = road.halfWidth;
    const p0 = road.pts[seg], p1 = road.pts[seg + 1];
    if (!p0 || !p1) return;
    if (solid.x + ex < Math.min(p0[0], p1[0]) - clearR || solid.x - ex > Math.max(p0[0], p1[0]) + clearR
      || solid.z + ez < Math.min(p0[1], p1[1]) - clearR || solid.z - ez > Math.max(p0[1], p1[1]) + clearR) return;
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const steps = Math.max(1, Math.ceil(len));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const px = p0[0] + (p1[0] - p0[0]) * t - solid.x;
      const pz = p0[1] + (p1[1] - p0[1]) * t - solid.z;
      const a = px * ax + pz * az;
      const b = px * vx + pz * vz;
      const qa = Math.max(uMin, Math.min(uMax, a));
      const qb = Math.max(vMin, Math.min(vMax, b));
      const da = a - qa, db = b - qb;
      const d = Math.hypot(da, db);
      if (d >= clearR) continue;
      if (d === 0) {
        const duPos = uMax - a, duNeg = a - uMin, dvPos = vMax - b, dvNeg = b - vMin;
        const minEdge = Math.min(duPos, duNeg, dvPos, dvNeg);
        if (minEdge === duPos) uMax = Math.min(uMax, a - clearR);
        else if (minEdge === duNeg) uMin = Math.max(uMin, a + clearR);
        else if (minEdge === dvPos) vMax = Math.min(vMax, b - clearR);
        else vMin = Math.max(vMin, b + clearR);
      } else if (Math.abs(da) >= Math.abs(db)) {
        const need = Math.sqrt(Math.max(0, clearR * clearR - db * db));
        if (da > 0) uMax = Math.min(uMax, a - need);
        else uMin = Math.max(uMin, a + need);
      } else {
        const need = Math.sqrt(Math.max(0, clearR * clearR - da * da));
        if (db > 0) vMax = Math.min(vMax, b - need);
        else vMin = Math.max(vMin, b + need);
      }
      trimmed = true;
    }
  });

  if (!trimmed) return solid;
  const half = (uMax - uMin) / 2, halfWidth = (vMax - vMin) / 2;
  if (!(half >= MIN_TRIMMED_HALF && halfWidth >= MIN_TRIMMED_HALF)) return null;
  const du = (uMin + uMax) / 2, dv = (vMin + vMax) / 2;
  return {
    x: solid.x + ax * du + vx * dv,
    z: solid.z + az * du + vz * dv,
    half,
    halfWidth,
    heading: solid.heading,
  };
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

  constructor(list: readonly BuildingSolidInput[], village: readonly [number, number], roads?: RoadSegmentIndex | null) {
    const solids: Solid[] = [];
    for (let i = 0; i < list.length; i++) {
      const raw = buildingSolid(list[i], village);
      if (!raw) continue;
      const solid = roads ? clearPublicRoadLanes(raw, roads) : raw;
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

  resolveSolids(body: Pushable): void {
    const reach = bodyReach(body.spec);
    const x0 = Math.floor((body.x - reach) / SOLID_CELL);
    const x1 = Math.floor((body.x + reach) / SOLID_CELL);
    const z0 = Math.floor((body.z - reach) / SOLID_CELL);
    const z1 = Math.floor((body.z + reach) / SOLID_CELL);
    if (x0 === x1 && z0 === z1) {
      const bucket = this.cells.get(cellKey(x0, z0));
      if (bucket) pushOut(body, bucket.solids, true);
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
    if (multi) pushOut(body, this.work, true);
    else if (first) pushOut(body, first.solids, true);
  }
}
