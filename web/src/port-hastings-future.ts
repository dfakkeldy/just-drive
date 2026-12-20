import * as THREE from 'three';
import type { TrafficOther } from './ambient-traffic';
import { untoned } from './finish-shaders';
import {
  FUTURE_PH,
  futureBridgeDeckHeight,
  futureExcludesProp,
  futureExcludesTree,
  futureGroundHeight,
  futureRoadSurface,
  futureSolids,
  futureSwingSignalLamp,
  offsetPolyline,
  overpassDeckRawAt,
  rawToWorldY,
  type FutureSignSpec,
  type Pt2,
} from './port-hastings-future-rules';
import type { ContactBody, Pushable } from './parked';
import { resolveHeightSolid, type HeightSolid, type StuntBody } from './stunt-solids';
import type { Site, SiteSurface, Terrain } from './terrain';
import type { Lamp } from './traffic-signal-rules';
import type { VehicleSpec } from './vehicle-spec';
import { Mesher, SignAtlas, letters, type RGB } from './yard-kit';

const rgb = (hex: number): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const ASPHALT_DECK = rgb(0x4c5158);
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

/** Draw a ground-hugging ribbon quad strip along an EPSG:2961 polyline, sampling ground at each corner to prevent clipping. */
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
  let accum = 0;
  for (let i = 1; i < pts.length; i++) {
    const [e0, n0] = pts[i - 1], [e1, n1] = pts[i];
    const de = e1 - e0, dn = n1 - n0, len = Math.hypot(de, dn);
    if (len < 1e-4) continue;
    const draw = !dashed || (accum % (dashLen + gapLen)) < dashLen;
    accum += len;
    if (!draw) continue;
    const ne = -dn / len, nn = de / len;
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

/** Paint a directional white pavement arrow on the ground at (e, n) pointing along `bearingRad` (CW from N). */
function addPavementArrow(
  m: Mesher,
  e: number,
  n: number,
  bearingRad: number,
  y: number,
  village: readonly [number, number],
): void {
  const x = e - village[0], z = village[1] - n;
  // Local +X = right, local -Z = forward along bearingRad
  m.at(x, y, z, -bearingRad);
  // Shaft
  m.quad([[-0.18, 0, 1.8], [0.18, 0, 1.8], [0.18, 0, -0.4], [-0.18, 0, -0.4]], PAINT_WHITE);
  // Arrowhead
  m.tri(0, 0, -2.0, -0.68, 0, -0.25, 0.68, 0, -0.25, PAINT_WHITE);
}

/** Paint a row of standard roundabout shark-tooth yield triangles across an entry lane. */
function addYieldLine(
  m: Mesher,
  e: number,
  n: number,
  bearingRad: number,
  width: number,
  y: number,
  village: readonly [number, number],
): void {
  const x = e - village[0], z = village[1] - n;
  m.at(x, y, z, -bearingRad);
  const count = Math.max(3, Math.floor(width / 0.85));
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const cx = -width * 0.5 + (i + 0.5) * step;
    // Tip points toward approaching traffic (+Z in local frame)
    m.tri(cx, 0, 0.65, cx + 0.30, 0, -0.20, cx - 0.30, 0, -0.20, PAINT_WHITE);
  }
}

