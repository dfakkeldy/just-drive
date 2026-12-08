import * as THREE from 'three';
import type { Building } from './buildings';
import type { Solid } from './parked';
import type { Site, SiteSurface } from './terrain';
import { Mesher, type RGB } from './yard-kit';

/**
 * Canso Canal and tidal lock geometry at Port Hastings (EPSG:2961, metres).
 *
 * Public sources:
 * - Dimensions: Strait Area Museum / Transport Canada / Wikipedia ("Canso Canal"): single Seawaymax tidal lock,
 *   800 ft (243.8 m) gate-to-gate length, 80 ft (24.4 m) clear width, concrete walls, two pairs of steel sector gates.
 * - Alignment, wall extents and gate recesses: Province of Nova Scotia 1:10k NSTDB Structures
 *   (retaining walls OBJECTID 2556-2560, boom piers OBJECTID 2987-2993) and NRCan 1 m HRDEM DTM.
 * - Look and materials (look-only, zero pixels copied): 5 Dec 2026 causeway drive footage and public canal photos.
 */
export const CANSO_LOCK = Object.freeze({
  /** Lock centreline anchor near mid-lock (EPSG:2961, fitted to the 1 m NRCan DTM walls). */
  originE: 623573.983,
  originN: 5056202.730,
  /** Unit vector SE along the canal (+s, bearing 131.126 deg). */
  ue: 0.753265,
  un: -0.657717,
  /** Unit vector NE across the canal (+t, Port Hastings side; -t is Causeway / SW side). */
  ne: 0.657717,
  nn: 0.753265,
  /** Clear canal and lock chamber half-width: 12.2 m (24.4 m / 80 ft full width). */
  halfWidth: 12.2,
  /** Sector gate recess centres along +s (distance between centres 265 m; clear chamber between recesses 249 m). */
  nwGateS: -189.0,
  seGateS: 76.0,
  /** Half-length of each sector gate recess mouth along s (recess spans sGate ± 9.0 m). */
  recessHalfS: 9.0,
  /** Outer recess wall offset from centreline (|t| = 26.4 m, matching the 1 m DTM and clearing the 12.9 m open gate). */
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
  /** Wall depth below sea level so vertical concrete faces never expose an underside gap. */
  wallSubmerge: 2.4,
  /** Carved channel floor height (raw metres, strictly below SEA_LEVEL = -0.2 m). */
  channelFloorRaw: -1.5,
  /** Sector gate leaf radius (metres from pintle pivot to curved steel skin face). */
  gateRadius: 12.9,
  /** Pintle offset from gateS along s (metres) and from canal centreline along |t| (metres). */
  gatePintleDeltaS: -7.8,
  gatePintleT: 12.8,
  /** Sector arc span (radians, ~87 deg) so closed leaves seal both centreline and concrete wall cleanly. */
  gateArcSpan: 1.518,
  /** Open swing angle (radians, ~87 deg) that tucks each sector gate leaf completely inside its concrete recess. */
  gateOpenAngle: 1.518,
});

/** Surveyed SE boom pier / mooring dolphin coordinates (NS NSTDB STBP60 OBJECTID 2987-2991, EPSG:2961). */
export const CANSO_BOOM_PIERS: readonly (readonly [number, number])[] = [
  [623809.71, 5056042.74],
  [623831.81, 5056040.14],
  [623850.91, 5056032.44],
  [623870.11, 5056023.84],
  [623891.31, 5056015.24],
];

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
 * Identify false LiDAR / second-pass building detections sitting inside the Canso Canal cut
 * (overhead transmission wires and closed SE sector gates: ids 438 & 1054 in cansocauseway,
 * 2665 & 3017 in pointtupper). Never matches real OSM or provincial polygon buildings.
 */
