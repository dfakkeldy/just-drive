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
  rampRect: Object.freeze([-9.6, -6.8, 1.0, 11.4] as const),
  /** Local roof envelopes [x0, x1, z0, z1, topHeightAboveBase] for the camera drone floor. */
  roofs: Object.freeze([
    Object.freeze([-6.8, 11.4, -10.8, 10.2, 5.05] as const),
    Object.freeze([-12.0, -6.8, -10.4, 1.0, 4.55] as const),
    Object.freeze([1.6, 5.2, 10.2, 12.3, 3.45] as const),
  ]),
  /** Surveyed gravel yard boundary (UTM east, north) traced from the orthophoto around the hall. */
  yardPoly: Object.freeze([
    Object.freeze([619736, 5065486] as HallPt),
    Object.freeze([619754, 5065489] as HallPt),
    Object.freeze([619772, 5065491] as HallPt),
    Object.freeze([619788, 5065494] as HallPt),
    Object.freeze([619791, 5065502] as HallPt),
    Object.freeze([619788, 5065518] as HallPt),
    Object.freeze([619784, 5065534] as HallPt),
    Object.freeze([619781, 5065549] as HallPt),
    Object.freeze([619773, 5065553] as HallPt),
    Object.freeze([619758, 5065553] as HallPt),
    Object.freeze([619746, 5065554] as HallPt),
    Object.freeze([619736, 5065551] as HallPt),
    Object.freeze([619731, 5065539] as HallPt),
    Object.freeze([619724, 5065529] as HallPt),
    Object.freeze([619721, 5065516] as HallPt),
    Object.freeze([619728, 5065504] as HallPt),
    Object.freeze([619734, 5065494] as HallPt),
  ]),
  /** Curved gravel entrance lane from Highway 19 into the yard and north beside the playground. */
  yardLane: Object.freeze([
    Object.freeze([619802, 5065579] as HallPt),
    Object.freeze([619786, 5065576] as HallPt),
    Object.freeze([619766, 5065571] as HallPt),
    Object.freeze([619751, 5065564] as HallPt),
    Object.freeze([619743, 5065555] as HallPt),
    Object.freeze([619740, 5065544] as HallPt),
  ]),
  /** Narrow gravel spur running north along the east edge of the playground. */
  yardSpur: Object.freeze([
    Object.freeze([619743, 5065555] as HallPt),
    Object.freeze([619739, 5065566] as HallPt),
    Object.freeze([619735, 5065576] as HallPt),
  ]),
  yardBounds: Object.freeze({ e0: 619716, e1: 619806, n0: 5065482, n1: 5065585 }),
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
export function creignishHallSolids(village: readonly [number, number], bind?: (key:object,solids:Solid[])=>void): Solid[] {
  const pg = CREIGNISH_HALL.playground;
  const tr = CREIGNISH_HALL.trailer;
  const sh = CREIGNISH_HALL.smallShed;
  const wb = CREIGNISH_HALL.whiteBin;
  const gc = CREIGNISH_HALL.greenContainer;
  const rs = CREIGNISH_HALL.redShed;
  const sg = CREIGNISH_HALL.hwySign;
  const pt = CREIGNISH_HALL.propaneTanks;
  const [pwE, pwN] = CREIGNISH_HALL.tallPoleW;
  const [psE, psN] = CREIGNISH_HALL.yardPoleSW;
  const building = [
    ...localSolid(village, CREIGNISH_HALL.mainRect),
    ...localSolid(village, CREIGNISH_HALL.wingRect),
    ...localSolid(village, CREIGNISH_HALL.porchRect),
    ...localSolid(village, CREIGNISH_HALL.rampRect),
  ];
  bind?.(CREIGNISH_HALL,building);
  function part(key: object, ...args: Parameters<typeof solidAt>) {
    const contacts=solidAt(...args);
    bind?.(key,contacts);
    return contacts;
  }
  return [
    ...building,
    ...part(pg,village, pg.e, pg.n, pg.halfLen, pg.halfWid, pg.az),
    ...part(tr,village, tr.e, tr.n, tr.len / 2, tr.wid / 2, tr.az),
    ...part(sh,village, sh.e, sh.n, sh.len / 2, sh.wid / 2, sh.az),
    ...part(wb,village, wb.e, wb.n, wb.len / 2, wb.wid / 2, wb.az),
    ...part(gc,village, gc.e, gc.n, gc.len / 2, gc.wid / 2, gc.az),
    ...part(rs,village, rs.e, rs.n, rs.len / 2, rs.wid / 2, rs.az),
    ...part(sg,village, sg.e, sg.n, 1.45, 0.28, sg.az),
    ...part(pt,village, pt.e, pt.n, 2.2, 1.2, pt.az),
    ...part(CREIGNISH_HALL.tallPoleW,village, pwE, pwN, 0.22, 0.22, 0),
    ...part(CREIGNISH_HALL.yardPoleSW,village, psE, psN, 0.22, 0.22, 0),
  ];
}

