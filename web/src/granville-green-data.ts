/**
 * Granville Green, Port Hawkesbury (Point Tupper area): the outdoor stage on the town waterfront and the lawn in front of it.
 * Pure placement data, the baked box it replaces, collision solids, the drone roof, tree-clear boxes and the mown lawn.
 * No Three.js here, so main.ts can read it without loading the 3D part.
 *
 * Sources (all EPSG:2961 metres):
 * - The stage: the 1 m provincial LiDAR. Its roof is 11 x 7 m with the overhang, turned 15 degrees, centred at
 *   (627687.5, 5052351.75), its top 4.9 m and its eaves about 3.3 m above the ground there. OpenStreetMap way
 *   925539200 draws the same building about 3 m further east; the LiDAR wins.
 * - The lawn: OpenStreetMap way 581261046 (the green) and the LiDAR ground, which rises about 5 m from the rail side
 *   to Granville Street.
 * - The look (cream walls, a low dark hip roof with white trim, a light deck, benches by the street, a chain-link
 *   fence along the rail): dash-cam footage. Nothing from the footage is stored here.
 */
import type { Building } from './buildings';
import type { Solid } from './parked';
import { strips } from './site-solids';

export type GreenPt = readonly [number, number];

/** A local frame: +x along compass azimuth `az`, +z along az + 90 degrees, +y up. */
export interface GreenFrame {
  readonly e: number;
  readonly n: number;
  readonly az: number;
}

export const GRANVILLE_GREEN = Object.freeze({
  /** The stage. +x runs north-north-east along its open front; +z (105 degrees) is the way it faces, up the lawn. */
  frame: Object.freeze({ e: 627687.5, n: 5052351.75, az: 15 }) as GreenFrame,
  cullRadius: 420,
  /** Surveyed boxes this replaces: baked building 1967, a guessed house on the stage. */
  replaces: Object.freeze([Object.freeze([627688.66, 5052351.73] as GreenPt)]),
  /** The shell's walls, local [x0, x1, z0, z1]. The front (z1) is open. */
  shell: Object.freeze([-5.1, 5.1, -3.1, 3.1] as const),
  /** Wall height above the stage floor at the eaves, the roof's rise, and its overhang. */
  eave: 2.75,
  rise: 1.55,
  overhang: 0.4,
  /** The stage floor stands this far above the lawn at the middle of the front edge. */
  floorLift: 0.5,
  /** The deck in front of the shell, local [x0, x1, z0, z1]; its top is this far below the stage floor. */
  deck: Object.freeze([-5.1, 5.1, 3.1, 6.2] as const),
  deckDrop: 0.32,
  /** Benches on the grass by Granville Street, facing the stage and the water. az is the bench's long side. */
  benches: Object.freeze([
    Object.freeze({ e: 627722.6, n: 5052360.4, az: 142, color: 0x2f5f9c }),
    Object.freeze({ e: 627720.7, n: 5052362.8, az: 142, color: 0x6a553f }),
  ]),
  /** Chain-link fence on the shore side of the rail, from the north-west end of the green to the path that crosses the rail. */
  fence: Object.freeze([
    Object.freeze([627652.0, 5052340.5] as GreenPt),
    Object.freeze([627676.0, 5052317.0] as GreenPt),
    Object.freeze([627700.0, 5052296.0] as GreenPt),
    Object.freeze([627722.0, 5052277.0] as GreenPt),
    Object.freeze([627731.0, 5052269.5] as GreenPt),
  ]),
  fenceHeight: 1.5,
  /** The tall spruce just behind the stage's north end (its LiDAR top is 8.2 m above the ground). */
  spruce: Object.freeze({ e: 627683.0, n: 5052358.5, h: 8.2 }),
  /** The green (OpenStreetMap way 581261046). Its grass is mown. */
  lawn: Object.freeze([
    Object.freeze([627669.7, 5052362.8] as GreenPt),
    Object.freeze([627702.9, 5052386.1] as GreenPt),
    Object.freeze([627716.8, 5052370.4] as GreenPt),
    Object.freeze([627719.5, 5052372.7] as GreenPt),
    Object.freeze([627771.1, 5052308.2] as GreenPt),
    Object.freeze([627763.8, 5052300.6] as GreenPt),
    Object.freeze([627759.9, 5052274.7] as GreenPt),
    Object.freeze([627703.7, 5052319.5] as GreenPt),
    Object.freeze([627665.4, 5052356.4] as GreenPt),
  ]),
  lawnBounds: Object.freeze({ e0: 627660, e1: 627776, n0: 5052270, n1: 5052390 }),
});

const AZ_RAD = (GRANVILLE_GREEN.frame.az * Math.PI) / 180;
const SIN_AZ = Math.sin(AZ_RAD);
const COS_AZ = Math.cos(AZ_RAD);

export function greenToMap(x: number, z: number): [number, number] {
  const f = GRANVILLE_GREEN.frame;
  return [f.e + x * SIN_AZ + z * COS_AZ, f.n + x * COS_AZ - z * SIN_AZ];
}

export function greenToLocal(e: number, n: number): [number, number] {
  const de = e - GRANVILLE_GREEN.frame.e, dn = n - GRANVILLE_GREEN.frame.n;
  return [de * SIN_AZ + dn * COS_AZ, de * COS_AZ - dn * SIN_AZ];
}

/** The surveyed boxes the stage replaces, matched by position so a renumbered bake still finds them. */
export function granvilleGreenReplacedIds(buildings: readonly Building[]): Set<number> {
  const groups = new Set<number>();
  for (const b of buildings) {
    const p = b.site ?? b;
    if (GRANVILLE_GREEN.replaces.some(([re, rn]) => Math.hypot(p.x - re, p.y - rn) <= 4)) groups.add(b.buildingId ?? b.id);
  }
  const ids = new Set<number>();
  for (const b of buildings) if (groups.has(b.buildingId ?? b.id)) ids.add(b.id);
  return ids;
}

