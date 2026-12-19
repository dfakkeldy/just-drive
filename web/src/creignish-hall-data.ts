/**
 * Pure site geometry, baked building replacement (387 and lidar box 910), collision solids,
 * drone roof heights, tree-clear boxes and grass exclusion for Creignish Community Centre
 * in the Canso Causeway area. No Three.js or DOM imports so main.ts keeps the 3D builder lazy.
 */
import type { Building } from './buildings';
import type { Solid } from './parked';
import { strips } from './site-solids';

export type HallPt = readonly [number, number];

export interface HallFrame {
  readonly e: number;
  readonly n: number;
  readonly az: number;
}

export const CREIGNISH_HALL = Object.freeze({
  // Local frame: +x along 73 deg (ENE toward Highway 19), +z along 163 deg (SSE toward main entrance)
  frame: Object.freeze({ e: 619764.19, n: 5065514.86, az: 73 }) as HallFrame,
  cullRadius: 380,
  /** Surveyed building centres replaced by the hand-built hall and storage trailer (baked 387 and 910). */
  replaces: Object.freeze([
    Object.freeze([619764.19, 5065514.86] as HallPt),
    Object.freeze([619786.57, 5065545.0] as HallPt),
  ]),
  /** Local building footprints [x0, x1, z0, z1]: main hall, sea-side gabled wing, south entrance porch, west timber ramp. */
  mainRect: Object.freeze([-6.8, 11.4, -10.8, 10.2] as const),
  wingRect: Object.freeze([-12.0, -6.8, -10.4, 1.0] as const),
  porchRect: Object.freeze([1.8, 5.0, 10.2, 12.1] as const),
  rampRect: Object.freeze([-9.6, -6.8, 1.0, 10.8] as const),
  /** Local roof envelopes [x0, x1, z0, z1, topHeightAboveBase] for the camera drone floor. */
  roofs: Object.freeze([
    Object.freeze([-6.8, 11.4, -10.8, 10.2, 5.05] as const),
    Object.freeze([-12.0, -6.8, -10.4, 1.0, 4.55] as const),
    Object.freeze([1.6, 5.2, 10.2, 12.3, 3.65] as const),
  ]),
  playground: Object.freeze({ e: 619724.0, n: 5065563.0, az: 10, halfLen: 11.0, halfWid: 6.8 }),
  trailer: Object.freeze({ e: 619781.0, n: 5065544.0, az: 160, len: 10.4, wid: 3.2, h: 2.85 }),
  smallShed: Object.freeze({ e: 619771.5, n: 5065553.5, az: 160, len: 2.6, wid: 2.4, h: 2.5 }),
  whiteBin: Object.freeze({ e: 619756.5, n: 5065554.5, az: 160, len: 2.2, wid: 1.4, h: 1.45 }),
  greenContainer: Object.freeze({ e: 619787.0, n: 5065558.0, az: 160, len: 6.0, wid: 2.4, h: 2.5 }),
  redShed: Object.freeze({ e: 619772.0, n: 5065584.5, az: 75, len: 4.8, wid: 3.2, eave: 2.3, rise: 0.9 }),
  hwySign: Object.freeze({ e: 619802.0, n: 5065571.5, az: 165 }),
  tallPoleW: Object.freeze([619718.0, 5065536.0] as HallPt),
  yardPoleSW: Object.freeze([619727.0, 5065502.0] as HallPt),
  propaneTanks: Object.freeze({ e: 619789.0, n: 5065498.0, az: 73 }),
  signHeader: 'CREIGNISH',
});

const AZ_RAD = (CREIGNISH_HALL.frame.az * Math.PI) / 180;
const SIN_AZ = Math.sin(AZ_RAD);
const COS_AZ = Math.cos(AZ_RAD);

export function hallToMap(x: number, z: number): [number, number] {
  return [
    CREIGNISH_HALL.frame.e + x * SIN_AZ + z * COS_AZ,
    CREIGNISH_HALL.frame.n + x * COS_AZ - z * SIN_AZ,
  ];
}

export function hallToLocal(e: number, n: number): [number, number] {
  const de = e - CREIGNISH_HALL.frame.e, dn = n - CREIGNISH_HALL.frame.n;
  return [de * SIN_AZ + dn * COS_AZ, de * COS_AZ - dn * SIN_AZ];
}

/** Match surveyed buildings 387 and 910 by position (resilient to renumbering). */
export function creignishHallReplacedIds(buildings: readonly Building[]): Set<number> {
  const groups = new Set<number>();
  for (const b of buildings) {
    const p = b.site ?? b;
    if (CREIGNISH_HALL.replaces.some(([re, rn]) => Math.hypot(p.x - re, p.y - rn) <= 6)) {
      groups.add(b.buildingId ?? b.id);
    }
  }
  const ids = new Set<number>();
  for (const b of buildings) {
    if (groups.has(b.buildingId ?? b.id)) ids.add(b.id);
  }
  return ids;
}

export function creignishHallReplaceBuildings(buildings: readonly Building[]): Building[] {
  const gone = creignishHallReplacedIds(buildings);
  return gone.size ? buildings.filter(b => !gone.has(b.id)) : [...buildings];
}