function rotatedBoxHit(
  e: number,
  n: number,
  ce: number,
  cn: number,
  halfLen: number,
  halfWid: number,
  azDeg: number,
): boolean {
  const rad = (azDeg * Math.PI) / 180, s = Math.sin(rad), c = Math.cos(rad);
  const de = e - ce, dn = n - cn;
  const lx = de * s + dn * c;
  const lz = de * c - dn * s;
  return Math.abs(lx) < halfLen + 1 && Math.abs(lz) < halfWid + 1;
}

/** World roof height for the camera drone floor (1 m margin, matching roofHeights). */
export function creignishHallRoofAt(
  x: number,
  z: number,
  village: readonly [number, number],
  baseY: number,
  groundAt?: (wx: number, wz: number) => number | null,
): number {
  const cx = CREIGNISH_HALL.frame.e - village[0], cz = village[1] - CREIGNISH_HALL.frame.n;
  const de = x - cx, dn = cz - z;
  if (de * de + dn * dn > 10000) return -Infinity;
  const lx = de * SIN_AZ + dn * COS_AZ;
  const lz = de * COS_AZ - dn * SIN_AZ;
  let top = -Infinity;
  for (const r of CREIGNISH_HALL.roofs) {
    const h = baseY + r[4];
    if (h <= top) continue;
    if (lx > r[0] - 1 && lx < r[1] + 1 && lz > r[2] - 1 && lz < r[3] + 1) top = h;
  }
  const e = x + village[0], n = village[1] - z;
  const outbuildings: readonly { e: number; n: number; az: number; len: number; wid: number; roofH: number }[] = [
    { ...CREIGNISH_HALL.trailer, roofH: 0.34 + CREIGNISH_HALL.trailer.h },
    { ...CREIGNISH_HALL.smallShed, roofH: CREIGNISH_HALL.smallShed.h + 0.1 },
    { ...CREIGNISH_HALL.greenContainer, roofH: CREIGNISH_HALL.greenContainer.h },
    { ...CREIGNISH_HALL.redShed, roofH: CREIGNISH_HALL.redShed.eave + CREIGNISH_HALL.redShed.rise },
  ];
  for (const ob of outbuildings) {
    if (!rotatedBoxHit(e, n, ob.e, ob.n, ob.len / 2, ob.wid / 2, ob.az)) continue;
    const obBase = groundAt ? (groundAt(ob.e - village[0], village[1] - ob.n) ?? baseY) : baseY;
    const h = obBase + ob.roofH;
    if (h > top) top = h;
  }
  return top;
}

/** World-space [x0, z0, x1, z1] clear boxes to keep baked trees off the hall, gravel yard, lane, playground and red shed. */
export function creignishHallClear(village: readonly [number, number]): [number, number, number, number][] {
  const box = (e0: number, e1: number, n0: number, n1: number): [number, number, number, number] => [
    e0 - village[0],
    village[1] - n1,
    e1 - village[0],
    village[1] - n0,
  ];
  return [
    // Main hall, gravel yard and storage containers
    box(619712, 619794, 5065484, 5065562),
    // Playground and west yard apron
    box(619712, 619752, 5065552, 5065578),
    // Entrance lane and front of the red shed (clears any bush/tree standing in front of the red shed)
    box(619746, 619808, 5065572, 5065592),
    // Highway entrance sign corner
    box(619792, 619807, 5065566, 5065576),
  ];
}

function pointInPoly(e: number, n: number, poly: readonly HallPt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ei, ni] = poly[i], [ej, nj] = poly[j];
    if ((ni > n) !== (nj > n) && e < ((ej - ei) * (n - ni)) / (nj - ni) + ei) {
      inside = !inside;
    }
  }
  return inside;
}

function distToPolyline(e: number, n: number, pts: readonly HallPt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [a0, a1] = pts[i - 1], [b0, b1] = pts[i];
    const de = b0 - a0, dn = b1 - a1, l2 = de * de + dn * dn;
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((e - a0) * de + (n - a1) * dn) / l2)) : 0;
    const d = Math.hypot(e - (a0 + de * t), n - (a1 + dn * t));
    if (d < best) best = d;
  }
  return best;
}

/** Exclude procedural grass blades from the Creignish gravel yard, hall footprint and entrance lane. */
export function creignishHallExcludesGrass(east: number, north: number): boolean {
  const b = CREIGNISH_HALL.yardBounds;
  if (east < b.e0 || east > b.e1 || north < b.n0 || north > b.n1) return false;
  if (pointInPoly(east, north, CREIGNISH_HALL.yardPoly)) return true;
  if (distToPolyline(east, north, CREIGNISH_HALL.yardLane) <= 3.1) return true;
  if (distToPolyline(east, north, CREIGNISH_HALL.yardSpur) <= 2.4) return true;
  return false;
}
