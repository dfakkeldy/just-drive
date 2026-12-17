import * as THREE from 'three';
import type { Building } from './buildings';
import type { Solid } from './parked';
import type { Site, SiteSurface } from './terrain';
import { Mesher, type RGB } from './yard-kit';

/**
 * Canso Canal and tidal lock geometry at Port Hastings (EPSG:2961, metres).
 *
 * Public sources:
 * - Published specs: Strait Area Museum / Transport Canada / Wikipedia ("Canso Canal"): single Seawaymax tidal lock,
 *   800 ft (243.8 m) nominal usable gate-to-gate length, 80 ft (24.4 m) clear width, concrete walls, two pairs of steel sector gates.
 * - Surveyed alignment, gate recess centres (265 m apart along the canal; ~252 m inner clear span between curved gate
 *   leaves matching the 1 m DTM recess notches), wall extents, and boom piers: Province of Nova Scotia 1:10k NSTDB
 *   Structures (retaining walls OBJECTID 2556-2560, boom piers OBJECTID 2987-2993) and NRCan 1 m HRDEM DTM.
 * - Look and materials (look-only, zero pixels copied): 5 Dec 2026 causeway drive footage and public canal photos.
 */
export const CANSO_LOCK = Object.freeze({
  /** Lock centreline anchor near mid-lock (EPSG:2961, fitted to the 1 m NRCan DTM walls). */
  originE: 623573.819,
  originN: 5056202.542,
  /** Unit vector SE along the canal (+s, bearing 131.126 deg). */
  ue: 0.753265,
  un: -0.657717,
  /** Unit vector NE across the canal (+t, Port Hastings side; -t is Causeway / SW side). */
  ne: 0.657717,
  nn: 0.753265,
  /** Clear canal and lock chamber half-width: 12.2 m (24.4 m / 80 ft full width). */
  halfWidth: 12.2,
  /** Surveyed sector gate recess centres along +s (265 m recess-to-recess in NRCan 1 m DTM / NSTDB). */
  nwGateS: -189.0,
  seGateS: 76.0,
  /** Half-length of each sector gate recess mouth along s (recess spans sGate ± 9.0 m). */
  recessHalfS: 9.0,
  /** Outer recess wall offset from centreline (|t| = 26.4 m, matching the 1 m DTM and clearing the open gate). */
  recessOuterT: 26.4,
  /** SW concrete wall span along s (from St. Georges Bay NW pier head to Strait of Canso SE pier head). */
  swMinS: -228.0,
  swMaxS: 215.0,
  /** NE concrete wall span along s (straight through lock & bridge, flared NW approach to -425 m). */
  neFlareStartS: -298.0,
  neMinS: -425.0,
  neMaxS: 262.0,
  /** NE NW-approach flare slope (metres outward in +t per metre NW of neFlareStartS; matches 1 m DTM & NSTDB 2560). */
  neFlareSlope: 0.148,
  /** Unexaggerated coping heights above CGVD2013 datum (measured from 1 m NRCan DTM). */
  lockCopingRaw: 2.95,
  swSouthCopingRaw: 2.35,
  neSouthCopingRaw: 2.38,
  neNorthFlareCopingRaw: 2.30,
  /** Flat concrete coping deck widths behind the inner wall face (metres). */
  lockDeckWidth: 7.5,
  bridgeEastDeckWidth: 4.2,
  approachDeckWidth: 6.2,
  recessDeckWidth: 4.6,
  /** Water-side coping cap overhang (metres) shared by the 3D coping mesh and deckHeight(). */
  copingOverhang: 0.08,
  /** Wall depth below sea level so vertical concrete faces never expose an underside gap. */
  wallSubmerge: 2.4,
  /** Carved channel floor height (raw metres, strictly below SEA_LEVEL = -0.2 m). */
  channelFloorRaw: -2.5,
  /** Deeper L8 channel carve right beside the ground-supported east Railroad approach (raw metres). */
  bridgeNotchFloorRaw: -26.0,
  /** Sector gate leaf radius (metres from pintle pivot to curved steel skin face). */
  gateRadius: 13.15,
  /** Pintle offset from gateS along s (metres) and from canal centreline along |t| (metres). */
  gatePintleDeltaS: -7.8,
  gatePintleT: 13.05,
  /** Sector arc span (radians, ~85.9 deg) so closed leaves seal both centreline and concrete wall cleanly. */
  gateArcSpan: 1.50,
  /** Open swing angle (radians, ~91.7 deg) so every open leaf vertex clears the full 24.4 m (|t| >= 12.2 m) channel. */
  gateOpenAngle: 1.60,
});

/** Surveyed SE boom pier / mooring dolphin coordinates (NS NSTDB STBP60 OBJECTID 2987-2991, EPSG:2961). */
export const CANSO_BOOM_PIERS: readonly (readonly [number, number])[] = [
  [623809.71, 5056042.74],
  [623831.81, 5056040.14],
  [623850.91, 5056032.44],
  [623870.11, 5056023.84],
  [623891.31, 5056015.24],
];

/**
 * Known false LiDAR / second-pass building artifacts sitting inside the Canso Canal cut
 * (overhead transmission wires and closed SE sector gates: ids 438 & 1054 in cansocauseway,
 * 2665 & 3017 in pointtupper). Anchored by exact surveyed position, source and dimensions so
 * valid dry-bank buildings are never excluded.
 */
const BOGUS_CANAL_ARTIFACTS = Object.freeze([
  { source: 'lidar', x: 623599.52, y: 5056156.48, length: 18.69, width: 4.80 },
  { source: 'second_pass', x: 623633.19, y: 5056156.20, length: 35.49, width: 15.14 },
]);

/** Single-source-of-truth concrete wall segment shared by 3D mesh, terrain shaping, canopy mask and deck contact. */
export interface CanalWallSegment {
  readonly s0: number;
  readonly t0: number;
  readonly s1: number;
  readonly t1: number;
  readonly side: 1 | -1;
  readonly deckW: number;
  readonly copingRaw: number;
  readonly kind: 'main' | 'recess' | 'headwall';
}

