import * as THREE from 'three';
import { untoned } from './finish-shaders';
import {
  FUTURE_PH,
  compileKeptFutureRoads,
  futureBridgeDeckHeight,
  futureExcludesProp,
  futureExcludesTree,
  futureGroundHeight,
  futureRoadSurface,
  futureSolids,
  futureSwingSignalLamp,
  hwy104HalfWidthAt,
  hwy105HalfWidthAt,
  offsetPolyline,
  overpassDeckRawAt,
  overpassLocal,
  rawToWorldY,
  type FutureSignSpec,
  type Pt2,
} from './port-hastings-future-rules';
import type { ContactBody, Pushable } from './parked';
import type { Road } from './roads';
import { resolveHeightSolid, type HeightSolid, type StuntBody } from './stunt-solids';
import type { Site, SiteSurface, Terrain } from './terrain';
import type { Lamp } from './traffic-signal-rules';
import type { VehicleSpec } from './vehicle-spec';
import { Mesher, SignAtlas, letters, type RGB } from './yard-kit';

const rgb = (hex: number): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// Linear vertex albedo calibrated for MeshLambertMaterial to match TERRAIN_FRAG road asphalt under sunlit HemisphereLight.
const ASPHALT_DECK: RGB = [0.161, 0.135, 0.112];
const CONCRETE = rgb(0xb8b5ab);
const CONCRETE_DARK = rgb(0x8e8c84);
const CONCRETE_APRON = rgb(0xa89f92);
const STEEL_GIRDER = rgb(0x4b5862);
const POLE_STEEL = rgb(0x879096);
const HOUSING = rgb(0x232624);
const GRASS_ISLAND = rgb(0x4d6c3a);
const GRASS_CROWN = rgb(0x577941);
const PAINT_WHITE = rgb(0xf0efe8);
const PAINT_YELLOW = rgb(0xe8bd2a);
const STRIPE_RED = rgb(0xd42c24);
const STAKE_WOOD = rgb(0x9a754b);
const STAKE_ORANGE = rgb(0xe86c22);
const SIGN_BACK = rgb(0x7c8284);

const LAMP_NAMES: readonly Lamp[] = ['red', 'amber', 'green'];
const LAMP_COLOURS = [0xff3020, 0xffb820, 0x28ff70] as const;
const LAMP_OFF = 0x0a0d0a;

interface SignalLampHead {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/** Five representative points spanning the full E-W / N-S interchange footprint for fine terrain settling. */
const SETTLE_PROBES: readonly Pt2[] = [
  [623873.3, 5056142.1], // West Hwy 104 2-lane storage
  [624266.7, 5056101.5], // Modern roundabout center
  [624414.0, 5055967.0], // Trunk 4 overpass center
  [624432.0, 5055919.0], // Trunk 4 south swing-bridge signal
  [624631.0, 5056046.5], // Hwy 105 east swing-bridge signal
];

/** Draw a ground-hugging ribbon quad strip along an EPSG:2961 polyline, subdividing long spans so curves and dashes hug hills. */
function addRibbon(
  m: Mesher,
  pts: readonly Pt2[],
  halfW: number,
  lift: number,
  color: RGB,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
  dashed = false,
  dashLen = 3.5,
  gapLen = 4.5,
): void {
  const [ve, vn] = village;
  const period = dashLen + gapLen;
  let accum = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a0, b0] = pts[i - 1], [a1, b1] = pts[i];
    const de = a1 - a0, dn = b1 - b0, segLen = Math.hypot(de, dn);
    if (segLen < 1e-4) continue;
    const ne = -dn / segLen, nn = de / segLen;
    const subCount = Math.max(1, Math.ceil(segLen / 2.0));
    for (let s = 0; s < subCount; s++) {
      const f0 = s / subCount, f1 = (s + 1) / subCount;
      const subLen = segLen / subCount;
      const draw = !dashed || ((accum + subLen * 0.5) % period) < dashLen;
      accum += subLen;
      if (!draw) continue;
      const e0 = a0 + de * f0, n0 = b0 + dn * f0;
      const e1 = a0 + de * f1, n1 = b0 + dn * f1;
      const e0l = e0 + ne * halfW, n0l = n0 + nn * halfW;
      const e0r = e0 - ne * halfW, n0r = n0 - nn * halfW;
      const e1l = e1 + ne * halfW, n1l = n1 + nn * halfW;
      const e1r = e1 - ne * halfW, n1r = n1 - nn * halfW;
      const y0l = groundY(e0l, n0l) + lift;
      const y0r = groundY(e0r, n0r) + lift;
      const y1l = groundY(e1l, n1l) + lift;
      const y1r = groundY(e1r, n1r) + lift;
      m.at(0, 0, 0);
      m.quad([
        [e0l - ve, y0l, vn - n0l],
        [e0r - ve, y0r, vn - n0r],
        [e1r - ve, y1r, vn - n1r],
        [e1l - ve, y1l, vn - n1l],
      ], color);
    }
  }
}

/** Draw a ground-hugging ribbon quad strip along an EPSG:2961 polyline with per-vertex lateral offset `offsetAt(t)`. */
function addVariableRibbon(
  m: Mesher,
  pts: readonly Pt2[],
  offsetAt: (t: number) => number,
  halfW: number,
  lift: number,
  color: RGB,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
  dashed = false,
  dashLen = 3.5,
  gapLen = 4.5,
): void {
  const nPts = pts.length;
  if (nPts < 2) return;
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < nPts; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum.push(total);
  }
  const denom = total || 1;
  const shifted: Pt2[] = [];
  for (let i = 0; i < nPts; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(nPts - 1, i + 1)];
    const de = next[0] - prev[0];
    const dn = next[1] - prev[1];
    const len = Math.hypot(de, dn) || 1;
    const t = cum[i] / denom;
    const off = offsetAt(t);
    shifted.push([pts[i][0] + (-dn / len) * off, pts[i][1] + (de / len) * off]);
  }
  addRibbon(m, shifted, halfW, lift, color, village, groundY, dashed, dashLen, gapLen);
}

/** Paint a ground-hugging directional white pavement arrow at (e, n) pointing along `bearingRad` (CW from N). */
function addPavementArrow(
  m: Mesher,
  e: number,
  n: number,
  bearingRad: number,
  lift: number,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
): void {
  const [ve, vn] = village;
  const fwdE = Math.sin(bearingRad), fwdN = Math.cos(bearingRad);
  const rightE = Math.cos(bearingRad), rightN = -Math.sin(bearingRad);
  const pt = (r: number, f: number): [number, number, number] => {
    const pe = e + rightE * r + fwdE * f;
    const pn = n + rightN * r + fwdN * f;
    return [pe - ve, groundY(pe, pn) + lift, vn - pn];
  };
  m.at(0, 0, 0);
  // Shaft (+Y upward winding)
  m.quad([pt(-0.18, -1.8), pt(0.18, -1.8), pt(0.18, 0.4), pt(-0.18, 0.4)], PAINT_WHITE);
  // Arrowhead (+Y upward winding)
  const tip = pt(0, 2.0), left = pt(-0.68, 0.25), right = pt(0.68, 0.25);
  m.tri(tip[0], tip[1], tip[2], left[0], left[1], left[2], right[0], right[1], right[2], PAINT_WHITE);
}

/** Paint a ground-hugging left-turn pavement arrow at (e, n) entering along `bearingRad` and turning left (-right). */
function addLeftTurnArrow(
  m: Mesher,
  e: number,
  n: number,
  bearingRad: number,
  lift: number,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
): void {
  const [ve, vn] = village;
  const fwdE = Math.sin(bearingRad), fwdN = Math.cos(bearingRad);
  const rightE = Math.cos(bearingRad), rightN = -Math.sin(bearingRad);
  const pt = (r: number, f: number): [number, number, number] => {
    const pe = e + rightE * r + fwdE * f;
    const pn = n + rightN * r + fwdN * f;
    return [pe - ve, groundY(pe, pn) + lift, vn - pn];
  };
  m.at(0, 0, 0);
  // Elongated MUTCD-proportioned left-turn arrow so it reads clearly under low driver's-seat foreshortening (+Y upward winding)
  m.quad([pt(0.18, -2.0), pt(0.56, -2.0), pt(0.56, 0.55), pt(0.18, 0.55)], PAINT_WHITE);
  m.quad([pt(0.18, 0.55), pt(0.56, 0.55), pt(-0.35, 1.45), pt(-0.55, 0.90)], PAINT_WHITE);
  const tip = pt(-1.35, 1.35), bot = pt(-0.30, 0.05), top = pt(-0.35, 2.35);
  m.tri(tip[0], tip[1], tip[2], bot[0], bot[1], bot[2], top[0], top[1], top[2], PAINT_WHITE);
}