/** Paint a zebra crosswalk across a roadway at (e, n) with bars aligned to `roadBearingRad`. */
function addCrosswalk(
  m: Mesher,
  e: number,
  n: number,
  roadBearingRad: number,
  width: number,
  y: number,
  village: readonly [number, number],
): void {
  const x = e - village[0], z = village[1] - n;
  m.at(x, y, z, -roadBearingRad);
  const bars = Math.max(4, Math.floor(width / 1.0));
  const step = width / bars;
  for (let i = 0; i < bars; i++) {
    const cx = -width * 0.5 + (i + 0.5) * step;
    m.quad([[cx - 0.26, 0, 1.3], [cx + 0.26, 0, 1.3], [cx + 0.26, 0, -1.3], [cx - 0.26, 0, -1.3]], PAINT_WHITE);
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
  /** Zero-allocation TrafficOther stop stand-ins at the swing-bridge signals while amber/red. */
  readonly signalDrivers: TrafficOther[] = [];
  private readonly signalDriverPool: readonly TrafficOther[];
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
  ) {
    this.village = village;
    this.terrain = terrain;
    this.exag = exag;
    this.seaLevel = seaLevel;
    this.low = low;
    this.group.name = 'Future Port Hastings interchange';

    const [e0, n0, e1, n1] = FUTURE_PH.boundsEN;
    const [ve, vn] = village;
    const box: [number, number, number, number] = [e0 - ve, vn - n1, e1 - ve, vn - n0];

    this.site = {
      box,
      height: (x, z, surveyed) => futureGroundHeight(x, z, surveyed, village),
      surface: (x, z): SiteSurface | null => futureRoadSurface(x, z, village),
      clearCanopy: (x, z) => futureExcludesTree(x + ve, vn - z),
      deckContactHeight: (x, z, referenceY) => futureBridgeDeckHeight(x, z, village, exag, seaLevel, referenceY),
      deckDriving: { kind: 1, halfWidth: FUTURE_PH.overpass.driveHalfWidth, road: true, roadKind: 1 },
    };

    // AmbientTraffic stops 12 m short of a TrafficOther stand-in; place each stand-in 7 m downstream of the
    // stop bar (2 m past the signal pole) in the approaching lane (+1.65 m right) so cars halt at the stop bar.
    this.signalDriverPool = FUTURE_PH.signals.map(sig => {
      const fwdE = Math.sin(sig.approachBearing), fwdN = Math.cos(sig.approachBearing);
      const rightE = Math.cos(sig.approachBearing), rightN = -Math.sin(sig.approachBearing);
      const se = sig.e + fwdE * 2.0 + rightE * 1.65;
      const sn = sig.n + fwdN * 2.0 + rightN * 1.65;
      return {
        x: se - ve,
        z: vn - sn,
        heading: sig.approachBearing,
        speed: 0,
        spec: { halfLength: 2.1 },
        queue: true,
      };
    });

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

    for (let i = 0; i < segs; i++) {
      const u0 = uMin + ((uMax - uMin) * i) / segs;
      const u1 = uMin + ((uMax - uMin) * (i + 1)) / segs;
      const y0 = deckY(u0), y1 = deckY(u1);
      civil.at(0, 0, 0);
      // Top asphalt deck
      civil.quad([
        toBridgeWorld(u0, -dhw, y0),
        toBridgeWorld(u1, -dhw, y1),
        toBridgeWorld(u1, dhw, y1),
        toBridgeWorld(u0, dhw, y0),
      ], ASPHALT_DECK);
      // Concrete deck overhang & fascia on both N and S sides
      for (const s of [-1, 1] as const) {
        const outer = s * hw;
        const inner = s * dhw;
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
        toBridgeWorld(u0, dhw, y0 - slabThick),
        toBridgeWorld(u1, dhw, y1 - slabThick),
        toBridgeWorld(u1, -dhw, y1 - slabThick),
        toBridgeWorld(u0, -dhw, y0 - slabThick),
      ], CONCRETE_DARK);

      // Bridge deck lane markings (double yellow center + dashed white lane dividers + white edge lines)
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

      // Circulating yellow inner edge line + dashed white circulating lane stripe (+Y upward winding: outer radius first)
      marks.at(0, 0, 0);
      const yLine0 = groundY(rb.e + Math.cos(a0) * rb.radius, rb.n + Math.sin(a0) * rb.radius, rb.rawElevation) + 0.04;
      const yLine1 = groundY(rb.e + Math.cos(a1) * rb.radius, rb.n + Math.sin(a1) * rb.radius, rb.rawElevation) + 0.04;
      marks.quad([
        rbPt(rb.apronOuterRadius + 0.42, a0, yOut0 + 0.04),
        rbPt(rb.apronOuterRadius + 0.42, a1, yOut1 + 0.04),
        rbPt(rb.apronOuterRadius + 0.2, a1, yOut1 + 0.04),
        rbPt(rb.apronOuterRadius + 0.2, a0, yOut0 + 0.04),
      ], PAINT_YELLOW);
      if (i % 2 === 0) {
        marks.quad([
          rbPt(rb.radius + 0.09, a0, yLine0),
          rbPt(rb.radius + 0.09, a1, yLine1),
          rbPt(rb.radius - 0.09, a1, yLine1),
          rbPt(rb.radius - 0.09, a0, yLine0),
        ], PAINT_WHITE);
      }
    }

    // 4 raised concrete splitter islands + entry shark-tooth yield lines + pedestrian crosswalks
    for (const sp of FUTURE_PH.splitters) {
      const sy = groundY(sp.e, sp.n, rb.rawElevation);
      const sx = sp.e - ve, sz = vn - sp.n;
      civil.at(sx, sy, sz, -sp.bearing);
      // Tapered concrete island body (local -Z points away from roundabout center, +Z toward center)
      const hl = sp.length * 0.5;
      const w0 = sp.widthNear * 0.5;
      const w1 = sp.widthFar * 0.5;
      const ch = 0.22;
      civil.quad([[-w0, ch, hl], [w0, ch, hl], [w1, ch, -hl], [-w1, ch, -hl]], CONCRETE);
      civil.quad([[-w0, -0.05, hl], [-w0, ch, hl], [-w1, ch, -hl], [-w1, -0.05, -hl]], CONCRETE_DARK);
      civil.quad([[w1, -0.05, -hl], [w1, ch, -hl], [w0, ch, hl], [w0, -0.05, hl]], CONCRETE_DARK);
      civil.quad([[-w0, -0.05, hl], [w0, -0.05, hl], [w0, ch, hl], [-w0, ch, hl]], PAINT_YELLOW);
      civil.quad([[w1, -0.05, -hl], [-w1, -0.05, -hl], [-w1, ch, -hl], [w1, ch, -hl]], PAINT_YELLOW);

      // Shark-tooth yield bar right beside the roundabout end of each splitter island
      const entryBearing = sp.bearing + Math.PI; // heading INTO the roundabout
      const rightE = Math.cos(entryBearing), rightN = -Math.sin(entryBearing);
      const fwdE = Math.sin(entryBearing), fwdN = Math.cos(entryBearing);
      const ye = sp.e + fwdE * (hl + 1.5) + rightE * (w0 + 2.4);
      const yn = sp.n + fwdN * (hl + 1.5) + rightN * (w0 + 2.4);
      addYieldLine(marks, ye, yn, entryBearing, 4.2, groundY(ye, yn, rb.rawElevation) + 0.04, this.village);

      // Pedestrian crosswalk across both halves of each splitter island approach (each half seated at its own ground height)
      const ce = sp.e - fwdE * 1.5;
      const cn = sp.n - fwdN * 1.5;
      const cRe = ce + rightE * (w0 + 2.4), cRn = cn + rightN * (w0 + 2.4);
      const cLe = ce - rightE * (w0 + 2.4), cLn = cn - rightN * (w0 + 2.4);
      addCrosswalk(marks, cRe, cRn, entryBearing, 3.8, groundY(cRe, cRn, rb.rawElevation) + 0.07, this.village);
      addCrosswalk(marks, cLe, cLn, entryBearing, 3.8, groundY(cLe, cLn, rb.rawElevation) + 0.07, this.village);
    }

    // ---- 3. EXPANDED 2-LANE WESTBOUND HIGHWAY 104 STORAGE MARKINGS ----
    const hwy104 = FUTURE_PH.roads.find(r => r.id === 950002)!;
    // Double-yellow centerline shifted 1.55 m south (right of EB travel) so north side holds TWO WB storage lanes + south side holds 1 EB lane!
    const hwy104WidePts = hwy104.pts.slice(Math.floor(hwy104.pts.length * 0.14), hwy104.pts.length - 3);
    const yellowBase = offsetPolyline(hwy104WidePts, -1.55);
    addRibbon(marks, offsetPolyline(yellowBase, -0.14), 0.10, 0.10, PAINT_YELLOW, this.village, (e, n) => groundY(e, n, 14.0));
    addRibbon(marks, offsetPolyline(yellowBase, 0.14), 0.10, 0.10, PAINT_YELLOW, this.village, (e, n) => groundY(e, n, 14.0));
    // Dashed white divider between the two westbound storage lanes (offset +2.15 m north of road centerline)
    const wbLaneDiv = offsetPolyline(hwy104WidePts, 2.15);
    addRibbon(marks, wbLaneDiv, 0.11, 0.10, PAINT_WHITE, this.village, (e, n) => groundY(e, n, 14.0), true, 3.6, 5.4);
    // Crisp solid white outer edge stripes along the widened 2-lane storage section
    addRibbon(marks, offsetPolyline(hwy104WidePts, 5.75), 0.11, 0.10, PAINT_WHITE, this.village, (e, n) => groundY(e, n, 14.0));
    addRibbon(marks, offsetPolyline(hwy104WidePts, -5.75), 0.11, 0.10, PAINT_WHITE, this.village, (e, n) => groundY(e, n, 14.0));
    // Westbound painted directional arrows on BOTH westbound storage lanes
    for (const frac of [0.22, 0.48, 0.74]) {
      const idx = Math.max(1, Math.min(hwy104WidePts.length - 2, Math.floor(hwy104WidePts.length * frac)));
      const p0 = hwy104WidePts[idx + 1], p1 = hwy104WidePts[idx - 1];
      const wbBearing = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      for (const laneOff of [0.35, 3.85]) {
        const pt = offsetPolyline([hwy104WidePts[idx - 1], hwy104WidePts[idx], hwy104WidePts[idx + 1]], laneOff)[1];
        addPavementArrow(marks, pt[0], pt[1], wbBearing, groundY(pt[0], pt[1], 14.0) + 0.11, this.village);
      }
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
    // Yellow median edge line + northbound bypass lane directional arrows
    addRibbon(marks, offsetPolyline(medPts, -0.7), 0.10, 0.09, PAINT_YELLOW, this.village, (e, n) => groundY(e, n, 21.5));
    const trunk4 = FUTURE_PH.roads.find(r => r.id === 950006)!;
    for (const frac of [0.62, 0.74, 0.86]) {
      const idx = Math.max(1, Math.min(trunk4.pts.length - 2, Math.floor(trunk4.pts.length * frac)));
      const p0 = trunk4.pts[idx - 1], p1 = trunk4.pts[idx + 1];
      const nbBearing = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      addPavementArrow(marks, trunk4.pts[idx][0], trunk4.pts[idx][1], nbBearing, groundY(trunk4.pts[idx][0], trunk4.pts[idx][1], 21.8) + 0.09, this.village);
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
    buildSidewalk(FUTURE_PH.businessSidewalk, 0.95);
    buildSidewalk(FUTURE_PH.multiUsePathNW, 1.15);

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
    this.signalDrivers.length = 0;
    if (this.currentLamp !== 'green') {
      for (let i = 0; i < this.signalDriverPool.length; i++) this.signalDrivers.push(this.signalDriverPool[i]);
    }
  }
}