function solidAt(
  village: readonly [number, number],
  e: number,
  n: number,
  half: number,
  halfWidth: number,
  azDeg: number,
): Solid[] {
  return strips({
    x: e - village[0],
    z: village[1] - n,
    half,
    halfWidth,
    heading: (azDeg * Math.PI) / 180,
  });
}

function localSolid(
  village: readonly [number, number],
  rect: readonly [number, number, number, number],
): Solid[] {
  const cx = (rect[0] + rect[1]) / 2, cz = (rect[2] + rect[3]) / 2;
  const [e, n] = hallToMap(cx, cz);
  const hx = (rect[1] - rect[0]) / 2, hz = (rect[3] - rect[2]) / 2;
  // In local frame, +x is along az (73 deg) and +z is along az + 90 (163 deg).
  return solidAt(village, e, n, hx, hz, CREIGNISH_HALL.frame.az);
}

/** Pure collision solids for the Creignish hall, wing, porch, ramp, playground, sheds, containers and sign. */
export function creignishHallSolids(village: readonly [number, number]): Solid[] {
  const pg = CREIGNISH_HALL.playground;
  const tr = CREIGNISH_HALL.trailer;
  const sh = CREIGNISH_HALL.smallShed;
  const wb = CREIGNISH_HALL.whiteBin;
  const gc = CREIGNISH_HALL.greenContainer;
  const rs = CREIGNISH_HALL.redShed;
  const sg = CREIGNISH_HALL.hwySign;
  const pt = CREIGNISH_HALL.propaneTanks;
  return [
    ...localSolid(village, CREIGNISH_HALL.mainRect),
    ...localSolid(village, CREIGNISH_HALL.wingRect),
    ...localSolid(village, CREIGNISH_HALL.porchRect),
    ...localSolid(village, CREIGNISH_HALL.rampRect),
    ...solidAt(village, pg.e, pg.n, pg.halfLen, pg.halfWid, pg.az),
    ...solidAt(village, tr.e, tr.n, tr.len / 2, tr.wid / 2, tr.az),
    ...solidAt(village, sh.e, sh.n, sh.len / 2, sh.wid / 2, sh.az),
    ...solidAt(village, wb.e, wb.n, wb.len / 2, wb.wid / 2, wb.az),
    ...solidAt(village, gc.e, gc.n, gc.len / 2, gc.wid / 2, gc.az),
    ...solidAt(village, rs.e, rs.n, rs.len / 2, rs.wid / 2, rs.az),
    ...solidAt(village, sg.e, sg.n, 1.45, 0.28, sg.az),
    ...solidAt(village, pt.e, pt.n, 2.2, 1.2, pt.az),
  ];
}

/** World roof height for the camera drone floor (1 m margin, matching roofHeights). */
export function creignishHallRoofAt(
  x: number,
  z: number,
  village: readonly [number, number],
  baseY: number,
): number {
  const cx = CREIGNISH_HALL.frame.e - village[0], cz = village[1] - CREIGNISH_HALL.frame.n;
  const de = x - cx, dn = cz - z;
  if (de * de + dn * dn > 1600) return -Infinity;
  const lx = de * SIN_AZ + dn * COS_AZ;
  const lz = de * COS_AZ - dn * SIN_AZ;
  let top = -Infinity;
  for (const r of CREIGNISH_HALL.roofs) {
    const h = baseY + r[4];
    if (h <= top) continue;
    if (lx > r[0] - 1 && lx < r[1] + 1 && lz > r[2] - 1 && lz < r[3] + 1) top = h;
  }
  return top;
}

/** World-space [x0, z0, x1, z1] clear boxes to keep baked trees off the hall, gravel yard, playground and red shed. */
export function creignishHallClear(village: readonly [number, number]): [number, number, number, number][] {
  const box = (e0: number, e1: number, n0: number, n1: number): [number, number, number, number] => [
    e0 - village[0],
    village[1] - n1,
    e1 - village[0],
    village[1] - n0,
  ];
  return [
    // Main hall, gravel yard, storage containers and playground
    box(619712, 619794, 5065484, 5065576),
    // Small red shed north of entrance lane
    box(619764, 619780, 5065578, 5065592),
    // Highway entrance sign corner
    box(619798, 619806, 5065568, 5065575),
  ];
}

/** Exclude procedural grass blades from the Creignish gravel yard, hall footprint and playground pad. */
export function creignishHallExcludesGrass(east: number, north: number): boolean {
  if (east < 619712 || east > 619796 || north < 5065484 || north > 5065578) return false;
  // Wide gravel yard surrounding the hall (south, east, north and west drives)
  if (east >= 619736 && east <= 619792 && north >= 5065485 && north <= 5065558) return true;
  // West yard apron extending toward the playground and sea edge
  if (east >= 619718 && east <= 619742 && north >= 5065496 && north <= 5065574) return true;
  // Fenced playground area
  if (east >= 619713 && east <= 619736 && north >= 5065551 && north <= 5065575) return true;
  return false;
}