/** Build the complete list of concrete canal & lock wall segments from CANSO_LOCK. */
function buildCanalWallSegments(): readonly CanalWallSegment[] {
  const L = CANSO_LOCK;
  const nw0 = L.nwGateS - L.recessHalfS;
  const nw1 = L.nwGateS + L.recessHalfS;
  const se0 = L.seGateS - L.recessHalfS;
  const se1 = L.seGateS + L.recessHalfS;
  const flareEndT = L.halfWidth + (L.neFlareStartS - L.neMinS) * L.neFlareSlope;
  const out: CanalWallSegment[] = [];
  const add = (
    s0: number, t0: number, s1: number, t1: number,
    side: 1 | -1, deckW: number, copingRaw: number, kind: 'main' | 'recess' | 'headwall' = 'main',
  ) => out.push({ s0, t0, s1, t1, side, deckW, copingRaw, kind });

  const addRecess = (gateS: number, side: 1 | -1) => {
    const s0 = gateS - L.recessHalfS;
    const s1 = gateS + L.recessHalfS;
    const sBack0 = gateS - 8.0;
    const sBack1 = gateS + 3.5;
    const tIn = L.halfWidth * side;
    const tOut = L.recessOuterT * side;
    add(s0, tIn, sBack0, tOut, side, L.recessDeckWidth, L.lockCopingRaw, 'recess');
    add(sBack0, tOut, sBack1, tOut, side, L.recessDeckWidth, L.lockCopingRaw, 'recess');
    add(sBack1, tOut, s1, tIn, side, L.recessDeckWidth, L.lockCopingRaw, 'recess');
  };

  // 1. SW concrete canal & lock walls (t = -12.2 m).
  add(L.swMinS, -L.halfWidth, nw0, -L.halfWidth, -1, L.lockDeckWidth, L.lockCopingRaw);
  addRecess(L.nwGateS, -1);
  add(nw1, -L.halfWidth, se0, -L.halfWidth, -1, L.lockDeckWidth, L.lockCopingRaw);
  addRecess(L.seGateS, -1);
  add(se1, -L.halfWidth, 88, -L.halfWidth, -1, L.lockDeckWidth, L.lockCopingRaw);
  add(88, -L.halfWidth, L.swMaxS, -L.halfWidth, -1, L.lockDeckWidth, L.swSouthCopingRaw);
  // SW NW & SE concrete return headwalls.
  add(L.swMinS, -L.halfWidth - L.lockDeckWidth, L.swMinS, -L.halfWidth, -1, 3.2, L.lockCopingRaw, 'headwall');
  add(L.swMaxS, -L.halfWidth, L.swMaxS, -L.halfWidth - L.lockDeckWidth, -1, 3.4, L.swSouthCopingRaw, 'headwall');

  // 2. NE concrete canal & lock walls (t = +12.2 m + NW flared mooring wall).
  add(L.neMinS, flareEndT, L.neFlareStartS, L.halfWidth, 1, L.approachDeckWidth, L.neNorthFlareCopingRaw);
  add(L.neFlareStartS, L.halfWidth, nw0, L.halfWidth, 1, L.approachDeckWidth, L.lockCopingRaw);
  addRecess(L.nwGateS, 1);
  add(nw1, L.halfWidth, se0, L.halfWidth, 1, L.lockDeckWidth, L.lockCopingRaw);
  addRecess(L.seGateS, 1);
  add(se1, L.halfWidth, 136, L.halfWidth, 1, L.lockDeckWidth, L.lockCopingRaw);
  add(136, L.halfWidth, 180, L.halfWidth, 1, L.bridgeEastDeckWidth, L.lockCopingRaw);
  add(180, L.halfWidth, L.neMaxS, L.halfWidth, 1, L.approachDeckWidth, L.neSouthCopingRaw);
  // NE SE-end concrete return headwall (flush inside s <= neMaxS).
  add(L.neMaxS, L.halfWidth, L.neMaxS, L.halfWidth + L.approachDeckWidth, 1, 3.2, L.neSouthCopingRaw, 'headwall');

  return Object.freeze(out);
}

/** Shared wall segment table driving 3D geometry, terrain shaping, canopy clearing and exact deck contact. */
export const CANAL_WALL_SEGMENTS: readonly CanalWallSegment[] = buildCanalWallSegments();

const LOCK_AREAS = new Set(['cansocauseway', 'pointtupper']);

// Linear RGB concrete and steel colours calibrated for the game's Lambert lighting (no textures).
const CONCRETE_TOP: RGB = [0.54, 0.52, 0.46];
const CONCRETE_WALL: RGB = [0.44, 0.42, 0.37];
const CONCRETE_WET: RGB = [0.22, 0.21, 0.18];
const CONCRETE_CURB: RGB = [0.48, 0.46, 0.41];
const GATE_SKIN: RGB = [0.22, 0.25, 0.27];
const GATE_FRAME: RGB = [0.30, 0.33, 0.35];
const GATE_WALK: RGB = [0.46, 0.47, 0.45];
const RAIL_YELLOW: RGB = [0.68, 0.52, 0.06];
const BOLLARD_IRON: RGB = [0.18, 0.19, 0.20];
const BOLLARD_CAP: RGB = [0.64, 0.50, 0.08];
const HOUSE_WALL: RGB = [0.36, 0.39, 0.41];
const HOUSE_ROOF: RGB = [0.24, 0.26, 0.28];
const TIMBER_RUB: RGB = [0.20, 0.15, 0.11];

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Project EPSG:2961 map metres into Canso Canal local (s along SE, t across NE). */
export function canalProject(e: number, n: number): { s: number; t: number } {
  const de = e - CANSO_LOCK.originE, dn = n - CANSO_LOCK.originN;
  return {
    s: de * CANSO_LOCK.ue + dn * CANSO_LOCK.un,
    t: de * CANSO_LOCK.ne + dn * CANSO_LOCK.nn,
  };
}