/** The service drop of the replaced box ends on the stage's south end wall, not in the air beside it. */
export function granvilleGreenAimDrops<T extends { building: number; x: number; y: number; height: number; ground: number | null; groundX: number; groundY: number }>(
  drops: T[], replaced: ReadonlySet<number>,
): T[] {
  return drops.map(d => {
    if (!replaced.has(d.building)) return d;
    const [, lz] = greenToLocal(d.x, d.y);
    const z = Math.max(GRANVILLE_GREEN.shell[2] + 0.6, Math.min(GRANVILLE_GREEN.shell[3] - 1.2, lz));
    const [x, y] = greenToMap(GRANVILLE_GREEN.shell[0] - 0.03, z);
    return { ...d, x, y, height: 2.9, ground: null, groundX: x, groundY: y };
  });
}

export function granvilleGreenReplaceBuildings(buildings: readonly Building[]): Building[] {
  const gone = granvilleGreenReplacedIds(buildings);
  return gone.size ? buildings.filter(b => !gone.has(b.id)) : [...buildings];
}

function solidAt(village: readonly [number, number], e: number, n: number, half: number, halfWidth: number, azDeg: number): Solid[] {
  return strips({ x: e - village[0], z: village[1] - n, half, halfWidth, heading: (azDeg * Math.PI) / 180 });
}

function localSolid(village: readonly [number, number], rect: readonly [number, number, number, number]): Solid[] {
  const [e, n] = greenToMap((rect[0] + rect[1]) / 2, (rect[2] + rect[3]) / 2);
  return solidAt(village, e, n, (rect[1] - rect[0]) / 2, (rect[3] - rect[2]) / 2, GRANVILLE_GREEN.frame.az);
}

/** Collision: the shell and its stage, the deck, the two benches, the spruce trunk and the fence. */
export function granvilleGreenSolids(village: readonly [number, number], spruce = true): Solid[] {
  const out: Solid[] = [...localSolid(village, GRANVILLE_GREEN.shell), ...localSolid(village, GRANVILLE_GREEN.deck)];
  for (const b of GRANVILLE_GREEN.benches) out.push(...solidAt(village, b.e, b.n, 0.95, 0.4, b.az));
  if (spruce) out.push(...solidAt(village, GRANVILLE_GREEN.spruce.e, GRANVILLE_GREEN.spruce.n, 0.3, 0.3, 0));
  const f = GRANVILLE_GREEN.fence;
  for (let i = 1; i < f.length; i++) {
    const [ae, an] = f[i - 1], [be, bn] = f[i];
    const az = (Math.atan2(be - ae, bn - an) * 180) / Math.PI;
    out.push(...solidAt(village, (ae + be) / 2, (an + bn) / 2, Math.hypot(be - ae, bn - an) / 2, 0.12, az));
  }
  return out;
}

/** World roof height for the camera drone floor (1 m margin), from the stage floor height `floorY`. */
export function granvilleGreenRoofAt(x: number, z: number, village: readonly [number, number], floorY: number): number {
  const f = GRANVILLE_GREEN.frame;
  const de = x - (f.e - village[0]), dn = (village[1] - f.n) - z;
  if (de * de + dn * dn > 400) return -Infinity;
  const lx = de * SIN_AZ + dn * COS_AZ, lz = de * COS_AZ - dn * SIN_AZ;
  const [x0, x1, z0, z1] = GRANVILLE_GREEN.shell, o = GRANVILLE_GREEN.overhang + 1;
  if (lx > x0 - o && lx < x1 + o && lz > z0 - o && lz < z1 + o) return floorY + GRANVILLE_GREEN.eave + GRANVILLE_GREEN.rise;
  return -Infinity;
}

/** World-space [x0, z0, x1, z1] boxes that keep baked trees off the stage and its deck, and off the hand-built spruce. */
export function granvilleGreenClear(village: readonly [number, number]): [number, number, number, number][] {
  const corners = [[-6.5, -4.5], [6.5, -4.5], [6.5, 7.2], [-6.5, 7.2]].map(([x, z]) => greenToMap(x, z));
  const es = corners.map(c => c[0]), ns = corners.map(c => c[1]);
  const sp = GRANVILLE_GREEN.spruce;
  return [
    [Math.min(...es) - village[0], village[1] - Math.max(...ns), Math.max(...es) - village[0], village[1] - Math.min(...ns)],
    [sp.e - 2.5 - village[0], village[1] - sp.n - 2.5, sp.e + 2.5 - village[0], village[1] - sp.n + 2.5],
  ];
}

function pointInPoly(e: number, n: number, poly: readonly GreenPt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ei, ni] = poly[i], [ej, nj] = poly[j];
    if ((ni > n) !== (nj > n) && e < ((ej - ei) * (n - ni)) / (nj - ni) + ei) inside = !inside;
  }
  return inside;
}

/** No tall grass blades on the mown green or under the stage and deck. */
export function granvilleGreenExcludesGrass(east: number, north: number): boolean {
  const b = GRANVILLE_GREEN.lawnBounds;
  if (east < b.e0 || east > b.e1 || north < b.n0 || north > b.n1) return false;
  if (pointInPoly(east, north, GRANVILLE_GREEN.lawn)) return true;
  const [lx, lz] = greenToLocal(east, north);
  return lx > -6 && lx < 6 && lz > -4 && lz < 7;
}