/** Paint a ground-hugging row of standard roundabout shark-tooth yield triangles across an entry lane. */
function addYieldLine(
  m: Mesher,
  e: number,
  n: number,
  bearingRad: number,
  width: number,
  lift: number,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
): void {
  const [ve, vn] = village;
  const fwdE = Math.sin(bearingRad), fwdN = Math.cos(bearingRad);
  const rightE = Math.cos(bearingRad), rightN = -Math.sin(bearingRad);
  const pt = (r: number, f: number): [number, number, number] => {
    const pe = e + rightE * r + fwdE * f;
    const pn = n + rightN * r + fwdN * f;
    return [pe - ve, groundY(pe, pn) + lift, vn - pn];
  };
  m.at(0, 0, 0);
  const count = Math.max(3, Math.floor(width / 0.85));
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const cx = -width * 0.5 + (i + 0.5) * step;
    // Tip points toward approaching traffic (backward along -fwd)
    const tip = pt(cx, -0.75), rPt = pt(cx + 0.30, 0.25), lPt = pt(cx - 0.30, 0.25);
    m.tri(tip[0], tip[1], tip[2], rPt[0], rPt[1], rPt[2], lPt[0], lPt[1], lPt[2], PAINT_WHITE);
  }
}

/** Paint a ground-hugging zebra crosswalk across a roadway at (e, n) with bars aligned to `roadBearingRad`. */
function addCrosswalk(
  m: Mesher,
  e: number,
  n: number,
  roadBearingRad: number,
  width: number,
  lift: number,
  village: readonly [number, number],
  groundY: (e: number, n: number) => number,
): void {
  const [ve, vn] = village;
  const fwdE = Math.sin(roadBearingRad), fwdN = Math.cos(roadBearingRad);
  const rightE = Math.cos(roadBearingRad), rightN = -Math.sin(roadBearingRad);
  const pt = (r: number, f: number): [number, number, number] => {
    const pe = e + rightE * r + fwdE * f;
    const pn = n + rightN * r + fwdN * f;
    return [pe - ve, groundY(pe, pn) + lift, vn - pn];
  };
  m.at(0, 0, 0);
  const bars = Math.max(3, Math.floor(width / 1.0));
  const step = width / bars;
  for (let i = 0; i < bars; i++) {
    const cx = -width * 0.5 + (i + 0.5) * step;
    m.quad([
      pt(cx - 0.25, -1.25),
      pt(cx + 0.25, -1.25),
      pt(cx + 0.25, 1.25),
      pt(cx - 0.25, 1.25),
    ], PAINT_WHITE);
  }
}

/** Paint custom road sign artwork onto the shared SignAtlas. */
function paintSignCell(atlas: SignAtlas, sign: FutureSignSpec): { cell: [number, number, number, number]; w: number; h: number } {
  if (sign.kind === 'yield') {
    const { cell } = atlas.add(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#d42c24';
      g.beginPath();
      g.moveTo(w * 0.5, h * 0.94);
      g.lineTo(w * 0.06, h * 0.08);
      g.lineTo(w * 0.94, h * 0.08);
      g.closePath();
      g.fill();
      g.fillStyle = '#f5f5f0';
      g.beginPath();
      g.moveTo(w * 0.5, h * 0.72);
      g.lineTo(w * 0.22, h * 0.19);
      g.lineTo(w * 0.78, h * 0.19);
      g.closePath();
      g.fill();
      g.fillStyle = '#c82018';
      g.font = 'bold 20px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('YIELD', w * 0.5, h * 0.36);
    });
    return { cell, w: 0.96, h: 0.90 };
  }
  if (sign.kind === 'roundabout-ahead' || sign.kind === 'signal-ahead' || sign.kind === 'clearance') {
    const { cell } = atlas.add(160, 160, (g, w, h) => {
      letters(g, w, h, [...sign.lines], '#161614', '#efc11f', { border: '#161614' });
    });
    return { cell, w: sign.kind === 'clearance' ? 1.55 : 0.96, h: sign.kind === 'clearance' ? 0.95 : 0.96 };
  }
  if (sign.kind === 'chevron') {
    const { cell } = atlas.add(192, 96, (g, w, h) => {
      g.fillStyle = '#181a1c';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#f0efe8';
      g.lineWidth = 4;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#f0efe8';
      for (let i = 0; i < 3; i++) {
        const ox = 24 + i * 52;
        g.beginPath();
        g.moveTo(ox, 16);
        g.lineTo(ox + 22, 16);
        g.lineTo(ox + 44, h * 0.5);
        g.lineTo(ox + 22, h - 16);
        g.lineTo(ox, h - 16);
        g.lineTo(ox + 22, h * 0.5);
        g.closePath();
        g.fill();
      }
    });
    return { cell, w: 1.55, h: 0.72 };
  }
  if (sign.kind === 'closed') {
    const { cell } = atlas.add(256, 128, (g, w, h) => {
      letters(g, w, h, [...sign.lines], '#f8f8f5', '#c8241e', { border: '#f8f8f5', weights: [1.3, 1] });
    });
    return { cell, w: 1.85, h: 0.92 };
  }
  // Highway guide sign (Nova Scotia green with crisp white border & text)
  const { cell } = atlas.add(256, 144, (g, w, h) => {
    letters(g, w, h, [...sign.lines], '#f4f6f2', '#0b683b', { border: '#f4f6f2' });
  });
  return { cell, w: 2.55, h: 1.45 };
}

/**
 * Proposed Port Hastings Roundabout & Trunk 4 Overpass (NS Public Works Oct 2024 V2 concept).
 * Provides the Terrain Site (grading, road replacement, overpass deck contact), 3D bridge/roundabout/median/sidewalk/signage
 * geometry, live swing-bridge traffic signals synchronized to the Canso Canal, and height-aware vehicle collisions.
 */
export class PortHastingsFuture {
  readonly group = new THREE.Group();
  readonly site: Site;
  solids: HeightSolid[] = [];
  solidRevision = 0;
  readonly excludesTree = futureExcludesTree;
  readonly excludesProp = futureExcludesProp;
  private readonly probe: StuntBody = {
    x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0,
    spec: null as unknown as VehicleSpec,
  };

  private readonly village: readonly [number, number];
  private readonly exag: number;
  private readonly seaLevel: number;
  private readonly low: boolean;
  private readonly terrain: Terrain;

  private civilMesh: THREE.Mesh | null = null;
  private markingMesh: THREE.Mesh | null = null;
  private signMesh: THREE.Mesh | null = null;
  private readonly signAtlas: SignAtlas;
  private readonly signMat: THREE.MeshLambertMaterial;
  private readonly clearanceCell: { cell: [number, number, number, number]; w: number; h: number };
  private readonly signCells: readonly { cell: [number, number, number, number]; w: number; h: number }[];
  private lampMesh: THREE.InstancedMesh | null = null;
  private lampHeads: SignalLampHead[] = [];

  private readonly civilMat: THREE.MeshLambertMaterial;
  private readonly markingMat: THREE.MeshLambertMaterial;

  private lastRevision = -1;
  private readonly builtProbeLevels = new Int8Array(SETTLE_PROBES.length).fill(-1);
  private lastLamp: Lamp | null = null;
  private currentLamp: Lamp = 'green';
  private readonly colorTmp = new THREE.Color();