/** Convert Canso Canal local (s along SE, t across NE) to EPSG:2961 map metres. */
export function canalToMap(s: number, t: number): [number, number] {
  return [
    CANSO_LOCK.originE + s * CANSO_LOCK.ue + t * CANSO_LOCK.ne,
    CANSO_LOCK.originN + s * CANSO_LOCK.un + t * CANSO_LOCK.nn,
  ];
}

/** Three.js Y-axis yaw that aligns local +x with canal +s (SE) and local +z with -t (SW). */
export function canalYaw(): number {
  return Math.atan2(CANSO_LOCK.un, CANSO_LOCK.ue);
}

/**
 * Match one of the two known false LiDAR / second-pass building detections sitting inside the Canso Canal cut
 * (overhead transmission wires and closed SE sector gates). Anchored to exact surveyed location, source and
 * size so valid dry-bank buildings are never matched.
 */
export function isBogusCanalLockBuilding(
  b: Pick<Building, 'x' | 'y' | 'ground'> & { readonly source?: string; readonly length?: number; readonly width?: number; readonly footprint?: readonly (readonly [number, number])[] },
): boolean {
  for (const ref of BOGUS_CANAL_ARTIFACTS) {
    if (b.source !== undefined && b.source !== ref.source) continue;
    if (Math.hypot(b.x - ref.x, b.y - ref.y) > 2.5) continue;
    if (b.length !== undefined && Math.abs(b.length - ref.length) > 2.0) continue;
    if (b.width !== undefined && Math.abs(b.width - ref.width) > 2.0) continue;
    const overhangsWater = (b.footprint ?? [[b.x, b.y]]).some(([fe, fn]) => {
      const p = canalProject(fe, fn);
      const side: 1 | -1 = p.t >= 0 ? 1 : -1;
      return Math.abs(p.t) < canalWallInnerT(p.s, side);
    });
    if (b.ground < 1.5 || overhangsWater) return true;
  }
  return false;
}

/**
 * Filter a building list by building group (`buildingId ?? id`) so split wings are always excluded or kept together.
 */
export function filterCanalLockBuildings<T extends Pick<Building, 'id' | 'x' | 'y' | 'ground'> & {
  readonly buildingId?: number;
  readonly source?: string;
  readonly length?: number;
  readonly width?: number;
  readonly footprint?: readonly (readonly [number, number])[];
}>(list: readonly T[]): T[] {
  const excludedGroups = new Set<number>();
  for (const b of list) {
    if (isBogusCanalLockBuilding(b)) excludedGroups.add(b.buildingId ?? b.id);
  }
  if (excludedGroups.size === 0) return [...list];
  return list.filter(b => !excludedGroups.has(b.buildingId ?? b.id));
}

/**
 * Outer water-face offset `|t|` (metres from canal centreline) for one side (`side = 1` NE, `side = -1` SW),
 * including the NW and SE quarter-circle sector gate recesses and the NW NE-approach flare.
 */
export function canalWallInnerT(s: number, side: 1 | -1): number {
  const L = CANSO_LOCK;
  let base = L.halfWidth;
  if (side > 0 && s < L.neFlareStartS) {
    base = L.halfWidth + (L.neFlareStartS - s) * L.neFlareSlope;
  }
  const recessAdd = (gs: number): number => {
    const rel = s - gs;
    if (rel <= -L.recessHalfS || rel >= L.recessHalfS) return 0;
    const extra = L.recessOuterT - L.halfWidth;
    if (rel < -8.0) return extra * ((rel + L.recessHalfS) / (L.recessHalfS - 8.0));
    if (rel <= 3.5) return extra;
    return extra * (1 - (rel - 3.5) / (L.recessHalfS - 3.5));
  };
  return base + Math.max(recessAdd(L.nwGateS), recessAdd(L.seGateS));
}

/** Exact flat concrete coping raw height (metres above CGVD2013) matching the discrete wall segments in CANAL_WALL_SEGMENTS. */
export function canalCopingRaw(s: number, side: 1 | -1): number {
  const L = CANSO_LOCK;
  if (side < 0) return s >= 88 ? L.swSouthCopingRaw : L.lockCopingRaw;
  if (s < L.neFlareStartS) return L.neNorthFlareCopingRaw;
  if (s >= 180) return L.neSouthCopingRaw;
  return L.lockCopingRaw;
}

/** Exact concrete coping deck width (metres behind inner wall face) matching CANAL_WALL_SEGMENTS. */
export function canalDeckWidth(s: number, side: 1 | -1): number {
  const L = CANSO_LOCK;
  const inRecess = Math.abs(s - L.nwGateS) < L.recessHalfS || Math.abs(s - L.seGateS) < L.recessHalfS;
  if (inRecess) return L.recessDeckWidth;
  if (side > 0) {
    if (s >= 136 && s < 180) return L.bridgeEastDeckWidth;
    if (s < L.nwGateS - L.recessHalfS || s >= 180) return L.approachDeckWidth;
  }
  return L.lockDeckWidth;
}

function liftHeight(raw: number, seaLevel: number, exag: number): number {
  return raw > seaLevel ? seaLevel + (raw - seaLevel) * exag : raw;
}

/**
 * Exact segment-footprint hit test matching addWallSegment's coping top box (including the 0.08 m water-side overhang
 * and 0.02 m end-cap overlap). Used by deckHeight() so mesh geometry and wheel contact agree everywhere.
 */