export function isBogusCanalLockBuilding(
  b: Pick<Building, 'x' | 'y' | 'ground'> & { readonly source?: string },
): boolean {
  const { s, t } = canalProject(b.x, b.y);
  if (s < CANSO_LOCK.swMinS - 12 || s > CANSO_LOCK.swMaxS + 15 || Math.abs(t) > 32) return false;
  if (b.source === 'lidar' || b.source === 'second_pass') return true;
  return b.source === undefined && b.ground < 1.5 && Math.abs(t) <= 24;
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

/** Flat concrete coping raw height (metres above CGVD2013) along each wall side. */
export function canalCopingRaw(s: number, side: 1 | -1): number {
  const L = CANSO_LOCK;
  if (side < 0) {
    return L.lockCopingRaw + (L.swSouthCopingRaw - L.lockCopingRaw) * smooth(85, 89, s);
  }
  if (s < L.neFlareStartS) {
    return L.lockCopingRaw + (L.neNorthFlareCopingRaw - L.lockCopingRaw) * smooth(L.neFlareStartS, L.neFlareStartS - 18, s);
  }
  return L.lockCopingRaw + (L.neSouthCopingRaw - L.lockCopingRaw) * smooth(177, 182, s);
}

/** Concrete coping deck width (metres behind inner wall face) for each side and station along s. */
export function canalDeckWidth(s: number, side: 1 | -1): number {
  const L = CANSO_LOCK;
  const inRecess = Math.abs(s - L.nwGateS) < L.recessHalfS + 0.5 || Math.abs(s - L.seGateS) < L.recessHalfS + 0.5;
  if (inRecess) return L.recessDeckWidth;
  if (side > 0) {
    // Narrow the NE coping deck cleanly past the Swing Bridge east abutment (t = +19 m) so Highway 104 embankment stays untouched.
    if (s >= 136 && s <= 186) return L.bridgeEastDeckWidth;
    if (s < -230 || s > 186) return L.approachDeckWidth;
  }
  return L.lockDeckWidth;
}

function liftHeight(raw: number, seaLevel: number, exag: number): number {
  return raw > seaLevel ? seaLevel + (raw - seaLevel) * exag : raw;
}

/**
 * Runtime terrain shaping site for the Canso Canal & Lock (`cansocauseway` and `pointtupper`).
 *
 * Eliminates diagonal heightfield saw-tooth earth wedges at every LOD (L5-L8, phone LOW & desktop)
 * by carving the canal channel and the first 2.6 m beneath each vertical concrete wall below sea level,
 * ramping smoothly underneath the solid concrete coping decks, and keeping flat level land behind the walls
 * while preserving Highway 104, Railroad and every real NE/SW building footprint untouched.
 */
export class CanalLockSite implements Site {
  readonly roadField = false as const;
  readonly box: [number, number, number, number];
  private readonly ve: number;
  private readonly vn: number;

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
      canalToMap(CANSO_LOCK.neMinS - 20, -72),
      canalToMap(CANSO_LOCK.neMinS - 20, 75),
      canalToMap(CANSO_LOCK.neMaxS + 25, -72),
      canalToMap(CANSO_LOCK.neMaxS + 25, 75),
    ];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [e, n] of corners) {
      const x = e - this.ve, z = this.vn - n;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    this.box = [x0, z0, x1, z1];
  }

  private wallRangeMask(s: number, side: 1 | -1): number {
    const L = CANSO_LOCK;
    const sMin = side < 0 ? L.swMinS : L.neMinS;
    const sMax = side < 0 ? L.swMaxS : L.neMaxS;
    return smooth(sMin - 3, sMin + 1, s) * (1 - smooth(sMax - 1, sMax + 3, s));
  }

  /** Shape canal water below sea level, hide the slope under the solid concrete coping, and flatten behind the walls. */
  height(x: number, z: number, surveyed: number): number {
    const e = x + this.ve, n = this.vn - z;
    const { s, t } = canalProject(e, n);
    const L = CANSO_LOCK;
    if (s < L.neMinS - 14 || s > L.neMaxS + 16) return surveyed;

    const side: 1 | -1 = t >= 0 ? 1 : -1;
    const absT = Math.abs(t);
    const inner = canalWallInnerT(s, side);
    const d = absT - inner; // < 0 in water, >= 0 behind inner concrete wall face

    // 1. Inside the open water channel (and up to 2.6 m beneath each concrete wall so coarse LOD triangles never poke into water).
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

    const deckW = canalDeckWidth(s, side);
    // Keep the ramp strictly underneath the solid concrete deck (never protruding past d = 0 or above coping).
    const under = side > 0 && s >= 134 && s <= 188 ? 1.8 : 2.6;
    const rampEnd = Math.max(under + 1.2, deckW - 1.1);
    const coping = canalCopingRaw(s, side);

    if (d <= under) {
      // Pure water or buried under the inner concrete wall.
      const w = sideMask;
      return surveyed + (L.channelFloorRaw - surveyed) * w;
    }

    // Outside Highway 104 / Railroad east abutment zone (s in 140..192, t > 16.4), protect the road embankment completely.
    const bridgeEastGuard = side > 0 ? smooth(134, 144, s) * (1 - smooth(182, 192, s)) : 0;
    const flatOuter = bridgeEastGuard > 0.5 ? deckW + 0.3 : deckW + 4.8;
    const blendOuter = bridgeEastGuard > 0.5 ? deckW + 1.2 : deckW + 10.5;
    if (d >= blendOuter) return surveyed;

    // Keep real NE buildings (starting at t = +26.1 m) and SW roads/towers untouched by capping outer reach on NE lock bank.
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
    // Fade smoothly at the north and south ends of the concrete walls into natural shore.
    return surveyed + (target - surveyed) * weight;
  }

  surface(_x: number, _z: number): SiteSurface | null {
    return null;
  }

  /** Clear stray LiDAR DSM trees/canopy across the canal channel, concrete walls, gate recesses and flat aprons. */
  clearCanopy(x: number, z: number): boolean {
    return this.excludesCanopy(x + this.ve, this.vn - z);
  }

  readonly excludesCanopy = (east: number, north: number): boolean => {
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

  /** Exact drivable height on top of the flat concrete lock coping aprons. */
  deckHeight(x: number, z: number): number | null {
    const e = x + this.ve, n = this.vn - z;
    const { s, t } = canalProject(e, n);
    const L = CANSO_LOCK;
    const side: 1 | -1 = t >= 0 ? 1 : -1;
    const sMin = side < 0 ? L.swMinS : L.neMinS;
    const sMax = side < 0 ? L.swMaxS : L.neMaxS;
    if (s < sMin || s > sMax) return null;
    const inner = canalWallInnerT(s, side);
    const deckW = canalDeckWidth(s, side);
    const d = Math.abs(t) - inner;
    if (d < 0 || d > deckW) return null;
    return liftHeight(canalCopingRaw(s, side), this.seaLevel, this.exag);
  }
}