  constructor(
    village: readonly [number, number],
    terrain: Terrain,
    exag: number,
    seaLevel: number,
    low: boolean,
    bakedRoads: readonly Road[] = [],
  ) {
    this.village = village;
    this.terrain = terrain;
    this.exag = exag;
    this.seaLevel = seaLevel;
    this.low = low;
    this.group.name = 'Future Port Hastings interchange';
    const keptRoads = compileKeptFutureRoads(bakedRoads);

    const [e0, n0, e1, n1] = FUTURE_PH.boundsEN;
    const [ve, vn] = village;
    const box: [number, number, number, number] = [e0 - ve, vn - n1, e1 - ve, vn - n0];

    this.site = {
      box,
      height: (x, z, surveyed) => futureGroundHeight(x, z, surveyed, village),
      surface: (x, z, _ground, level): SiteSurface | null => futureRoadSurface(x, z, village, keptRoads, level),
      clearCanopy: (x, z) => futureExcludesTree(x + ve, vn - z),
      deckContactHeight: (x, z, referenceY) => futureBridgeDeckHeight(x, z, village, exag, seaLevel, referenceY),
      deckDriving: { kind: 1, halfWidth: FUTURE_PH.overpass.driveHalfWidth, road: true, roadKind: 1 },
    };

    this.civilMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.markingMat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Paint the shared SignAtlas once and reuse it across fine-terrain rebuilds.
    this.signAtlas = new SignAtlas(1024, 1024);
    const ov = FUTURE_PH.overpass;
    this.clearanceCell = paintSignCell(this.signAtlas, {
      id: 'bridge-clearance',
      e: ov.centerE,
      n: ov.centerN,
      bearingDeg: 0,
      kind: 'clearance',
      lines: ['CLEARANCE', '5.0 m'],
    });
    this.signCells = FUTURE_PH.signs.map(sign => paintSignCell(this.signAtlas, sign));
    this.signMat = new THREE.MeshLambertMaterial({ map: this.signAtlas.texture, alphaTest: 0.25 });

    this.rebuild();
  }

  /** Height-aware solid collision resolution (overpass parapets at deck height, abutments below, bypass median, barricade, poles). */
  resolveSolids(body: StuntBody): void {
    body.pitch ??= 0;
    body.roll ??= 0;
    for (let i = 0; i < this.solids.length; i++) {
      resolveHeightSolid(body, this.solids[i]);
    }
  }

  /** Placement and respawn height-aware clearance check (safe for pitch-less probes and Horse). */
  allowsBody(body: ContactBody): boolean {
    const p = this.probe;
    p.y = body.y;
    p.heading = body.heading;
    p.spec = body.spec;
    p.pitch = p.roll = p.vx = p.vz = p.speed = 0;
    for (let i = 0; i < this.solids.length; i++) {
      p.x = body.x;
      p.z = body.z;
      if (resolveHeightSolid(p, this.solids[i])) return false;
    }
    return true;
  }

  /** AreaContacts provider keeping revision, pitch-safe resolution, and placement checks in sync. */
  contactProvider() {
    return {
      revision: () => this.solidRevision,
      resolve: (body: Pushable & ContactBody) => this.resolveSolids(body as unknown as StuntBody),
      allows: (body: ContactBody) => this.allowsBody(body),
    };
  }

  private sampleGroundWorld(e: number, n: number, fallbackRaw: number): number {
    const x = e - this.village[0], z = this.village[1] - n;
    const h = this.terrain.heightAt(x, z);
    if (h !== null && Number.isFinite(h)) return h;
    return rawToWorldY(futureGroundHeight(x, z, fallbackRaw, this.village), this.exag, this.seaLevel);
  }