function segmentCopingRawAt(seg: CanalWallSegment, s: number, t: number, pad = 0): number | null {
  const ds = seg.s1 - seg.s0, dt = seg.t1 - seg.t0, totalLen = Math.hypot(ds, dt);
  if (totalLen < 0.1) return null;
  const sm = (seg.s0 + seg.s1) * 0.5, tm = (seg.t0 + seg.t1) * 0.5;
  const ux = ds / totalLen, ut = dt / totalLen;
  // Canal-local x = s, z = -t; rotY(atan2(dt, ds)) maps local +x to (ux, -ut) and local +z to (ut, ux) -> (ds=+ut, dt=-ux).
  // So outward along local +z has (ds, dt) = (ut, -ux), and outward into bank (outSign = -seg.side) has:
  const outSign = -seg.side;
  const os = outSign * ut, ot = -outSign * ux;
  const relS = s - sm, relT = t - tm;
  const along = relS * ux + relT * ut;
  if (Math.abs(along) > totalLen * 0.5 + 0.02 + pad) return null;
  const outDist = relS * os + relT * ot;
  if (outDist < -CANSO_LOCK.copingOverhang - pad || outDist > seg.deckW + pad) return null;
  return seg.copingRaw;
}

/**
 * Runtime terrain shaping site for the Canso Canal & Lock (`cansocauseway` and `pointtupper`).
 *
 * Eliminates diagonal heightfield saw-tooth earth wedges at every rendered LOD (L5-L8, phone LOW & desktop)
 * by scaling the under-wall carve with tile sample spacing (`mpp`), protecting the ground-supported
 * Highway 104 and Railroad east approaches on fine L8 tiles, flattening the terrace behind the walls,
 * and matching concrete coping contact to the exact `CANAL_WALL_SEGMENTS` mesh footprints.
 */
export class CanalLockSite implements Site {
  readonly roadField = false as const;
  readonly box: [number, number, number, number];
  private readonly ve: number;
  private readonly vn: number;
  private readonly excMinE: number;
  private readonly excMaxE: number;
  private readonly excMinN: number;
  private readonly excMaxN: number;

  static forArea(areaId: string, village: readonly [number, number], exag: number, seaLevel: number): CanalLockSite | null {
    if (!LOCK_AREAS.has(areaId)) return null;
    return new CanalLockSite(village, exag, seaLevel);
  }

  constructor(
    readonly village: readonly [number, number],
    private readonly exag: number,
    private readonly seaLevel: number,
  ) {
    this.ve = village[0];
    this.vn = village[1];
    const corners = [
      canalToMap(CANSO_LOCK.neMinS - 64, -92),
      canalToMap(CANSO_LOCK.neMinS - 64, 96),
      canalToMap(CANSO_LOCK.neMaxS + 64, -92),
      canalToMap(CANSO_LOCK.neMaxS + 64, 96),
    ];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [e, n] of corners) {
      const x = e - this.ve, z = this.vn - n;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    this.box = [x0, z0, x1, z1];
    this.excMinE = x0 + this.ve;
    this.excMaxE = x1 + this.ve;
    this.excMinN = this.vn - z1;
    this.excMaxN = this.vn - z0;
  }

  private wallRangeMask(s: number, side: 1 | -1, pad = 1): number {
    const L = CANSO_LOCK;
    const sMin = side < 0 ? L.swMinS : L.neMinS;
    const sMax = side < 0 ? L.swMaxS : L.neMaxS;
    return smooth(sMin - pad - 2, sMin + 1, s) * (1 - smooth(sMax - 1, sMax + pad + 2, s));
  }