/** Add a straight concrete wall segment (split into ~24 m poured-concrete monoliths) in canal-local coords (x = s, z = -t). */
function addWallSegment(
  m: Mesher,
  frame: THREE.Matrix4,
  s0: number,
  t0: number,
  s1: number,
  t1: number,
  side: 1 | -1,
  deckW: number,
  yBot: number,
  yWet: number,
  yTop: number,
  low: boolean,
): void {
  const ds = s1 - s0, dt = t1 - t0, totalLen = Math.hypot(ds, dt);
  if (totalLen < 0.1) return;
  const panels = Math.max(1, Math.round(totalLen / (low ? 48 : 36)));
  const yaw = Math.atan2(dt, ds);
  const outSign = -side; // +1 for SW (+z), -1 for NE (-z)
  const cz = outSign * (deckW * 0.5);
  const wetH = Math.max(0.2, yWet - yBot);
  const capThick = 0.24;
  const wallH = Math.max(0.2, (yTop - capThick) - yWet);
  const capW = deckW + 0.08;
  const capZ = outSign * (capW * 0.5 - 0.08);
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
  // 4. Crisp outer apron edge curb on desktop (one bar for the whole segment) so cement-to-grass reads cleanly.
  if (!low && deckW >= 4.0) {
    m.within(frame, (s0 + s1) * 0.5, 0, -(t0 + t1) * 0.5, yaw);
    m.box(0, yTop + 0.05, outSign * (deckW - 0.18), totalLen + 0.02, 0.10, 0.32, CONCRETE_CURB, true);
  }
}