  /** Build or rebuild all 3D geometry and height-aware solids as fine terrain tiles around Port Hastings settle. */
  private rebuild(): void {
    const [ve, vn] = this.village;
    const civil = new Mesher();
    const marks = new Mesher();
    const signs = new Mesher();
    const groundY = (e: number, n: number, fb = 20.5) => this.sampleGroundWorld(e, n, fb);

    // ---- 1. HIGHWAY 105 OVERPASS BRIDGE OVER TRUNK 4 ----
    const ov = FUTURE_PH.overpass;
    const de = ov.eastAbut[0] - ov.westAbut[0];
    const dn = ov.eastAbut[1] - ov.westAbut[1];
    const uE = de / ov.length, uN = dn / ov.length;
    const vE = -uN, vN = uE;
    const bridgeYaw = -Math.atan2(uE, uN);
    const toBridgeWorld = (u: number, v: number, y: number): [number, number, number] => [
      ov.centerE + uE * u + vE * v - ve,
      y,
      vn - (ov.centerN + uN * u + vN * v),
    ];
    const deckY = (u: number) => rawToWorldY(overpassDeckRawAt(u), this.exag, this.seaLevel);
    const underY = rawToWorldY(ov.underpassRaw, this.exag, this.seaLevel);

    // Bridge deck asphalt surface + structural soffit + 5 steel I-girders + concrete parapets
    const segs = this.low ? 8 : 16;
    const uMin = -ov.contactHalfLength;
    const uMax = ov.contactHalfLength;
    const slabThick = 0.42;
    const girderDepth = ov.girderDepth;
    const hw = ov.halfWidth;
    const dhw = ov.driveHalfWidth;
    const pInner = ov.parapetInnerHalfWidth;

    for (let i = 0; i < segs; i++) {
      const u0 = uMin + ((uMax - uMin) * i) / segs;
      const u1 = uMin + ((uMax - uMin) * (i + 1)) / segs;
      const y0 = deckY(u0), y1 = deckY(u1);
      civil.at(0, 0, 0);
      // Top asphalt deck (reaches inner parapet wall at +-pInner so there is no gap at the 5 cm gutter)
      civil.quad([
        toBridgeWorld(u0, -pInner, y0),
        toBridgeWorld(u1, -pInner, y1),
        toBridgeWorld(u1, pInner, y1),
        toBridgeWorld(u0, pInner, y0),
      ], ASPHALT_DECK);
      // Concrete deck overhang & fascia on both N and S sides
      for (const s of [-1, 1] as const) {
        const outer = s * hw;
        const inner = s * pInner;
        // Side fascia vertical face (outward normal = s * L)
        const p0 = toBridgeWorld(u0, outer, y0);
        const p1 = toBridgeWorld(u1, outer, y1);
        const p2 = toBridgeWorld(u1, outer, y1 - slabThick);
        const p3 = toBridgeWorld(u0, outer, y0 - slabThick);
        civil.quad(s > 0 ? [p0, p1, p2, p3] : [p1, p0, p3, p2], CONCRETE);
        // Parapet Jersey barrier (top + outer face + inner face)
        const hPar = 1.05;
        const q0 = toBridgeWorld(u0, outer, y0 + hPar);
        const q1 = toBridgeWorld(u1, outer, y1 + hPar);
        const q2 = toBridgeWorld(u1, inner, y1 + hPar);
        const q3 = toBridgeWorld(u0, inner, y0 + hPar);
        const r0 = toBridgeWorld(u0, inner, y0);
        const r1 = toBridgeWorld(u1, inner, y1);
        // Parapet outer wall (outward normal = s * L)
        civil.quad(s > 0 ? [q0, q1, p1, p0] : [q1, q0, p0, p1], CONCRETE);
        // Parapet inner traffic-facing wall
        civil.quad(s > 0 ? [r0, r1, q2, q3] : [r1, r0, q3, q2], CONCRETE_DARK);
        // Parapet top cap
        civil.quad(s > 0 ? [q3, q2, q1, q0] : [q0, q1, q2, q3], CONCRETE);
      }
      // Deck underside soffit (visible when driving underneath on Trunk 4!)
      civil.quad([
        toBridgeWorld(u0, pInner, y0 - slabThick),
        toBridgeWorld(u1, pInner, y1 - slabThick),
        toBridgeWorld(u1, -pInner, y1 - slabThick),
        toBridgeWorld(u0, -pInner, y0 - slabThick),
      ], CONCRETE_DARK);

      // Bridge deck lane markings (4 lanes per NS plan: 2 WB + 2 EB, matching both approaches exactly)
      marks.at(0, 0, 0);
      const lift = 0.03;
      for (const yo of [-0.14, 0.14]) {
        marks.quad([
          toBridgeWorld(u0, yo - 0.08, y0 + lift),
          toBridgeWorld(u1, yo - 0.08, y1 + lift),
          toBridgeWorld(u1, yo + 0.08, y1 + lift),
          toBridgeWorld(u0, yo + 0.08, y0 + lift),
        ], PAINT_YELLOW);
      }
      for (const eo of [-dhw + 0.35, dhw - 0.35]) {
        marks.quad([
          toBridgeWorld(u0, eo - 0.09, y0 + lift),
          toBridgeWorld(u1, eo - 0.09, y1 + lift),
          toBridgeWorld(u1, eo + 0.09, y1 + lift),
          toBridgeWorld(u0, eo + 0.09, y0 + lift),
        ], PAINT_WHITE);
      }
      if (i % 2 === 0) {
        for (const lo of [-3.4, 3.4]) {
          marks.quad([
            toBridgeWorld(u0, lo - 0.08, y0 + lift),
            toBridgeWorld(u1, lo - 0.08, y1 + lift),
            toBridgeWorld(u1, lo + 0.08, y1 + lift),
            toBridgeWorld(u0, lo + 0.08, y0 + lift),
          ], PAINT_WHITE);
        }
      }
    }
    // Directional arrows at bridge midspan (2 WB on +v north half, 2 EB on -v south half, per NS plan)
    const bridgeEbBearing = Math.atan2(uE, uN);
    const bridgeWbBearing = bridgeEbBearing + Math.PI;
    const midDeckGroundY = (e: number, n: number) => deckY(overpassLocal(e, n).u);
    for (const vLane of [1.75, 5.0]) {
      addPavementArrow(marks, ov.centerE + vE * vLane, ov.centerN + vN * vLane, bridgeWbBearing, 0.035, this.village, midDeckGroundY);
      addPavementArrow(marks, ov.centerE - vE * vLane, ov.centerN - vN * vLane, bridgeEbBearing, 0.035, this.village, midDeckGroundY);
    }

    // Highway 105 approach markings (matching the 4-lane deck seamlessly on both approaches, then tapering to 2 lanes east of Old Victoria Rd)
    const hwy105 = FUTURE_PH.roads.find(r => r.id === 950005)!;
    const h105Pts = hwy105.pts;
    const h105N = h105Pts.length;
    const h105Cum: number[] = [0];
    for (let i = 1; i < h105N; i++) {
      h105Cum.push(h105Cum[i - 1] + Math.hypot(h105Pts[i][0] - h105Pts[i - 1][0], h105Pts[i][1] - h105Pts[i - 1][1]));
    }
    const h105Len = h105Cum[h105N - 1] || 1;
    const rbRef = FUTURE_PH.roundabout;
    const h105West: Pt2[] = [];
    const h105East: Pt2[] = [];
    const h105WestRbD: number[] = [];
    const h105EastT: number[] = [];
    for (let i = 0; i < h105N; i++) {
      const t = h105Cum[i] / h105Len;
      const { u } = overpassLocal(h105Pts[i][0], h105Pts[i][1]);
      const rbD = Math.hypot(h105Pts[i][0] - rbRef.e, h105Pts[i][1] - rbRef.n);
      if (rbD >= rbRef.outerRadius + 2.5 && u <= -ov.contactHalfLength + 0.5) {
        h105West.push(h105Pts[i]);
        h105WestRbD.push(rbD);
      } else if (u >= ov.contactHalfLength - 0.5) {
        h105East.push(h105Pts[i]);
        h105EastT.push(t);
      }
    }
    // Clamp exact join endpoints onto u = -contactHalfLength and u = +contactHalfLength so ribbons meet deck lines cleanly
    if (h105West.length >= 2) {
      const wEnd: Pt2 = [ov.centerE - uE * ov.contactHalfLength, ov.centerN - uN * ov.contactHalfLength];
      h105West[h105West.length - 1] = wEnd;
      const g105 = (e: number, n: number) => groundY(e, n, 22.0);
      // Double yellow centreline and 4-lane dividers start cleanly at splitter-105 far nose (rbD >= 49.5 m)
      const wYellowStart = Math.max(0, h105WestRbD.findIndex(d => d >= 49.5));
      const wYellow = h105West.slice(wYellowStart);
      addRibbon(marks, offsetPolyline(wYellow, -0.14), 0.08, 0.08, PAINT_YELLOW, this.village, g105);
      addRibbon(marks, offsetPolyline(wYellow, 0.14), 0.08, 0.08, PAINT_YELLOW, this.village, g105);
      // 4-lane dashed white dividers at +-3.4 m matching bridge deck
      addRibbon(marks, offsetPolyline(wYellow, 3.4), 0.08, 0.08, PAINT_WHITE, this.village, g105, true, 3.1, 3.1);
      addRibbon(marks, offsetPolyline(wYellow, -3.4), 0.08, 0.08, PAINT_WHITE, this.village, g105, true, 3.1, 3.1);
      // White outer edge lines at +-(dhw - 0.35) matching bridge deck
      addRibbon(marks, offsetPolyline(h105West, dhw - 0.35), 0.09, 0.08, PAINT_WHITE, this.village, g105);
      addRibbon(marks, offsetPolyline(h105West, -(dhw - 0.35)), 0.09, 0.08, PAINT_WHITE, this.village, g105);
      // Directional arrows on west approach (2 WB + 2 EB)
      const wArrowIdx = Math.floor(h105West.length * 0.68);
      if (wArrowIdx >= 1 && wArrowIdx < h105West.length - 1) {
        const p0 = h105West[wArrowIdx - 1], p1 = h105West[wArrowIdx + 1];
        const ebBrg = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
        const wbBrg = ebBrg + Math.PI;
        for (const laneOff of [1.75, 5.0]) {
          const pWb = offsetPolyline([h105West[wArrowIdx - 1], h105West[wArrowIdx], h105West[wArrowIdx + 1]], laneOff)[1];
          const pEb = offsetPolyline([h105West[wArrowIdx - 1], h105West[wArrowIdx], h105West[wArrowIdx + 1]], -laneOff)[1];
          addPavementArrow(marks, pWb[0], pWb[1], wbBrg, 0.07, this.village, g105);
          addPavementArrow(marks, pEb[0], pEb[1], ebBrg, 0.07, this.village, g105);
        }
      }
    }
    if (h105East.length >= 2) {
      const eStart: Pt2 = [ov.centerE + uE * ov.contactHalfLength, ov.centerN + uN * ov.contactHalfLength];
      h105East[0] = eStart;
      const g105 = (e: number, n: number) => groundY(e, n, 25.0);
      const tFirst = h105EastT[0], tLast = h105EastT[h105EastT.length - 1];
      const eastHw = (frac: number) => hwy105HalfWidthAt(tFirst + (tLast - tFirst) * frac);
      // Double yellow centreline continuously from east abutment to road 40 splice
      addRibbon(marks, offsetPolyline(h105East, -0.14), 0.08, 0.08, PAINT_YELLOW, this.village, g105);
      addRibbon(marks, offsetPolyline(h105East, 0.14), 0.08, 0.08, PAINT_YELLOW, this.village, g105);
      // 4-lane dashed white dividers from east abutment through Old Victoria Rd and East Connector Ramp (t <= 0.73)
      const e4End = Math.max(2, h105East.findIndex((_p, idx) => h105EastT[idx] > 0.73));
      const h105East4 = e4End > 0 ? h105East.slice(0, e4End) : h105East;
      if (h105East4.length >= 2) {
        addRibbon(marks, offsetPolyline(h105East4, 3.4), 0.08, 0.08, PAINT_WHITE, this.village, g105, true, 3.1, 3.1);
        addRibbon(marks, offsetPolyline(h105East4, -3.4), 0.08, 0.08, PAINT_WHITE, this.village, g105, true, 3.1, 3.1);
      }
      // White outer edge lines tapering smoothly from +-6.55 m to +-3.25 m
      addVariableRibbon(marks, h105East, f => eastHw(f) - 0.35, 0.09, 0.08, PAINT_WHITE, this.village, g105);
      addVariableRibbon(marks, h105East, f => -(eastHw(f) - 0.35), 0.09, 0.08, PAINT_WHITE, this.village, g105);
      // East approach lane arrows just west of Old Victoria Rd (per NS plan, right-hand traffic):
      // North half (+v): 2 WB straight arrows; South half (-v): inner EB left-turn arrow into Old Victoria Rd + outer EB straight arrow.
      const eArrowIdx = h105EastT.findIndex(t => t >= 0.505);
      if (eArrowIdx >= 1 && eArrowIdx < h105East.length - 1) {
        const p0 = h105East[eArrowIdx - 1], p1 = h105East[eArrowIdx + 1];
        const ebBrg = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
        const wbBrg = ebBrg + Math.PI;
        const tri = [h105East[eArrowIdx - 1], h105East[eArrowIdx], h105East[eArrowIdx + 1]];
        for (const laneOff of [1.75, 5.0]) {
          const pWb = offsetPolyline(tri, laneOff)[1];
          addPavementArrow(marks, pWb[0], pWb[1], wbBrg, 0.07, this.village, g105);
        }
        const pEbLeft = offsetPolyline(tri, -1.75)[1];
        const pEbThru = offsetPolyline(tri, -5.0)[1];
        addLeftTurnArrow(marks, pEbLeft[0], pEbLeft[1], ebBrg, 0.07, this.village, g105);
        addPavementArrow(marks, pEbThru[0], pEbThru[1], ebBrg, 0.07, this.village, g105);
      }
    }

    // Steel plate I-girders spanning between the two abutments beneath the deck slab
    const girderCount = this.low ? 3 : 5;
    const spanLen = ov.portalHalfSpan * 2 + 2.4;
    const midDeckY = deckY(0);
    const girderH = girderDepth - slabThick;
    for (let g = 0; g < girderCount; g++) {
      const vg = -dhw + 1.0 + ((dhw * 2 - 2.0) * g) / (girderCount - 1);
      const [gx, gy, gz] = toBridgeWorld(0, vg, midDeckY - slabThick - girderH * 0.5);
      civil.at(gx, gy, gz, bridgeYaw);
      civil.box(0, 0, 0, 0.36, girderH, spanLen, STEEL_GIRDER, false);
      // Bottom flange
      civil.box(0, -girderH * 0.45, 0, 0.62, 0.12, spanLen, STEEL_GIRDER, false);
    }

    // Concrete bridge abutments & flared wing walls on West and East sides of Trunk 4 underpass
    const abutYTop = rawToWorldY(ov.deckRawAbut, this.exag, this.seaLevel) - 0.15;
    const abutYBot = underY - 2.2;
    const abutH = Math.max(2.5, abutYTop - abutYBot);
    for (const end of [-1, 1] as const) {
      const uAbut = end * (ov.portalHalfSpan + 2.2);
      const [ax, ay, az] = toBridgeWorld(uAbut, 0, abutYBot + abutH * 0.5);
      civil.at(ax, ay, az, bridgeYaw);
      // Main concrete abutment breast wall
      civil.box(0, 0, 0, (hw + 0.5) * 2, abutH, 4.4, CONCRETE, false);
      // Bridge seat ledge facing the Trunk 4 underpass portal
      civil.box(0, abutH * 0.5 - 0.55, end * 2.35, (hw + 0.6) * 2, 0.5, 0.7, CONCRETE_DARK, false);
      // Flared retaining wing walls on N and S corners
      for (const side of [-1, 1] as const) {
        const [wx, wy, wz] = toBridgeWorld(uAbut + end * 3.8, side * (hw + 1.8), abutYBot + abutH * 0.38);
        civil.at(wx, wy, wz, bridgeYaw + end * side * 0.42);
        civil.box(0, 0, 0, 0.9, abutH * 0.76, 7.5, CONCRETE_DARK, false);
      }
    }

    // Bridge-mounted Clearance 5.0 m plaques on both Trunk 4 portal faces (south and north bridge fascia)
    for (const side of [-1, 1] as const) {
      const [px, py, pz] = toBridgeWorld(0, side * (hw + 0.08), midDeckY + 0.35);
      // Local +Z faces outward toward Trunk 4 approaching traffic
      const faceYaw = Math.atan2(vE * side, -vN * side);
      signs.at(px, py, pz, faceYaw);
      signs.plate(2.1, 1.05, this.clearanceCell.cell, null);
    }

    // ---- 2. MODERN ROUNDABOUT: TRUCK APRON, CENTRAL ISLAND, SPLITTER ISLANDS & MARKINGS ----
    const rb = FUTURE_PH.roundabout;
    const rbSegs = this.low ? 28 : 48;
    const rbBaseY = groundY(rb.e, rb.n, rb.rawElevation);
    const rbPt = (r: number, ang: number, y: number): [number, number, number] => [
      rb.e + Math.cos(ang) * r - ve,
      y,
      vn - (rb.n + Math.sin(ang) * r),
    ];

    for (let i = 0; i < rbSegs; i++) {
      const a0 = (i / rbSegs) * Math.PI * 2;
      const a1 = ((i + 1) / rbSegs) * Math.PI * 2;
      const yOut0 = groundY(rb.e + Math.cos(a0) * rb.apronOuterRadius, rb.n + Math.sin(a0) * rb.apronOuterRadius, rb.rawElevation);
      const yOut1 = groundY(rb.e + Math.cos(a1) * rb.apronOuterRadius, rb.n + Math.sin(a1) * rb.apronOuterRadius, rb.rawElevation);
      const yIn0 = groundY(rb.e + Math.cos(a0) * rb.islandRadius, rb.n + Math.sin(a0) * rb.islandRadius, rb.rawElevation);
      const yIn1 = groundY(rb.e + Math.cos(a1) * rb.islandRadius, rb.n + Math.sin(a1) * rb.islandRadius, rb.rawElevation);
      civil.at(0, 0, 0);
      // Bevelled mountable concrete truck apron (gentle rise 0.06 m -> 0.22 m)
      civil.quad([
        rbPt(rb.apronOuterRadius, a0, yOut0 + 0.06),
        rbPt(rb.apronOuterRadius, a1, yOut1 + 0.06),
        rbPt(rb.islandRadius, a1, yIn1 + 0.22),
        rbPt(rb.islandRadius, a0, yIn0 + 0.22),
      ], CONCRETE_APRON);
      // Outer apron mountable lip
      civil.quad([
        rbPt(rb.apronOuterRadius + 0.25, a0, yOut0 - 0.04),
        rbPt(rb.apronOuterRadius + 0.25, a1, yOut1 - 0.04),
        rbPt(rb.apronOuterRadius, a1, yOut1 + 0.06),
        rbPt(rb.apronOuterRadius, a0, yOut0 + 0.06),
      ], CONCRETE);
      // Landscaped central island outer slope (inner curb -> grassy crown)
      const rMid = rb.islandRadius * 0.55;
      const yCrown = rbBaseY + 1.15;
      civil.quad([
        rbPt(rb.islandRadius, a0, yIn0 + 0.22),
        rbPt(rb.islandRadius, a1, yIn1 + 0.22),
        rbPt(rMid, a1, yCrown),
        rbPt(rMid, a0, yCrown),
      ], GRASS_ISLAND);
      // Central island flat green cap
      civil.tri(
        rb.e - ve, yCrown + 0.15, vn - rb.n,
        ...rbPt(rMid, a0, yCrown),
        ...rbPt(rMid, a1, yCrown),
        GRASS_CROWN,
      );

      // Circulating yellow inner edge line beside truck apron (+Y upward winding: outer radius first).
      // No mid-ring dashed line or yellow centreline (matches single-lane NS Public Works roundabout plan).
      marks.at(0, 0, 0);
      marks.quad([
        rbPt(rb.apronOuterRadius + 0.42, a0, yOut0 + 0.04),
        rbPt(rb.apronOuterRadius + 0.42, a1, yOut1 + 0.04),
        rbPt(rb.apronOuterRadius + 0.2, a1, yOut1 + 0.04),
        rbPt(rb.apronOuterRadius + 0.2, a0, yOut0 + 0.04),
      ], PAINT_YELLOW);
    }
    // Counter-clockwise circulating arrows around the roundabout ring (matching NS plan)
    const gRb = (e: number, n: number) => groundY(e, n, rb.rawElevation);
    for (const aDeg of [15, 105, 195, 285]) {
      const a = (aDeg * Math.PI) / 180;
      const ae = rb.e + Math.cos(a) * rb.radius;
      const an = rb.n + Math.sin(a) * rb.radius;
      // Counter-clockwise tangent in (E, N): (-sin(a), cos(a)) -> bearing CW from N = atan2(-sin(a), cos(a))
      const ccwBearing = Math.atan2(-Math.sin(a), Math.cos(a));
      addPavementArrow(marks, ae, an, ccwBearing, 0.05, this.village, gRb);
    }

    // 4 raised concrete splitter islands (ground-hugging per corner) + entry shark-tooth yield lines + pedestrian crosswalks
    for (const sp of FUTURE_PH.splitters) {
      const hl = sp.length * 0.5;
      const w0 = sp.widthNear * 0.5;
      const w1 = sp.widthFar * 0.5;
      const ch = 0.22;
      const awayE = Math.sin(sp.bearing), awayN = Math.cos(sp.bearing);
      const entryBearing = sp.bearing + Math.PI; // heading INTO the roundabout
      const fwdE = -awayE, fwdN = -awayN;
      const rightE = Math.cos(entryBearing), rightN = -Math.sin(entryBearing);
      // Helper placing a splitter-island corner at (lat along right of entry, along toward ring) seated on local groundY
      const spPt = (lat: number, along: number, dy: number): [number, number, number] => {
        const pe = sp.e + rightE * lat + fwdE * along;
        const pn = sp.n + rightN * lat + fwdN * along;
        return [pe - ve, groundY(pe, pn, rb.rawElevation) + dy, vn - pn];
      };
      civil.at(0, 0, 0);
      const tNL = spPt(-w0, hl, ch), tNR = spPt(w0, hl, ch);
      const tFR = spPt(w1, -hl, ch), tFL = spPt(-w1, -hl, ch);
      const bNL = spPt(-w0, hl, -0.05), bNR = spPt(w0, hl, -0.05);
      const bFR = spPt(w1, -hl, -0.05), bFL = spPt(-w1, -hl, -0.05);
      // Top cap (+Y upward)
      civil.quad([tFL, tFR, tNR, tNL], CONCRETE);
      // Entry-side (right) curb face
      civil.quad([bFR, bNR, tNR, tFR], CONCRETE_DARK);
      // Exit-side (left) curb face
      civil.quad([bNL, bFL, tFL, tNL], CONCRETE_DARK);
      // Near nose (facing roundabout) + far nose (facing approach) painted yellow
      civil.quad([bNR, bNL, tNL, tNR], PAINT_YELLOW);
      civil.quad([bFL, bFR, tFR, tFL], PAINT_YELLOW);

      // Shark-tooth yield bar cleanly across the entry lane just outside the circulating ring
      const yieldW = Math.max(2.4, sp.entryWidth - 0.45);
      const ye = sp.e + fwdE * (hl + 0.8) + rightE * (w0 + sp.entryWidth * 0.5);
      const yn = sp.n + fwdN * (hl + 0.8) + rightN * (w0 + sp.entryWidth * 0.5);
      addYieldLine(marks, ye, yn, entryBearing, yieldW, 0.05, this.village, gRb);

      // Pedestrian crosswalks strictly inside entry & exit asphalt lanes (never overhanging grass)
      const ce = sp.e - fwdE * 1.5;
      const cn = sp.n - fwdN * 1.5;
      const cRe = ce + rightE * (w0 + sp.entryWidth * 0.5), cRn = cn + rightN * (w0 + sp.entryWidth * 0.5);
      const cLe = ce - rightE * (w0 + sp.exitWidth * 0.5), cLn = cn - rightN * (w0 + sp.exitWidth * 0.5);
      addCrosswalk(marks, cRe, cRn, entryBearing, Math.max(2.2, sp.entryWidth - 0.55), 0.06, this.village, gRb);
      addCrosswalk(marks, cLe, cLn, entryBearing, Math.max(2.2, sp.exitWidth - 0.55), 0.06, this.village, gRb);
    }

    // ---- 3. EXPANDED 2-LANE WESTBOUND HIGHWAY 104 STORAGE MARKINGS (plain-paint road, single authoritative line set!) ----
    const hwy104 = FUTURE_PH.roads.find(r => r.id === 950002)!;
    const h104N = hwy104.pts.length;
    const h104Cum: number[] = [0];
    for (let i = 1; i < h104N; i++) {
      h104Cum.push(h104Cum[i - 1] + Math.hypot(hwy104.pts[i][0] - hwy104.pts[i - 1][0], hwy104.pts[i][1] - hwy104.pts[i - 1][1]));
    }
    const h104Len = h104Cum[h104N - 1] || 1;
    const g104 = (e: number, n: number) => groundY(e, n, 14.0);
    // Stop yellow centreline cleanly at splitter-104 far nose (rbD >= 50.0 m); edge lines stop outside roundabout ring (rbD >= 36.5 m)
    let h104StopYellow = h104N;
    let h104StopEdge = h104N;
    for (let i = 0; i < h104N; i++) {
      const rbD = Math.hypot(hwy104.pts[i][0] - rb.e, hwy104.pts[i][1] - rb.n);
      if (rbD < 50.0 && h104StopYellow === h104N) h104StopYellow = Math.max(2, i);
      if (rbD < 36.5 && h104StopEdge === h104N) h104StopEdge = Math.max(2, i);
    }
    const h104YellowPts = hwy104.pts.slice(0, h104StopYellow);
    const h104EdgePts = hwy104.pts.slice(0, h104StopEdge);
    // Smoothly shift double yellow from 0.0 m at the 2-lane swing-bridge splice to -1.55 m across the widened 2-WB + 1-EB section
    const h104YellowShift = (tFull: number) => {
      const u = Math.max(0, Math.min(1, (tFull - 0.05) / 0.14));
      return -1.55 * (u * u * (3 - 2 * u));
    };
    const yellowScale = h104Cum[h104StopYellow - 1] / h104Len;
    const edgeScale = h104Cum[h104StopEdge - 1] / h104Len;
    addVariableRibbon(marks, h104YellowPts, f => h104YellowShift(f * yellowScale) - 0.14, 0.09, 0.07, PAINT_YELLOW, this.village, g104);
    addVariableRibbon(marks, h104YellowPts, f => h104YellowShift(f * yellowScale) + 0.14, 0.09, 0.07, PAINT_YELLOW, this.village, g104);
    // Dashed white divider between the two westbound storage lanes (+2.15 m north of road centerline on widened section)
    const hwy104WidePts = hwy104.pts.slice(Math.floor(h104N * 0.15), h104StopEdge);
    addRibbon(marks, offsetPolyline(hwy104WidePts, 2.15), 0.09, 0.07, PAINT_WHITE, this.village, g104, true, 3.6, 5.4);
    // Crisp solid white outer edge stripes following the exact widened half-width from swing bridge to roundabout
    addVariableRibbon(marks, h104EdgePts, f => hwy104HalfWidthAt(f * edgeScale) - 0.30, 0.09, 0.07, PAINT_WHITE, this.village, g104);
    addVariableRibbon(marks, h104EdgePts, f => -(hwy104HalfWidthAt(f * edgeScale) - 0.30), 0.09, 0.07, PAINT_WHITE, this.village, g104);
    // Westbound painted directional arrows on BOTH westbound storage lanes + EB entry arrow approaching the roundabout
    for (const frac of [0.22, 0.48, 0.74]) {
      const idx = Math.max(1, Math.min(hwy104WidePts.length - 2, Math.floor(hwy104WidePts.length * frac)));
      const p0 = hwy104WidePts[idx + 1], p1 = hwy104WidePts[idx - 1];
      const wbBearing = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      for (const laneOff of [0.35, 3.85]) {
        const pt = offsetPolyline([hwy104WidePts[idx - 1], hwy104WidePts[idx], hwy104WidePts[idx + 1]], laneOff)[1];
        addPavementArrow(marks, pt[0], pt[1], wbBearing, 0.08, this.village, g104);
      }
    }
    {
      const ebIdx = Math.max(1, Math.min(h104EdgePts.length - 2, Math.floor(h104EdgePts.length * 0.85)));
      const p0 = h104EdgePts[ebIdx - 1], p1 = h104EdgePts[ebIdx + 1];
      const ebBearing = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      const pt = offsetPolyline([h104EdgePts[ebIdx - 1], h104EdgePts[ebIdx], h104EdgePts[ebIdx + 1]], -3.85)[1];
      addPavementArrow(marks, pt[0], pt[1], ebBearing, 0.08, this.village, g104);
    }

    // White outer edge lines on the one-way plain-paint slip/loop/east ramps (so they have clean shoulders without double yellow lines)
    for (const rampId of [950004, 950007, 950008]) {
      const ramp = FUTURE_PH.roads.find(r => r.id === rampId)!;
      const gRamp = (e: number, n: number) => groundY(e, n, 20.5);
      addRibbon(marks, offsetPolyline(ramp.pts, ramp.halfWidth - 0.30), 0.09, 0.06, PAINT_WHITE, this.village, gRamp);
      addRibbon(marks, offsetPolyline(ramp.pts, -(ramp.halfWidth - 0.30)), 0.09, 0.06, PAINT_WHITE, this.village, gRamp);
    }

    // ---- 4. CONCRETE-MEDIAN BYPASS LANE (TRUNK 4 -> TRUNK 19) ----
    // Smooth continuous slip-formed Jersey barrier following exact ground elevation at each vertex (zero stair-steps).
    const medPts = FUTURE_PH.bypassMedian;
    const medNormals: [number, number][] = [];
    const medY: number[] = [];
    for (let i = 0; i < medPts.length; i++) {
      const prev = medPts[Math.max(0, i - 1)], next = medPts[Math.min(medPts.length - 1, i + 1)];
      const deM = next[0] - prev[0], dnM = next[1] - prev[1], lM = Math.hypot(deM, dnM) || 1;
      medNormals.push([-dnM / lM, deM / lM]);
      medY.push(groundY(medPts[i][0], medPts[i][1], 21.5));
    }
    const medVert = (i: number, lat: number, hOff: number): [number, number, number] => [
      medPts[i][0] + medNormals[i][0] * lat - ve,
      medY[i] + hOff,
      vn - (medPts[i][1] + medNormals[i][1] * lat),
    ];
    for (let i = 1; i < medPts.length; i++) {
      civil.at(0, 0, 0);
      // Tapered Jersey barrier profile: base width +-0.34 m (y=-0.18..0.28), upper stem +-0.16 m (y=0.28..0.88)
      const b0L = medVert(i - 1, 0.34, -0.18), b1L = medVert(i, 0.34, -0.18);
      const b0R = medVert(i - 1, -0.34, -0.18), b1R = medVert(i, -0.34, -0.18);
      const k0L = medVert(i - 1, 0.20, 0.28), k1L = medVert(i, 0.20, 0.28);
      const k0R = medVert(i - 1, -0.20, 0.28), k1R = medVert(i, -0.20, 0.28);
      const t0L = medVert(i - 1, 0.15, 0.88), t1L = medVert(i, 0.15, 0.88);
      const t0R = medVert(i - 1, -0.15, 0.88), t1R = medVert(i, -0.15, 0.88);
      // Left (SW / roundabout) face (outward normal = +L)
      civil.quad([b1L, b0L, k0L, k1L], CONCRETE_DARK);
      civil.quad([k1L, k0L, t0L, t1L], CONCRETE);
      // Right (NE / bypass lane) face (outward normal = +R)
      civil.quad([b0R, b1R, k1R, k0R], CONCRETE_DARK);
      civil.quad([k0R, k1R, t1R, t0R], CONCRETE);
      // Top cap (outward normal = +Y)
      civil.quad([t0L, t0R, t1R, t1L], CONCRETE);
      // Reflective yellow delineator post every 3 segments
      if (i % 3 === 0) {
        const deM = medPts[i][0] - medPts[i - 1][0], dnM = medPts[i][1] - medPts[i - 1][1];
        civil.at(medPts[i][0] - ve, medY[i], vn - medPts[i][1], -Math.atan2(deM, dnM));
        civil.box(0, 1.00, 0, 0.12, 0.26, 0.06, PAINT_YELLOW, false);
      }
    }
    // Yellow median edge line + white right outer edge line on the one-way bypass + northbound directional arrows
    addRibbon(marks, offsetPolyline(medPts, -0.7), 0.10, 0.08, PAINT_YELLOW, this.village, (e, n) => groundY(e, n, 21.5));
    const trunk4 = FUTURE_PH.roads.find(r => r.id === 950006)!;
    const gT4 = (e: number, n: number) => groundY(e, n, 21.8);
    const bypassStartIdx = Math.max(1, Math.floor(trunk4.pts.length * 0.52));
    const bypassPts = trunk4.pts.slice(bypassStartIdx);
    addRibbon(marks, offsetPolyline(bypassPts, -(trunk4.halfWidth - 0.30)), 0.09, 0.08, PAINT_WHITE, this.village, gT4);
    for (const frac of [0.62, 0.74, 0.86]) {
      const idx = Math.max(1, Math.min(trunk4.pts.length - 2, Math.floor(trunk4.pts.length * frac)));
      const p0 = trunk4.pts[idx - 1], p1 = trunk4.pts[idx + 1];
      const nbBearing = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      addPavementArrow(marks, trunk4.pts[idx][0], trunk4.pts[idx][1], nbBearing, 0.08, this.village, gT4);
    }

    // ---- 5. PEDESTRIAN SIDEWALKS SERVING PORT HASTINGS BUSINESSES ----
    // Continuously extruded per-vertex along terrain slope so sidewalks hug sloped hills without stair-steps.
    const buildSidewalk = (pts: readonly Pt2[], halfW: number) => {
      const norms: [number, number][] = [];
      const ys: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
        const deS = next[0] - prev[0], dnS = next[1] - prev[1], lS = Math.hypot(deS, dnS) || 1;
        norms.push([-dnS / lS, deS / lS]);
        ys.push(groundY(pts[i][0], pts[i][1], 25.0));
      }
      const swV = (i: number, lat: number, hOff: number): [number, number, number] => [
        pts[i][0] + norms[i][0] * lat - ve,
        ys[i] + hOff,
        vn - (pts[i][1] + norms[i][1] * lat),
      ];
      for (let i = 1; i < pts.length; i++) {
        civil.at(0, 0, 0);
        const t0L = swV(i - 1, halfW, 0.17), t1L = swV(i, halfW, 0.17);
        const t0R = swV(i - 1, -halfW, 0.17), t1R = swV(i, -halfW, 0.17);
        const b0L = swV(i - 1, halfW, -0.14), b1L = swV(i, halfW, -0.14);
        const b0R = swV(i - 1, -halfW, -0.14), b1R = swV(i, -halfW, -0.14);
        civil.quad([t0L, t0R, t1R, t1L], CONCRETE);
        civil.quad([b1L, b0L, t0L, t1L], CONCRETE_DARK);
        civil.quad([b0R, b1R, t1R, t0R], CONCRETE_DARK);
      }
    };
    for (const path of FUTURE_PH.pedestrianPaths) {
      buildSidewalk(path.pts, path.halfWidth);
    }
    const gCross = (e: number, n: number) => groundY(e, n, 22.0);
    for (const cx of FUTURE_PH.pedestrianCrossings) {
      addCrosswalk(marks, cx.e, cx.n, cx.roadBearing, cx.width, 0.06, this.village, gCross);
    }