  /** Shape canal water below sea level at every LOD, hide the bank ramp under concrete, and protect road/rail approaches. */
  height(x: number, z: number, surveyed: number, level = 8): number {
    const e = x + this.ve, n = this.vn - z;
    const { s, t } = canalProject(e, n);
    const L = CANSO_LOCK;
    const lv = Math.max(0, Math.min(8, level));
    // Far-horizon tiles (L0-L4, >= 64 m/vertex) stay completely untouched so dry canal banks are never flooded.
    if (lv <= 4) return surveyed;
    // Match Terrain.segFor(level): L7-L8 use 128 mesh cells/tile (4 m / 2 m), L5-L6 use 64 cells/tile (32 m / 16 m).
    const meshStep = (65536 / (1 << lv)) / (lv >= 7 ? 128 : 64);
    const diagPad = meshStep * Math.SQRT2;
    if (s < L.neMinS - diagPad - 12 || s > L.neMaxS + diagPad + 14) return surveyed;

    const side: 1 | -1 = t >= 0 ? 1 : -1;
    const absT = Math.abs(t);
    const inner = canalWallInnerT(s, side);
    const d = absT - inner; // < 0 in water, >= 0 behind inner concrete wall face

    // Coarse LODs (L5-L7): carve every mesh vertex within one mesh-cell diagonal of the open canal water (including recesses)
    // strictly below sea level so diagonal rendered triangles never poke above SEA_LEVEL (-0.20 m) inside the canal.
    if (lv >= 5 && lv <= 7) {
      const inCanalS = s >= (side < 0 ? L.swMinS : L.neMinS) - diagPad && s <= (side < 0 ? L.swMaxS : L.neMaxS) + diagPad;
      const coarseInner = Math.max(inner, canalWallInnerT(s - diagPad, side), canalWallInnerT(s + diagPad, side));
      if (inCanalS && absT - coarseInner <= diagPad + 0.5) {
        return Math.min(surveyed, L.channelFloorRaw);
      }
      // Also keep SW bay-mouth approaches submerged inside the channel width.
      if (side < 0 && s >= L.neMinS - diagPad && s <= L.neMaxS + diagPad && absT <= L.halfWidth + diagPad + 0.5) {
        return Math.min(surveyed, L.channelFloorRaw);
      }
    }

    const swActive = this.wallRangeMask(s, -1);
    const neActive = this.wallRangeMask(s, 1);
    const sideMask = side < 0 ? swActive : neActive;
    const anyWater = Math.max(swActive, neActive);
    if (anyWater <= 0.001) return surveyed;

    // On the SW side outside the SW peninsula (-425..-228 and +215..+262), the canal opens into the bay: keep surveyed water/shore.
    if (side < 0 && swActive <= 0.001) {
      if (absT < L.halfWidth + 2 && s >= L.neMinS && s <= L.neMaxS) {
        return Math.min(surveyed, L.channelFloorRaw);
      }
      return surveyed;
    }

    // Fine L8 east abutment notch (s in 160..182, side > 0): protect every 2 m mesh corner of ground-supported
    // Highway 104 and Railroad east approaches bit-for-bit (absT >= 12.25) while keeping all water triangles below -0.20 m.
    if (lv >= 8 && side > 0 && s >= 160 && s <= 182) {
      if (absT >= 12.25) return surveyed;
      if (absT <= 12.20) return Math.min(surveyed, L.bridgeNotchFloorRaw);
      const u = smooth(12.20, 12.25, absT);
      return L.bridgeNotchFloorRaw + (surveyed - L.bridgeNotchFloorRaw) * u;
    }

    // Fine L8 gate-recess 2D clearance: on L8 (2 m mesh step, 2.83 m diagonal), carve every vertex within one mesh
    // diagonal of a diagonal recess wall (all safely underneath the 4.6 m recess concrete deck) so no earth protrudes into recesses.
    if (lv >= 8 && (Math.abs(s - L.nwGateS) <= L.recessHalfS + 3.2 || Math.abs(s - L.seGateS) <= L.recessHalfS + 3.2)) {
      const recessReach = Math.max(inner, canalWallInnerT(s - 3.0, side), canalWallInnerT(s + 3.0, side));
      if (recessReach > L.halfWidth + 0.05 && absT <= recessReach + 2.85) {
        return surveyed + (L.channelFloorRaw - surveyed) * sideMask;
      }
    }

    const deckW = canalDeckWidth(s, side);
    const under = side > 0 && s >= 134 && s <= 188 ? 1.8 : 2.6;
    const rampEnd = Math.max(under + 1.2, deckW - 1.1);
    const coping = canalCopingRaw(s, side);

    if (d <= under) {
      return surveyed + (L.channelFloorRaw - surveyed) * sideMask;
    }

    // Under any concrete recess apron corner (extending NW/SE of the diagonal recess walls on dry ground), keep terrain
    // cleanly below coping height so grass slivers never poke through the outer recess concrete deck.
    if (Math.abs(s - L.nwGateS) <= L.recessHalfS + L.recessDeckWidth + 2.5 || Math.abs(s - L.seGateS) <= L.recessHalfS + L.recessDeckWidth + 2.5) {
      for (const seg of CANAL_WALL_SEGMENTS) {
        if (seg.kind !== 'recess' || seg.side !== side) continue;
        if (segmentCopingRawAt(seg, s, t, 1.4) !== null) {
          return Math.min(surveyed, seg.copingRaw - 0.18);
        }
      }
    }

    // Outside Highway 104 / Railroad east abutment zone (s in 134..192, side > 0), protect the approach embankment.
    const bridgeEastGuard = side > 0 ? smooth(134, 144, s) * (1 - smooth(182, 192, s)) : 0;
    const flatOuter = bridgeEastGuard > 0.5 ? deckW + 0.3 : deckW + 4.8;
    const blendOuter = bridgeEastGuard > 0.5 ? deckW + 1.2 : deckW + 10.5;
    if (d >= blendOuter) return surveyed;

    // Keep real NE buildings (starting at t = +26.1 m) untouched by capping outer reach on NE lock bank.
    const maxBlendT = side > 0 && s > -250 && s < 135 ? 25.8 : Infinity;
    if (absT >= maxBlendT) return surveyed;

    let target: number;
    if (d < rampEnd) {
      const u = smooth(under, rampEnd, d);
      target = L.channelFloorRaw + ((coping - 0.18) - L.channelFloorRaw) * u;
    } else if (d <= deckW + 0.4) {
      // Stay cleanly below the concrete deck top to eliminate any grass slivers or z-fighting along coping edges.
      target = coping - 0.16;
    } else {
      const u = smooth(deckW + 0.4, deckW + 1.5, d);
      target = (coping - 0.16) + 0.16 * u;
    }

    let weight = sideMask;
    if (d > flatOuter) {
      weight *= 1 - smooth(flatOuter, blendOuter, d);
    }
    if (maxBlendT < Infinity && absT > maxBlendT - 3.0) {
      weight *= 1 - smooth(maxBlendT - 3.0, maxBlendT, absT);
    }
    return surveyed + (target - surveyed) * weight;
  }

  surface(_x: number, _z: number): SiteSurface | null {
    return null;
  }

  /** Clear stray LiDAR DSM trees/canopy across the canal channel, concrete walls, gate recesses and flat aprons. */
  clearCanopy(x: number, z: number, level = 8): boolean {
    if (level <= 4) return false;
    const e = x + this.ve, n = this.vn - z;
    if (this.excludesCanopy(e, n)) return true;
    if (level >= 5 && level <= 7) {
      // On coarse LODs (L5-L7), also clear canopy over the mesh-cell carve halo plus Terrain's 6 m hull averaging window
      // so averaged tree hulls never lift a carved canal-edge vertex above SEA_LEVEL, without removing any L8 trees.
      const { s, t } = canalProject(e, n);
      const L = CANSO_LOCK;
      const lv = Math.max(0, Math.min(7, level));
      const meshStep = (65536 / (1 << lv)) / (lv >= 7 ? 128 : 64);
      const pad = meshStep * Math.SQRT2 + 8.0;
      const side: 1 | -1 = t >= 0 ? 1 : -1;
      const sMin = side < 0 ? L.swMinS : L.neMinS;
      const sMax = side < 0 ? L.swMaxS : L.neMaxS;
      if (s >= sMin - pad && s <= sMax + pad) {
        const coarseInner = Math.max(
          canalWallInnerT(s, side),
          canalWallInnerT(s - pad, side),
          canalWallInnerT(s + pad, side),
        );
        if (Math.abs(t) <= coarseInner + pad) return true;
      }
      if (side < 0 && s >= L.neMinS - pad && s <= L.neMaxS + pad && Math.abs(t) <= L.halfWidth + pad) return true;
    }
    return false;
  }

