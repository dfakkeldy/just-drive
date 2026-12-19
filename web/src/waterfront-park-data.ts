/**
 * Pure placement data, collision solids, tree-clearing boxes and grass-exclusion predicate
 * for the Port Hawkesbury waterfront park (Granville Street & Prince Street).
 * Kept separate from Three.js geometry so main.ts keeps waterfront-park.ts lazily loaded.
 */
import type { Solid } from './parked';
import { strips } from './site-solids';

export type ParkPt = readonly [number, number];

export const WATERFRONT_PARK = Object.freeze({
  anchor: { e: 627216, n: 5053218 },
  cullRadius: 280,
  sculpture: { e: 627220.5, n: 5053222.5, az: 64 },
  benchOffset: { x: 2.25, z: 0.42 },
  gazebo: { e: 627213.5, n: 5053169.5, az: 90, half: 1.85 },
  planter: { e: 627223.8, n: 5053171.6, az: 100 },
  southFence: [[627210.2, 5053176.2], [627223.2, 5053173.4]] as readonly [ParkPt, ParkPt],
  northFenceA: [[627209.6, 5053205.5], [627217.8, 5053210.0]] as readonly [ParkPt, ParkPt],
  northFenceB: [[627217.8, 5053210.0], [627226.4, 5053211.8]] as readonly [ParkPt, ParkPt],
  accessiblePad: { e0: 627209.8, e1: 627215.8, n0: 5053178.4, n1: 5053185.8 },
  wheelStops: [5053187.4, 5053190.0, 5053192.6, 5053195.2, 5053197.8, 5053200.4, 5053203.0] as readonly number[],
  wheelStopE: 627210.2,
  shorePost: { e: 627206.4, n: 5053190.5, az: 90 },
  path: [
    [627208.2, 5053164.0],
    [627208.2, 5053176.0],
    [627208.2, 5053190.0],
    [627208.2, 5053205.0],
    [627208.2, 5053215.5],
    [627209.8, 5053220.5],
    [627213.4, 5053225.2],
    [627218.2, 5053228.8],
  ] as readonly ParkPt[],
  chairPad: { e: 627205.2, n: 5053213.2, az: 290 },
  blueChairs: [
    { e: 627205.2, n: 5053211.9, az: 286, color: 0x82b4d8 },
    { e: 627205.1, n: 5053213.2, az: 290, color: 0x243448 },
    { e: 627205.2, n: 5053214.5, az: 295, color: 0x2179c9 },
  ] as readonly { e: number; n: number; az: number; color: number }[],
  brightChairs: [
    { e: 627206.2, n: 5053218.2, az: 292, color: 0xebd048 },
    { e: 627207.2, n: 5053220.3, az: 298, color: 0x38b6b0 },
  ] as readonly { e: number; n: number; az: number; color: number }[],
  northChairs: [
    { e: 627222.2, n: 5053235.5, az: 344, color: 0xa8cce0 },
    { e: 627224.0, n: 5053236.0, az: 348, color: 0x2c343d },
    { e: 627225.8, n: 5053236.3, az: 352, color: 0x249cc8 },
  ] as readonly { e: number; n: number; az: number; color: number }[],
});

function toMap(f: { e: number; n: number; az: number }, x: number, z: number): [number, number] {
  const a = (f.az * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  return [f.e + x * s + z * c, f.n + x * c - z * s];
}

function solidRect(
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

function solidSegment(village: readonly [number, number], a: ParkPt, b: ParkPt, halfWidth = 0.22): Solid[] {
  const de = b[0] - a[0], dn = b[1] - a[1];
  const len = Math.hypot(de, dn);
  const az = (Math.atan2(de, dn) * 180) / Math.PI;
  return solidRect(village, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, len / 2 + 0.12, halfWidth, az);
}

/** Pure collision solids for the park (sculpture, bench, gazebo, planter and both fence runs). */
export function waterfrontParkSolids(village: readonly [number, number]): Solid[] {
  const s = WATERFRONT_PARK.sculpture;
  const [be, bn] = toMap(s, WATERFRONT_PARK.benchOffset.x, WATERFRONT_PARK.benchOffset.z);
  const g = WATERFRONT_PARK.gazebo;
  const p = WATERFRONT_PARK.planter;
  return [
    ...solidRect(village, s.e, s.n, 1.15, 0.82, s.az),
    ...solidRect(village, be, bn, 0.92, 0.38, s.az),
    ...solidRect(village, g.e, g.n, g.half, g.half, g.az),
    ...solidRect(village, p.e, p.n, 0.96, 0.44, p.az),
    ...solidSegment(village, WATERFRONT_PARK.southFence[0], WATERFRONT_PARK.southFence[1]),
    ...solidSegment(village, WATERFRONT_PARK.northFenceA[0], WATERFRONT_PARK.northFenceA[1]),
    ...solidSegment(village, WATERFRONT_PARK.northFenceB[0], WATERFRONT_PARK.northFenceB[1]),
  ];
}

/** World-space [x0, z0, x1, z1] clear boxes to keep baked trees off the park lawn, lot and gazebo. */
export function waterfrontParkClear(village: readonly [number, number]): [number, number, number, number][] {
  const box = (e0: number, e1: number, n0: number, n1: number): [number, number, number, number] => [
    e0 - village[0],
    village[1] - n1,
    e1 - village[0],
    village[1] - n0,
  ];
  return [
    // Park lot, gazebo, planter, asphalt path and sculpture lawn (kept off Granville Street)
    box(627203, 627229, 5053166, 5053232),
    // Gravel entrance apron west of Granville Street
    box(627224, 627231, 5053175, 5053196),
  ];
}

function segDist(e: number, n: number, a: ParkPt, b: ParkPt): number {
  const de = b[0] - a[0], dn = b[1] - a[1], l2 = de * de + dn * dn;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((e - a[0]) * de + (n - a[1]) * dn) / l2)) : 0;
  return Math.hypot(e - (a[0] + de * t), n - (a[1] + dn * t));
}

/** Exclude procedural grass blades from the gravel lot, accessible pad, shore path and slabs. */
export function waterfrontParkExcludesGrass(east: number, north: number): boolean {
  if (east < 627203 || east > 627237 || north < 5053162 || north > 5053232) return false;
  // Gravel lot + accessible bays + shore path corridor
  if (east >= 627206.8 && east <= 627228.5 && north >= 5053173.5 && north <= 5053210.5) return true;
  // Gravel entrance apron toward Granville St
  if (east >= 627225.0 && east <= 627236.2 && north >= 5053175.0 && north <= 5053203.0) return true;
  // Full shore asphalt path including the curved north run around the sculpture
  for (let i = 1; i < WATERFRONT_PARK.path.length; i++) {
    if (segDist(east, north, WATERFRONT_PARK.path[i - 1], WATERFRONT_PARK.path[i]) <= 1.25) return true;
  }
  // Gazebo concrete slab
  if (east >= 627211.0 && east <= 627216.0 && north >= 5053167.0 && north <= 5053172.0) return true;
  // Planter concrete pad
  if (east >= 627222.0 && east <= 627225.6 && north >= 5053170.2 && north <= 5053173.0) return true;
  // Shore chair pad
  if (east >= 627203.2 && east <= 627207.2 && north >= 5053210.5 && north <= 5053216.0) return true;
  // Sculpture + bench slab
  if (east >= 627216.5 && east <= 627225.0 && north >= 5053219.5 && north <= 5053226.5) return true;
  return false;
}