    // ---- 6. DEMOLISHED FORMER VISITOR INFORMATION CENTRE SITE ----
    // Cleared, regraded gravel/earth pad with a low perimeter concrete curb along Trunk 4 SB and subtle grading stakes.
    const vic = FUTURE_PH.vicSite;
    const vSin = Math.sin(vic.bearingRad), vCos = Math.cos(vic.bearingRad);
    const vicStakePts: Pt2[] = [
      [vic.centerE - vSin * 28 - vCos * 12, vic.centerN - vCos * 28 + vSin * 12],
      [vic.centerE + vSin * 28 - vCos * 12, vic.centerN + vCos * 28 + vSin * 12],
      [vic.centerE + vSin * 28 + vCos * 12, vic.centerN + vCos * 28 - vSin * 12],
      [vic.centerE - vSin * 28 + vCos * 12, vic.centerN - vCos * 28 - vSin * 12],
      [vic.centerE, vic.centerN + vCos * 12],
      [vic.centerE, vic.centerN - vCos * 12],
    ];
    for (const [se, sn] of vicStakePts) {
      const sy = groundY(se, sn, vic.rawElevation);
      civil.at(se - ve, sy, vn - sn);
      civil.box(0, 0.42, 0, 0.07, 0.92, 0.07, STAKE_WOOD, false);
      civil.box(0, 0.80, 0, 0.085, 0.18, 0.085, STAKE_ORANGE, false);
    }