  readonly excludesCanopy = (east: number, north: number): boolean => {
    if (east < this.excMinE || east > this.excMaxE || north < this.excMinN || north > this.excMaxN) return false;
    const { s, t } = canalProject(east, north);
    const L = CANSO_LOCK;
    if (s < L.neMinS - 6 || s > L.neMaxS + 6) return false;
    // Clear bogus LiDAR DSM truss-return trees over the swing bridge span and pivot-pier island.
    if (s >= 102 && s <= 172 && t >= -64 && t <= 22) return true;
    const side: 1 | -1 = t >= 0 ? 1 : -1;
    if (side < 0 && (s < L.swMinS - 6 || s > L.swMaxS + 6)) return false;
    const inner = canalWallInnerT(s, side);
    const deckW = canalDeckWidth(s, side);
    const nearRecess = Math.abs(s - L.nwGateS) <= 18 || Math.abs(s - L.seGateS) <= 18;
    const pad = side > 0 && s >= 136 && s <= 186 ? 0.8 : nearRecess ? 8.0 : 3.5;
    return Math.abs(t) <= inner + deckW + pad;
  };

  /** Exact drivable height on top of every concrete coping slab in CANAL_WALL_SEGMENTS (agrees with downward mesh rays). */
  deckHeight(x: number, z: number): number | null {
    const e = x + this.ve, n = this.vn - z;
    const { s, t } = canalProject(e, n);
    const L = CANSO_LOCK;
    if (s < L.neMinS - 5 || s > L.neMaxS + 5 || Math.abs(t) > L.recessOuterT + L.recessDeckWidth + 10) return null;
    let bestRaw = -Infinity;
    for (const seg of CANAL_WALL_SEGMENTS) {
      const h = segmentCopingRawAt(seg, s, t);
      if (h !== null && h > bestRaw) bestRaw = h;
    }
    // Also cover the four solid concrete pintle corner quoins.
    for (const gateS of [L.nwGateS, L.seGateS]) {
      for (const side of [-1, 1] as const) {
        const ps = gateS + L.gatePintleDeltaS - 0.6;
        const pt = side * L.gatePintleT;
        if (Math.abs(s - ps) <= 1.15 && Math.abs(t - pt) <= 0.95 && L.lockCopingRaw > bestRaw) {
          bestRaw = L.lockCopingRaw;
        }
      }
    }
    if (bestRaw === -Infinity) return null;
    return liftHeight(bestRaw, this.seaLevel, this.exag);
  }
}

/** Add a straight concrete wall segment (split into poured-concrete monoliths) in canal-local coords (x = s, z = -t). */
function addWallSegment(
  m: Mesher,
  frame: THREE.Matrix4,
  seg: CanalWallSegment,
  yBot: number,
  yWet: number,
  seaLevel: number,
  exag: number,
  low: boolean,
): void {
  const { s0, t0, s1, t1, side, deckW, copingRaw } = seg;
  const ds = s1 - s0, dt = t1 - t0, totalLen = Math.hypot(ds, dt);
  if (totalLen < 0.1) return;
  const yTop = liftHeight(copingRaw, seaLevel, exag);
  const panels = Math.max(1, Math.round(totalLen / (low ? 48 : 36)));
  const yaw = Math.atan2(dt, ds);
  const outSign = -side; // +1 for SW (+z), -1 for NE (-z)
  const cz = outSign * (deckW * 0.5);
  const wetH = Math.max(0.2, yWet - yBot);
  const capThick = 0.24;
  const wallH = Math.max(0.2, (yTop - capThick) - yWet);
  const hasCurb = !low && deckW >= 4.0;
  const curbW = hasCurb ? 0.32 : 0;
  const capW = deckW - curbW + CANSO_LOCK.copingOverhang;
  const capZ = outSign * (capW * 0.5 - CANSO_LOCK.copingOverhang);
  const shade = (k: RGB, d: number): RGB => [k[0] + d, k[1] + d, k[2] + d];

  for (let i = 0; i < panels; i++) {
    const f0 = i / panels, f1 = (i + 1) / panels;
    const ps0 = s0 + ds * f0, pt0 = t0 + dt * f0;
    const ps1 = s0 + ds * f1, pt1 = t0 + dt * f1;
    const len = totalLen / panels;
    const sm = (ps0 + ps1) * 0.5, tm = (pt0 + pt1) * 0.5;
    const tint = (i & 1) === 0 ? 0 : -0.015;
    m.within(frame, sm, 0, -tm, yaw);
    // 1. Submerged & waterline dark concrete base.
    m.box(0, yBot + wetH * 0.5, cz, len + 0.02, wetH, deckW, CONCRETE_WET, true);
    // 2. Main vertical poured-concrete wall monolith.
    m.box(0, yWet + wallH * 0.5, cz, len + 0.02, wallH, deckW, shade(CONCRETE_WALL, tint), true);
    // 3. Bright flat concrete coping cap (overhanging water face by 0.08 m for a crisp lock lip).
    m.box(0, yTop - capThick * 0.5, capZ, len + 0.04, capThick, capW, shade(CONCRETE_TOP, tint * 0.8), true);
  }
  // 4. Flush outer apron concrete border strip on desktop (same top yTop as coping cap so deckHeight() agrees everywhere).
  if (hasCurb) {
    m.within(frame, (s0 + s1) * 0.5, 0, -(t0 + t1) * 0.5, yaw);
    m.box(0, yTop - capThick * 0.5, outSign * (deckW - curbW * 0.5), totalLen + 0.04, capThick, curbW, CONCRETE_CURB, true);
  }
}