/** Add a concrete sector-gate recess pocket around `gateS` on `side` (`+1` NE, `-1` SW). */
function addGateRecess(
  m: Mesher,
  frame: THREE.Matrix4,
  gateS: number,
  side: 1 | -1,
  yBot: number,
  yWet: number,
  yTop: number,
  low: boolean,
): void {
  const L = CANSO_LOCK;
  const s0 = gateS - L.recessHalfS;
  const s1 = gateS + L.recessHalfS;
  const sBack0 = gateS - 8.0;
  const sBack1 = gateS + 3.5;
  const tIn = L.halfWidth * side;
  const tOut = L.recessOuterT * side;
  const deckW = L.recessDeckWidth;
  // Asymmetric quarter-circle concrete recess: tight radial backwall behind the pintle, wide outer pocket, angled SE return.
  addWallSegment(m, frame, s0, tIn, sBack0, tOut, side, deckW, yBot, yWet, yTop, low);
  addWallSegment(m, frame, sBack0, tOut, sBack1, tOut, side, deckW, yBot, yWet, yTop, low);
  addWallSegment(m, frame, sBack1, tOut, s1, tIn, side, deckW, yBot, yWet, yTop, low);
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
  // When closed, the leaf spans from pintle at t = side * (halfWidth + 0.6) toward t = 0 (z = 0).
  // Direction from pintle toward centreline is dirZ = side (for NE side=+1, pintle is at z=-12.8 so centreline is +z;
  // for SW side=-1, pintle is at z=+12.8 so centreline is -z!).
  const dirZ = side;
  // Sector arc spans [0, gateArcSpan] (~87 deg):
  // - Closed (open = 0): a=0 meets the opposite leaf at the canal centreline (t = 0) and a=87 deg seals flush at |t| = 12.2 m.
  // - Open (open = 1, rotated by side * gateOpenAngle): a shifts to [87, 174 deg], tucking cleanly inside the |t| <= 26.4 m recess.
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
  // Pintle sits just behind the wall corner at |t| = gatePintleT (12.8 m), s = gateS + gatePintleDeltaS (-4.8 m).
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
  const ySwSouth = liftHeight(L.swSouthCopingRaw, seaLevel, exag);
  const yNeSouth = liftHeight(L.neSouthCopingRaw, seaLevel, exag);
  const yNeFlare = liftHeight(L.neNorthFlareCopingRaw, seaLevel, exag);

  const nw0 = L.nwGateS - L.recessHalfS; // -197
  const nw1 = L.nwGateS + L.recessHalfS; // -181
  const se0 = L.seGateS - L.recessHalfS; // +68
  const se1 = L.seGateS + L.recessHalfS; // +84

  // 1. SW concrete canal & lock walls (t = -12.2 m): NW forebay, NW recess, lock chamber, SE recess, SE bridge & exit wall.
  addWallSegment(m, frame, L.swMinS, -L.halfWidth, nw0, -L.halfWidth, -1, L.lockDeckWidth, yBot, yWet, yLock, low);
  addGateRecess(m, frame, L.nwGateS, -1, yBot, yWet, yLock, low);
  addWallSegment(m, frame, nw1, -L.halfWidth, se0, -L.halfWidth, -1, L.lockDeckWidth, yBot, yWet, yLock, low);
  addGateRecess(m, frame, L.seGateS, -1, yBot, yWet, yLock, low);
  addWallSegment(m, frame, se1, -L.halfWidth, 88, -L.halfWidth, -1, L.lockDeckWidth, yBot, yWet, yLock, low);
  addWallSegment(m, frame, 88, -L.halfWidth, L.swMaxS, -L.halfWidth, -1, L.lockDeckWidth, yBot, yWet, ySwSouth, low);

  // SW NW & SE end concrete return headwalls (closing the pier tips cleanly into St. Georges Bay and Strait of Canso).
  addWallSegment(m, frame, L.swMinS, -L.halfWidth - L.lockDeckWidth, L.swMinS, -L.halfWidth, -1, 3.2, yBot, yWet, yLock, low);
  addWallSegment(m, frame, L.swMaxS, -L.halfWidth, L.swMaxS, -L.halfWidth - L.lockDeckWidth, -1, 3.4, yBot, yWet, ySwSouth, low);

  // 2. NE concrete canal & lock walls (t = +12.2 m): NW flared mooring wall, NW forebay, NW recess, lock chamber, SE recess, bridge wall, SE exit wall.
  const flareEndT = canalWallInnerT(L.neMinS, 1);
  addWallSegment(m, frame, L.neMinS, flareEndT, L.neFlareStartS, L.halfWidth, 1, L.approachDeckWidth, yBot, yWet, yNeFlare, low);
  addWallSegment(m, frame, L.neFlareStartS, L.halfWidth, nw0, L.halfWidth, 1, L.approachDeckWidth, yBot, yWet, yLock, low);
  addGateRecess(m, frame, L.nwGateS, 1, yBot, yWet, yLock, low);
  addWallSegment(m, frame, nw1, L.halfWidth, se0, L.halfWidth, 1, L.lockDeckWidth, yBot, yWet, yLock, low);
  addGateRecess(m, frame, L.seGateS, 1, yBot, yWet, yLock, low);
  addWallSegment(m, frame, se1, L.halfWidth, 136, L.halfWidth, 1, L.lockDeckWidth, yBot, yWet, yLock, low);
  // Narrower NE wall past the Swing Bridge east abutment (keeps Highway 104 embankment untouched).
  addWallSegment(m, frame, 136, L.halfWidth, 180, L.halfWidth, 1, L.bridgeEastDeckWidth, yBot, yWet, yLock, low);
  addWallSegment(m, frame, 180, L.halfWidth, L.neMaxS, L.halfWidth, 1, L.approachDeckWidth, yBot, yWet, yNeSouth, low);
  // NE SE-end return headwall.
  addWallSegment(m, frame, L.neMaxS, L.halfWidth + L.approachDeckWidth, L.neMaxS, L.halfWidth, 1, 3.2, yBot, yWet, yNeSouth, low);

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

  // 4. Mooring bollards & rub timbers along the 244 m lock chamber (every 28 m on desktop, 56 m on LOW).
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