    // ---- 7. FIELD STREET "ACCESS CLOSED" CONCRETE BARRICADE ----
    const fb = FUTURE_PH.fieldBarricade;
    const fby = groundY(fb.e, fb.n, 31.0);
    civil.at(fb.e - ve, fby, vn - fb.n, -fb.bearingRad);
    for (const offset of [-2.0, 0, 2.0]) {
      civil.box(offset, 0.42, 0, 1.85, 0.86, 0.56, CONCRETE, false);
      civil.box(offset - 0.45, 0.72, 0.29, 0.42, 0.22, 0.03, STRIPE_RED, false);
      civil.box(offset + 0.0, 0.72, 0.29, 0.42, 0.22, 0.03, PAINT_WHITE, false);
      civil.box(offset + 0.45, 0.72, 0.29, 0.42, 0.22, 0.03, STRIPE_RED, false);
    }

    // ---- 8. SWING-BRIDGE TRAFFIC SIGNALS ON HIGHWAY 105 & TRUNK 4 ----
    this.lampHeads = [];
    for (const sig of FUTURE_PH.signals) {
      const fwdE = Math.sin(sig.approachBearing), fwdN = Math.cos(sig.approachBearing);
      const rightE = Math.cos(sig.approachBearing), rightN = -Math.sin(sig.approachBearing);
      const poleE = sig.e + rightE * sig.sideOffset;
      const poleN = sig.n + rightN * sig.sideOffset;
      const py = groundY(poleE, poleN, 22.0);
      const px = poleE - ve, pz = vn - poleN;
      // Yaw so local +Z faces approaching traffic (opposite travel direction)
      const faceX = -fwdE, faceZ = fwdN;
      const faceYaw = Math.atan2(faceX, faceZ);

      // Vertical mast pole + horizontal overhead cantilever arm reaching across the approach lanes
      civil.at(px, py, pz, faceYaw);
      civil.cyl(0, 3.25, 0, 0.16, 6.6, POLE_STEEL, 'y', 8, 0.12);
      const armReach = sig.sideOffset + 1.8;
      // Local -X points LEFT of approaching traffic (out across the roadway from the right-shoulder pole!)
      civil.box(-armReach * 0.5, 6.05, 0, armReach, 0.20, 0.20, POLE_STEEL, false);

      // Two 3-aspect signal housings: primary overhead over approach lane + secondary pole-side head
      const headOffsets: readonly [number, number][] = [
        [-sig.sideOffset + 1.4, 5.45],
        [-0.55, 4.15],
      ];
      for (const [lx, ly] of headOffsets) {
        civil.at(px, py, pz, faceYaw);
        civil.box(lx, ly, 0.08, 0.52, 1.32, 0.30, HOUSING, false);
        // Yellow backplate for high daytime visibility
        civil.box(lx, ly, -0.08, 0.64, 1.44, 0.05, PAINT_YELLOW, false);
        // Compute exact world center of the signal head front face
        const cosY = Math.cos(faceYaw), sinY = Math.sin(faceYaw);
        const hx = px + lx * cosY + 0.24 * sinY;
        const hz = pz - lx * sinY + 0.24 * cosY;
        this.lampHeads.push({ x: hx, y: py + ly, z: hz, yaw: faceYaw });
      }

      // Thick painted white stop bar 6 m upstream of the signal pole
      const barE = sig.e - fwdE * 5.0, barN = sig.n - fwdN * 5.0;
      const barY = groundY(barE, barN, 22.0) + 0.08;
      marks.at(barE - ve, barY, vn - barN, -sig.approachBearing);
      marks.quad([
        [-sig.halfWidth + 0.4, 0, 0.35],
        [sig.halfWidth - 0.4, 0, 0.35],
        [sig.halfWidth - 0.4, 0, -0.35],
        [-sig.halfWidth + 0.4, 0, -0.35],
      ], PAINT_WHITE);
    }