/** Add the concrete pintle quoin buttress and gate-machinery housing at one sector-gate recess. */
function addGateRecessFixtures(
  m: Mesher,
  frame: THREE.Matrix4,
  gateS: number,
  side: 1 | -1,
  yBot: number,
  yTop: number,
): void {
  const L = CANSO_LOCK;
  const sBack0 = gateS - 8.0;
  const sBack1 = gateS + 3.5;
  // Solid concrete pintle quoin buttress anchoring the vertical sector-gate hinge straight into the NW recess corner.
  const pintleS = gateS + L.gatePintleDeltaS;
  const pintleT = side * L.gatePintleT;
  const wallH = Math.max(0.2, yTop - yBot);
  m.within(frame, pintleS - 0.6, 0, -pintleT, 0);
  m.box(0, yBot + wallH * 0.5, 0, 2.2, wallH, 1.8, CONCRETE_WALL, true);
  m.box(0, yTop - 0.12, 0, 2.3, 0.24, 1.9, CONCRETE_TOP, true);
  // Compact concrete/steel gate-machinery housing grounded squarely on the flat outer recess coping deck.
  const hx = (sBack0 + sBack1) * 0.5;
  const hz = -(L.recessOuterT + 2.2) * side;
  m.within(frame, hx, yTop, hz, 0);
  m.box(0, 1.05, 0, 3.4, 2.2, 2.4, HOUSE_WALL, true);
  m.box(0, 2.20, 0, 3.6, 0.16, 2.6, HOUSE_ROOF, false);
}

/**
 * Add one radial steel sector gate leaf into a Mesher.
 * Pivots around local (0, 0, 0) at the vertical pintle hinge.
 * In closed pose (angle = 0), the curved steel face reaches `side * gateRadius` toward the canal centreline.
 * `side = -1` (SW leaf, extends toward -z / NE); `side = +1` (NE leaf, extends toward +z / SW).
 */
export function addSectorGateLeaf(
  m: Mesher,
  frame: THREE.Matrix4,
  side: 1 | -1,
  yBot: number,
  yTop: number,
  low: boolean,
): void {
  const R = CANSO_LOCK.gateRadius;
  const h = yTop - yBot;
  const midY = (yBot + yTop) * 0.5;
  const dirZ = side;
  // Sector arc spans [0, gateArcSpan] (~85.9 deg):
  // - Closed (open = 0): a=0 meets the opposite leaf at the canal centreline (t = 0) and a=85.9 deg seals flush at |t| = 12.2 m.
  // - Open (open = 1, rotated by side * gateOpenAngle = 91.7 deg): every vertex clears |t| >= 12.2 m inside the concrete recess.
  const segs = low ? 5 : 8;
  const aStart = 0;
  const aEnd = CANSO_LOCK.gateArcSpan;
  const pt = (a: number, rad: number): [number, number] => [Math.sin(a) * rad, dirZ * Math.cos(a) * rad];

  // 1. Vertical steel pintle hinge column.
  m.within(frame, 0, 0, 0);
  m.cyl(0, midY + 0.25, 0, 0.44, h + 0.5, GATE_FRAME, 'y', low ? 6 : 8);

  // 2. Curved vertical steel skin plate (segmented box chords along radius R) + top service walkway.
  for (let i = 0; i < segs; i++) {
    const a0 = aStart + (aEnd - aStart) * (i / segs);
    const a1 = aStart + (aEnd - aStart) * ((i + 1) / segs);
    const [x0, z0] = pt(a0, R);
    const [x1, z1] = pt(a1, R);
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    m.within(frame, (x0 + x1) * 0.5, 0, (z0 + z1) * 0.5, yaw);
    m.box(0, midY, 0, len + 0.08, h, 0.38, GATE_SKIN, true);
    // Steel service walkway deck along top of curved gate skin.
    m.box(0, yTop + 0.06, 0, len + 0.10, 0.14, 1.05, GATE_WALK, false);
    if (!low) {
      // Yellow safety handrail along the curved gate walkway.
      m.box(0, yTop + 1.02, 0, len + 0.08, 0.07, 0.07, RAIL_YELLOW, false);
      m.box(0, yTop + 0.56, 0, len + 0.08, 0.05, 0.05, RAIL_YELLOW, false);
    }
  }

  // 3. Radial steel truss struts connecting the pintle hinge to the curved skin plate (signature sector-gate frame).
  const strutAngles = low ? [0.06, aEnd * 0.5, aEnd - 0.06] : [0.05, aEnd * 0.33, aEnd * 0.67, aEnd - 0.05];
  const levels = low ? [yTop - 0.35] : [yTop - 0.32, yTop - 1.75];
  for (const ang of strutAngles) {
    const [tx, tz] = pt(ang, R - 0.15);
    const len = Math.hypot(tx, tz);
    const yaw = Math.atan2(-tz, tx);
    m.within(frame, tx * 0.5, 0, tz * 0.5, yaw);
    for (const ly of levels) {
      m.box(0, ly, 0, len, 0.28, 0.26, GATE_FRAME, false);
    }
  }
  // Leading-edge walkway bridge from pintle to centreline tip so the top reads as a real lock footbridge.
  {
    const [tx, tz] = pt(0.03, R);
    const len = Math.hypot(tx, tz);
    const yaw = Math.atan2(-tz, tx);
    m.within(frame, tx * 0.5, 0, tz * 0.5, yaw);
    m.box(0, yTop + 0.08, 0, len, 0.14, 0.95, GATE_WALK, false);
    if (!low) {
      m.box(0, yTop + 1.04, 0.42, len, 0.07, 0.07, RAIL_YELLOW, false);
      m.box(0, yTop + 1.04, -0.42, len, 0.07, 0.07, RAIL_YELLOW, false);
    }
  }
}

/** Build a standalone BufferGeometry for one animated SE sector gate leaf (centred on its vertical pintle). */
export function buildSectorGateLeafGeometry(
  side: 1 | -1,
  seaLevel: number,
  exag: number,
  low: boolean,
): THREE.BufferGeometry {
  const m = new Mesher();
  const yBot = seaLevel - 1.6;
  const yTop = liftHeight(CANSO_LOCK.lockCopingRaw, seaLevel, exag) + 0.12;
  const id = new THREE.Matrix4();
  addSectorGateLeaf(m, id, side, yBot, yTop, low);
  const geo = m.geometry();
  geo.computeBoundingSphere();
  return geo;
}