    // ---- 9. ROUNDABOUT, BYPASS & HIGHWAY SIGNAGE (1 shared SignAtlas draw!) ----
    for (let si = 0; si < FUTURE_PH.signs.length; si++) {
      const sign = FUTURE_PH.signs[si];
      const { cell, w, h } = this.signCells[si];
      const sy = groundY(sign.e, sign.n, 20.5);
      const sx = sign.e - ve, sz = vn - sign.n;
      const bRad = (sign.bearingDeg * Math.PI) / 180;
      // Sign front (+Z) faces opposite to approaching travel direction
      const faceYaw = Math.atan2(-Math.sin(bRad), Math.cos(bRad));
      const mountY = sign.kind === 'guide' ? 2.45 : sign.kind === 'chevron' ? 1.55 : 1.95;
      const centerY = sy + mountY + h * 0.5;
      const twoPosts = w >= 1.5;

      civil.at(sx, sy, sz, faceYaw);
      if (twoPosts) {
        const pxOff = w * 0.32;
        civil.box(-pxOff, (mountY + h * 0.65) * 0.5, -0.05, 0.08, mountY + h * 0.65, 0.08, POLE_STEEL, false);
        civil.box(pxOff, (mountY + h * 0.65) * 0.5, -0.05, 0.08, mountY + h * 0.65, 0.08, POLE_STEEL, false);
      } else {
        civil.box(0, (mountY + h * 0.65) * 0.5, -0.05, 0.07, mountY + h * 0.65, 0.07, POLE_STEEL, false);
      }
      // Thin metal backing board
      civil.box(0, mountY + h * 0.5, -0.015, w, h, 0.025, SIGN_BACK, false);

      signs.at(sx, centerY, sz, faceYaw);
      signs.plate(w, h, cell, null);
    }