/** Pintle pivot world coordinates (x, z) for a sector gate leaf at `gateS` on `side` (`+1` NE, `-1` SW). */
export function sectorGatePintleWorld(
  gateS: number,
  side: 1 | -1,
  village: readonly [number, number],
): { x: number; z: number } {
  const [e, n] = canalToMap(gateS + CANSO_LOCK.gatePintleDeltaS, side * CANSO_LOCK.gatePintleT);
  return { x: e - village[0], z: village[1] - n };
}

/**
 * Append the complete Canso Canal concrete walls, lock chamber, gate recesses, closed NW sector gates,
 * approach mooring walls, chamfered pier heads, boom piers and lock bollards into `CausewayFixtures`'s single mesh
 * (0 extra draw calls, 0 textures).
 */
export function buildCanalLockGeometry(
  m: Mesher,
  village: readonly [number, number],
  seaLevel: number,
  exag: number,
  low: boolean,
  includeSeGates = true,
): void {
  const L = CANSO_LOCK;
  const [ve, vn] = village;
  const cx = L.originE - ve, cz = vn - L.originN;
  const yaw = canalYaw();
  m.at(cx, 0, cz, yaw);
  const frame = m.frame;

  const yBot = seaLevel - L.wallSubmerge;
  const yWet = seaLevel + 0.52;
  const yLock = liftHeight(L.lockCopingRaw, seaLevel, exag);
  const yNeSouth = liftHeight(L.neSouthCopingRaw, seaLevel, exag);
  const nw1 = L.nwGateS + L.recessHalfS;
  const se0 = L.seGateS - L.recessHalfS;

  // 1. All SW & NE concrete canal walls, gate recesses, and pier headwalls from the shared segment table.
  for (const seg of CANAL_WALL_SEGMENTS) {
    addWallSegment(m, frame, seg, yBot, yWet, seaLevel, exag, low);
  }
  // 2. Concrete pintle quoin buttresses and gate-machinery housings at all four recesses.
  for (const gateS of [L.nwGateS, L.seGateS]) {
    for (const side of [-1, 1] as const) {
      addGateRecessFixtures(m, frame, gateS, side, yBot, yLock);
    }
  }

  // 3. Closed NW steel sector gates (plus static closed SE gates when animated Canal is absent, e.g. pointtupper).
  const staticGates = includeSeGates ? [L.nwGateS, L.seGateS] : [L.nwGateS];
  for (const gateS of staticGates) {
    for (const side of [-1, 1] as const) {
      const pintleS = gateS + L.gatePintleDeltaS;
      const pintleT = side * L.gatePintleT;
      m.within(frame, pintleS, 0, -pintleT, 0);
      addSectorGateLeaf(m, m.frame, side, seaLevel - 1.6, yLock + 0.12, low);
    }
  }

  // 4. Mooring bollards & rub timbers along the lock chamber (every 28 m on desktop, 56 m on LOW).
  const bollardStep = low ? 56 : 28;
  for (let s = -168; s <= 56; s += bollardStep) {
    for (const side of [-1, 1] as const) {
      const bz = -side * (L.halfWidth + 1.05);
      m.within(frame, s, yLock, bz, 0);
      m.cyl(0, 0.28, 0, 0.24, 0.56, BOLLARD_IRON, 'y', low ? 5 : 6);
      m.cyl(0, 0.58, 0, 0.30, 0.08, BOLLARD_CAP, 'y', low ? 5 : 6);
    }
  }
  if (!low) {
    // Horizontal timber/rubber marine rub-fender strips along both lock chamber walls just above waterline.
    for (const side of [-1, 1] as const) {
      const fz = -side * (L.halfWidth - 0.10);
      m.within(frame, (nw1 + se0) * 0.5, 0, fz, 0);
      m.box(0, yLock - 0.85, 0, se0 - nw1 - 1.0, 0.26, 0.20, TIMBER_RUB, false);
      m.box(0, yWet + 0.65, 0, se0 - nw1 - 1.0, 0.26, 0.20, TIMBER_RUB, false);
    }
  }

  // 5. SE mooring dolphins / boom piers along NS NSTDB STBP60 points (concrete cylinders seated in water).
  const pierH = yNeSouth - yBot;
  const pierSeg = low ? 5 : 8;
  for (const [pe, pn] of CANSO_BOOM_PIERS) {
    m.at(pe - ve, 0, vn - pn, 0);
    m.cyl(0, yBot + pierH * 0.5, 0, 1.9, pierH, CONCRETE_WALL, 'y', pierSeg);
    m.cyl(0, yNeSouth - 0.12, 0, 2.05, 0.24, CONCRETE_TOP, 'y', pierSeg);
  }
}

/** World-space collision solids for the four Canso Canal gate machinery housings (clear of Highway 104 & canal). */
export function canalLockSolids(village: readonly [number, number]): Solid[] {
  const L = CANSO_LOCK;
  const [ve, vn] = village;
  const heading = Math.atan2(L.ue, L.un);
  const out: Solid[] = [];
  for (const gateS of [L.nwGateS, L.seGateS]) {
    for (const side of [-1, 1] as const) {
      const [e, n] = canalToMap(gateS - 2.25, side * (L.recessOuterT + 2.2));
      out.push({ x: e - ve, z: vn - n, half: 1.8, halfWidth: 1.3, heading });
    }
  }
  return out;
}

/** Key EPSG:2961 anchor points for CausewayFixtures distance culling. */
export function canalLockCullPoints(): readonly (readonly [number, number])[] {
  const L = CANSO_LOCK;
  return [
    canalToMap(L.neMinS, 20),
    canalToMap(L.nwGateS, 0),
    canalToMap(-55, 0),
    canalToMap(L.seGateS, 0),
    canalToMap(L.neMaxS, 12),
  ];
}