    // ---- COMMIT MERGED MESHES & CLEAN UP PREVIOUS GEOMETRY ----
    if (this.civilMesh) { this.civilMesh.geometry.dispose(); this.group.remove(this.civilMesh); }
    if (this.markingMesh) { this.markingMesh.geometry.dispose(); this.group.remove(this.markingMesh); }
    if (this.signMesh) { this.signMesh.geometry.dispose(); this.group.remove(this.signMesh); }
    if (this.lampMesh) {
      this.lampMesh.geometry.dispose();
      (this.lampMesh.material as THREE.Material).dispose();
      this.lampMesh.dispose();
      this.group.remove(this.lampMesh);
      this.lampMesh = null;
    }

    this.civilMesh = new THREE.Mesh(civil.geometry(), this.civilMat);
    this.civilMesh.name = 'Future Port Hastings structures';
    this.civilMesh.castShadow = !this.low;
    this.civilMesh.receiveShadow = true;
    this.group.add(this.civilMesh);

    this.markingMesh = new THREE.Mesh(marks.geometry(), this.markingMat);
    this.markingMesh.name = 'Future Port Hastings markings';
    this.markingMesh.receiveShadow = true;
    this.group.add(this.markingMesh);

    this.signMesh = new THREE.Mesh(signs.geometry(), this.signMat);
    this.signMesh.name = 'Future Port Hastings signs';
    this.group.add(this.signMesh);

    // Single InstancedMesh for all live emissive red / amber / green traffic signal lamps (1 draw call total).
    const headCount = this.lampHeads.length;
    const lampGeo = new THREE.CircleGeometry(0.165, 12);
    const lampMat = untoned(new THREE.MeshBasicMaterial({ toneMapped: false }));
    const mesh = new THREE.InstancedMesh(lampGeo, lampMat, headCount * 3);
    mesh.frustumCulled = false;
    const pose = new THREE.Object3D();
    for (let li = 0; li < 3; li++) {
      for (let hi = 0; hi < headCount; hi++) {
        const h = this.lampHeads[hi];
        const idx = li * headCount + hi;
        pose.position.set(h.x, h.y + (1 - li) * 0.39, h.z);
        pose.rotation.set(0, h.yaw, 0);
        pose.updateMatrix();
        mesh.setMatrixAt(idx, pose.matrix);
        mesh.setColorAt(idx, this.colorTmp.setHex(LAMP_OFF));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.lampMesh = mesh;
    this.group.add(mesh);
    this.lastLamp = null;
    this.applyLampColors(this.currentLamp);

    // Rebuild height-aware solids seated on current ground
    this.solids = futureSolids(this.village, this.exag, this.seaLevel, (x, z) => this.terrain.heightAt(x, z));
    this.solidRevision++;
  }

  private applyLampColors(active: Lamp): void {
    if (this.lastLamp === active || !this.lampMesh) return;
    this.lastLamp = active;
    const headCount = this.lampHeads.length;
    for (let li = 0; li < 3; li++) {
      const hex = LAMP_NAMES[li] === active ? LAMP_COLOURS[li] : LAMP_OFF;
      this.colorTmp.setHex(hex);
      for (let hi = 0; hi < headCount; hi++) {
        this.lampMesh.setColorAt(li * headCount + hi, this.colorTmp);
      }
    }
    if (this.lampMesh.instanceColor) this.lampMesh.instanceColor.needsUpdate = true;
  }

  /** Update signal lamps from the live Canso Canal cycle and re-seat geometry whenever any interchange probe upgrades up to L8. */
  update(canalSeconds: number): void {
    const rev = this.terrain.dataRevision;
    if (rev !== this.lastRevision) {
      this.lastRevision = rev;
      const [ve, vn] = this.village;
      let improved = false, minLvl = Infinity;
      for (let i = 0; i < SETTLE_PROBES.length; i++) {
        const lvl = this.terrain.levelAt(SETTLE_PROBES[i][0] - ve, vn - SETTLE_PROBES[i][1]);
        const clamped = Math.max(0, Math.min(8, lvl));
        if (clamped < minLvl) minLvl = clamped;
        if (clamped > this.builtProbeLevels[i]) improved = true;
      }
      if (minLvl >= 6 && improved) {
        for (let i = 0; i < SETTLE_PROBES.length; i++) {
          const lvl = this.terrain.levelAt(SETTLE_PROBES[i][0] - ve, vn - SETTLE_PROBES[i][1]);
          const clamped = Math.max(0, Math.min(8, lvl));
          if (clamped > this.builtProbeLevels[i]) this.builtProbeLevels[i] = clamped;
        }
        this.rebuild();
      }
    }
    this.currentLamp = futureSwingSignalLamp(canalSeconds);
    this.applyLampColors(this.currentLamp);
  }
}
