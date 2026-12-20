import type { Building } from './buildings';
import { CANAL_CYCLE, CANAL_STOPPING, CANAL_WARNING } from './canal-timer';
import type { Place } from './places';
import type { Road } from './roads';
import type { HeightSolid } from './stunt-solids';
import type { SiteSurface } from './terrain';
import type { Lamp } from './traffic-signal-rules';

export type Pt2 = readonly [number, number];

/** Check if the Future Port Hastings concept interchange is active for this page. */
export function isFuturePortHastings(
  areaId: string,
  eraModern: boolean,
  mailMode: boolean,
  params: URLSearchParams,
): boolean {
  if (areaId !== 'cansocauseway' || !eraModern || mailMode) return false;
  const f = params.get('future')?.trim().toLowerCase() ?? '';
  const i = params.get('interchange')?.trim().toLowerCase() ?? '';
  return f === '1' || f === 'true' || f === 'port-hastings' || f === 'roundabout' || i === 'future';
}

/** Build a same-origin URL toggling the Future Port Hastings interchange while keeping other driving choices. */
export function futurePortHastingsUrl(
  pathname: string,
  params: URLSearchParams,
  enable: boolean,
): string {
  const next = new URLSearchParams(params);
  next.delete('interchange');
  if (enable) {
    next.set('future', '1');
    for (const k of ['at', 'driveAt', 'start', 'road', 'dir', 'shot', 'cam']) next.delete(k);
  } else {
    next.delete('future');
    for (const k of ['at', 'driveAt', 'start', 'road', 'dir', 'shot', 'cam']) next.delete(k);
  }
  const q = next.toString();
  return pathname + (q ? `?${q}` : '');
}

/** Smooth cubic Catmull-Rom interpolation along control points, producing evenly spaced segments. */
function smoothPolyline(control: readonly Pt2[], step = 6): Pt2[] {
  if (control.length < 2) return [...control];
  const out: Pt2[] = [];
  for (let i = 0; i < control.length - 1; i++) {
    const p0 = control[Math.max(0, i - 1)];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = control[Math.min(control.length - 1, i + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(1, Math.round(segLen / step));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const e = 0.5 * (
        (2 * p1[0]) +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
      );
      const n = 0.5 * (
        (2 * p1[1]) +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      );
      out.push([e, n]);
    }
  }
  out.push(control[control.length - 1]);
  return out;
}

/** Closed circular polyline in EPSG:2961, counter-clockwise (matching right-hand roundabout circulation). */
function circlePolyline(ce: number, cn: number, radius: number, count = 48): Pt2[] {
  const out: Pt2[] = [];
  for (let i = 0; i <= count; i++) {
    const a = (i / count) * Math.PI * 2;
    out.push([ce + Math.cos(a) * radius, cn + Math.sin(a) * radius]);
  }
  return out;
}

/** Offset a polyline laterally to its left (+offset) or right (-offset) in EPSG:2961 (east, north). */
export function offsetPolyline(pts: readonly Pt2[], offset: number): Pt2[] {
  const out: Pt2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const de = next[0] - prev[0];
    const dn = next[1] - prev[1];
    const len = Math.hypot(de, dn) || 1;
    // Left normal in (E, N): (-dn/len, de/len)
    out.push([pts[i][0] + (-dn / len) * offset, pts[i][1] + (de / len) * offset]);
  }
  return out;
}

export interface FutureRoadSpec {
  readonly id: number;
  readonly name: string;
  readonly kind: number;
  readonly halfWidth: number;
  readonly bridge: boolean;
  readonly pts: readonly Pt2[];
  /** Optional smooth width taper along the polyline (fraction t in [0, 1] -> halfWidth in metres). */
  readonly widthAt?: (t: number) => number;
  /** True when elevated on the overpass bridge so terrain painting skips the underpass span. */
  readonly elevatedSpan?: boolean;
}

export interface FutureSignalSpec {
  readonly id: string;
  readonly road: string;
  readonly e: number;
  readonly n: number;
  /** Travel direction of approaching traffic (radians CW from north). */
  readonly approachBearing: number;
  /** Mast arm offset distance from road centerline (positive = right of approaching traffic). */
  readonly sideOffset: number;
  readonly halfWidth: number;
}

export interface FutureSignSpec {
  readonly id: string;
  readonly e: number;
  readonly n: number;
  /** Direction approaching traffic is travelling (degrees CW from north); sign face points opposite. */
  readonly bearingDeg: number;
  readonly kind: 'yield' | 'roundabout-ahead' | 'chevron' | 'guide' | 'signal-ahead' | 'clearance' | 'closed';
  readonly lines: readonly string[];
}

export interface SplitterIslandSpec {
  readonly id: string;
  readonly e: number;
  readonly n: number;
  /** Bearing pointing away from the roundabout center (radians CW from north). */
  readonly bearing: number;
  readonly length: number;
  readonly widthNear: number;
  readonly widthFar: number;
}

// ---- Georeferenced NS Public Works Oct 2024 V2 Port Hastings Interchange Layout (EPSG:2961) ----

const ROUNDABOUT = Object.freeze({
  e: 624266.7,
  n: 5056101.5,
  /** Circulating roadway centreline radius (m). */
  radius: 28.5,
  /** Half-width of circulating asphalt roadway (m). */
  laneHalfWidth: 5.2,
  /** Outer curb radius of circulating roadway (m). */
  outerRadius: 33.7,
  /** Outer radius of mountable concrete truck apron (m). */
  apronOuterRadius: 23.3,
  /** Landscaped central island inner curb radius (m). */
  islandRadius: 19.2,
  /** Graded raw terrain elevation across the roundabout pad (m). */
  rawElevation: 19.2,
});

// Overpass bridge: Highway 105 crossing OVER Trunk 4.
const OVERPASS = Object.freeze({
  westAbut: [624392.0, 5055972.0] as Pt2,
  eastAbut: [624436.0, 5055962.0] as Pt2,
  centerE: 624414.0,
  centerN: 5055967.0,
  /** Bridge axis unit vector pointing from west abutment to east abutment in (E, N). */
  length: Math.hypot(624436.0 - 624392.0, 5055962.0 - 5055972.0),
  /** Clear deck contact half-length including 2.5 m embankment overlap at both abutments. */
  contactHalfLength: 25.0,
  /** Structural clear span half-length between concrete abutment walls (29 m clear portal over Trunk 4). */
  portalHalfSpan: 14.5,
  /** Deck half-width (total 15.0 m: 2 WB + 2 EB lanes + shoulders + parapets). */
  halfWidth: 7.5,
  /** Roadway half-width inside concrete parapets. */
  driveHalfWidth: 6.9,
  /** Raw elevation of the bridge deck at both abutments (m). */
  deckRawAbut: 24.8,
  /** Slight vertical crown at midspan (m). */
  deckRawCrown: 0.2,
  /** Raw elevation of the graded Trunk 4 underpass directly beneath the bridge (m). */
  underpassRaw: 18.6,
  /** Structural thickness of slab + steel girders (world metres before deck-to-road check). */
  girderDepth: 1.15,
});

const bridgeDE = OVERPASS.eastAbut[0] - OVERPASS.westAbut[0];
const bridgeDN = OVERPASS.eastAbut[1] - OVERPASS.westAbut[1];
const bridgeUE = bridgeDE / OVERPASS.length;
const bridgeUN = bridgeDN / OVERPASS.length;
// Left normal of bridge (roughly NNE) in (E, N): (-bridgeUN, bridgeUE)
const bridgeVE = -bridgeUN;
const bridgeVN = bridgeUE;

// Demolished former Visitor Information Centre site (BLD 73 and BLD 30 removed, regraded terrace).
const VIC_SITE = Object.freeze({
  centerE: 624244.0,
  centerN: 5056028.0,
  /** Oriented box matching the demolished VIC and its former parking bench. */
  halfLength: 42.0,
  halfWidth: 22.0,
  bearingRad: (122 * Math.PI) / 180,
  rawElevation: 18.2,
  removedBuildingIds: new Set<number>([30, 73]),
});

// Control polylines snapped seamlessly to existing baked roads.json splice vertices.
const HWY104_CTRL: readonly Pt2[] = [
  [623726.5, 5056113.2], // Exact splice onto road 34 east of Canso Canal swing bridge
  [623798.5, 5056134.7],
  [623873.3, 5056142.1],
  [623947.8, 5056134.1],
  [624022.2, 5056111.5],
  [624087.3, 5056087.7],
  [624147.8, 5056079.3],
  [624196.0, 5056085.5],
  [624238.2, 5056098.0], // Roundabout west entry
];

const HWY19_CTRL: readonly Pt2[] = [
  [623964.5, 5056334.0], // Exact splice onto road 42 NW of bypass merge
  [623988.0, 5056292.0],
  [624020.0, 5056246.0],
  [624056.3, 5056211.4],
  [624107.4, 5056191.8],
  [624167.9, 5056179.8],
  [624214.3, 5056160.1],
  [624249.5, 5056126.0], // Roundabout NNW entry
];

const SLIP_19_104_CTRL: readonly Pt2[] = [
  [624149.3, 5056182.9],
  [624193.0, 5056163.0],
  [624211.0, 5056134.0],
  [624202.0, 5056107.0],
  [624163.8, 5056088.8],
  [624115.2, 5056082.1],
];

// Highway 105: roundabout SE exit -> West Abutment -> Overpass Bridge -> East Abutment -> Hwy 105 Baddeck
const HWY105_CTRL: readonly Pt2[] = [
  [624286.5, 5056081.0], // Roundabout SE leg
  [624308.9, 5056045.4],
  [624336.4, 5056008.9],
  [624368.0, 5055983.5],
  [624392.0, 5055972.0], // West bridge abutment
  [624414.0, 5055967.0], // Bridge midspan directly over Trunk 4
  [624436.0, 5055962.0], // East bridge abutment
  [624468.0, 5055962.5],
  [624511.0, 5055970.0], // Realigned Old Victoria Rd junction
  [624557.4, 5055987.4],
  [624604.6, 5056021.4],
  [624647.2, 5056063.3],
  [624673.3, 5056114.8], // Exact splice onto road 40 NE of Hwy 105 swing-bridge signal
];

// Trunk 4 NB -> UNDER Highway 105 bridge -> continuous Bypass Lane directly onto Trunk 19 NB
const TRUNK4_BYPASS_CTRL: readonly Pt2[] = [
  [624673.2, 5055845.6], // Exact splice onto road 48 toward Port Hawkesbury
  [624605.9, 5055876.5], // East connector ramp junction
  [624523.2, 5055880.3],
  [624465.5, 5055894.2],
  [624432.2, 5055918.8], // Trunk 4 swing-bridge signal zone
  [624417.5, 5055946.0],
  [624414.0, 5055967.0], // Directly UNDER Highway 105 Overpass Bridge
  [624405.5, 5056011.6],
  [624383.7, 5056056.4],
  [624350.7, 5056094.6],
  [624308.0, 5056134.0], // Bypass lane passing NE of roundabout behind concrete median
  [624264.0, 5056161.0],
  [624208.1, 5056179.0],
  [624149.4, 5056188.0], // Merges smoothly into Highway 19 NB
];

// Concrete Jersey median separating Trunk 4->19 bypass lane from roundabout & Hwy 105 traffic.
// Starts cleanly in the gore NW of the east-ramp / loop-ramp diverge (per NS Public Works plan) to Hwy 19 merge.
const BYPASS_MEDIAN_BASE = smoothPolyline([
  [624344.5, 5056100.5],
  [624308.0, 5056134.0],
  [624264.0, 5056161.0],
  [624212.0, 5056177.5],
], 5);
const BYPASS_MEDIAN_PTS: readonly Pt2[] = offsetPolyline(BYPASS_MEDIAN_BASE, 4.5);

// Old Highway 19 alignment erased to grass from just SE of the splice ([623964.5, 5056334.0]) to erasePolygonEN,
// keeping the shared tie-in NW of the splice untouched.
const OLD_HWY19_ERASE_PTS: readonly Pt2[] = smoothPolyline([
  [623972.0, 5056323.0],
  [623992.0, 5056290.0],
  [624022.0, 5056253.0],
  [624055.0, 5056223.0],
  [624096.0, 5056200.0],
  [624146.0, 5056187.0],
], 6);

// Loop ramp inside old rotary footprint: connects Trunk 4 NB (north of underpass) to roundabout / Hwy 105
const LOOP_RAMP_CTRL: readonly Pt2[] = [
  [624406.0, 5056006.0],
  [624395.0, 5056044.0],
  [624371.0, 5056072.0],
  [624340.0, 5056073.0],
  [624317.0, 5056054.0],
  [624324.0, 5056026.0],
  [624352.0, 5056000.0],
  [624376.0, 5055981.0],
];

// Connector from east side of roundabout into loop / local access junction
const ROUNDABOUT_EAST_CONN_CTRL: readonly Pt2[] = [
  [624295.0, 5056102.0],
  [624322.0, 5056096.0],
  [624350.0, 5056084.0],
  [624372.0, 5056068.0],
];

// Trunk 4 SB connector: south side of roundabout along upper bench past demolished VIC site to Trunk 4
const TRUNK4_SB_CTRL: readonly Pt2[] = [
  [624266.7, 5056073.0], // Roundabout south leg
  [624285.0, 5056040.0],
  [624315.0, 5056002.0],
  [624354.0, 5055970.0],
  [624395.0, 5055942.0],
  [624432.2, 5055918.8], // Smooth join into Trunk 4 just south of signal
];

// East connector ramp: Highway 105 <-> Trunk 4
const EAST_RAMP_CTRL: readonly Pt2[] = [
  [624564.0, 5055990.3],
  [624546.7, 5055958.1],
  [624545.3, 5055921.7],
  [624558.8, 5055891.2],
  [624605.9, 5055876.5],
];

// Realigned Port Hastings local access road: Museum -> Hotel -> Old Victoria Rd -> Hwy 105
const LOCAL_ACCESS_CTRL: readonly Pt2[] = [
  [624358.0, 5056092.0],
  [624388.0, 5056122.0],
  [624428.0, 5056144.0],
  [624468.0, 5056138.0],
  [624495.0, 5056114.0],
  [624498.5, 5056085.0],
  [624497.0, 5056038.0],
  [624508.0, 5055996.0],
  [624511.0, 5055970.0],
];

const OLD_VIC_TIE_CTRL: readonly Pt2[] = [
  [624485.6, 5056175.9], // Exact splice onto road 75
  [624492.0, 5056144.0],
  [624495.5, 5056112.0],
];

// Field Street western portion open to Old Victoria Rd; eastern end at Hwy 105 closed with barricade
const FIELD_ST_OPEN_CTRL: readonly Pt2[] = [
  [624498.7, 5056098.6],
  [624535.4, 5056081.3],
  [624577.2, 5056068.5],
];

// Pedestrian sidewalk system serving Port Hastings businesses (Museum, Hotel, Fire Hall, Church)
// without crossing Highway 105, plus multi-use path stubs at the roundabout.
const BUSINESS_SIDEWALK_PTS: readonly Pt2[] = offsetPolyline(smoothPolyline([
  [624344.0, 5056116.0], // Strait Area Museum frontage
  [624385.0, 5056134.0], // Hotel southwest frontage
  [624426.0, 5056150.0],
  [624468.0, 5056142.0],
  [624490.0, 5056115.0], // Old Victoria Rd & Field St corner
  [624491.0, 5056076.0], // Fire Hall frontage
  [624490.0, 5056032.0], // Church frontage
  [624499.0, 5055996.0],
], 5), 0);

const MULTI_USE_PATH_NW_PTS: readonly Pt2[] = smoothPolyline([
  [624178.0, 5056174.0],
  [624222.0, 5056155.0],
  [624256.0, 5056140.0],
  [624306.0, 5056140.0],
  [624344.0, 5056116.0],
], 6);

const HWY104_PTS = smoothPolyline(HWY104_CTRL, 6);
const HWY19_PTS = smoothPolyline(HWY19_CTRL, 6);
const SLIP_19_104_PTS = smoothPolyline(SLIP_19_104_CTRL, 5);
const HWY105_PTS = smoothPolyline(HWY105_CTRL, 6);
const TRUNK4_BYPASS_PTS = smoothPolyline(TRUNK4_BYPASS_CTRL, 6);
const LOOP_RAMP_PTS = smoothPolyline(LOOP_RAMP_CTRL, 5);
const ROUNDABOUT_EAST_CONN_PTS = smoothPolyline(ROUNDABOUT_EAST_CONN_CTRL, 5);
const TRUNK4_SB_PTS = smoothPolyline(TRUNK4_SB_CTRL, 6);
const EAST_RAMP_PTS = smoothPolyline(EAST_RAMP_CTRL, 5);
const LOCAL_ACCESS_PTS = smoothPolyline(LOCAL_ACCESS_CTRL, 6);
const OLD_VIC_TIE_PTS = smoothPolyline(OLD_VIC_TIE_CTRL, 6);
const FIELD_ST_OPEN_PTS = smoothPolyline(FIELD_ST_OPEN_CTRL, 5);
const ROUNDABOUT_PTS = circlePolyline(ROUNDABOUT.e, ROUNDABOUT.n, ROUNDABOUT.radius, 48);

/** Highway 104 expands smoothly from 3.6 m half-width near the swing bridge to 6.2 m (2 WB storage lanes + 1 EB lane). */
export function hwy104HalfWidthAt(t: number): number {
  const u = Math.max(0, Math.min(1, (t - 0.05) / 0.14));
  const smooth = u * u * (3 - 2 * u);
  return 3.6 + 2.6 * smooth;
}

export const FUTURE_ROADS: readonly FutureRoadSpec[] = [
  { id: 950001, name: 'Port Hastings Roundabout', kind: 1, halfWidth: ROUNDABOUT.laneHalfWidth, bridge: false, pts: ROUNDABOUT_PTS },
  { id: 950002, name: 'Highway 104', kind: 1, halfWidth: 6.2, bridge: false, pts: HWY104_PTS, widthAt: hwy104HalfWidthAt },
  { id: 950003, name: 'Highway 19', kind: 1, halfWidth: 4.5, bridge: false, pts: HWY19_PTS },
  { id: 950004, name: 'Highway 19 - Highway 104 Slip', kind: 1, halfWidth: 3.4, bridge: false, pts: SLIP_19_104_PTS },
  { id: 950005, name: 'Highway 105', kind: 1, halfWidth: 6.2, bridge: false, pts: HWY105_PTS, elevatedSpan: true },
  { id: 950006, name: 'Highway 4', kind: 1, halfWidth: 4.6, bridge: false, pts: TRUNK4_BYPASS_PTS },
  { id: 950007, name: 'Trunk 4 - Highway 105 Loop', kind: 1, halfWidth: 3.6, bridge: false, pts: LOOP_RAMP_PTS },
  { id: 950008, name: 'Port Hastings Roundabout East Ramp', kind: 1, halfWidth: 3.6, bridge: false, pts: ROUNDABOUT_EAST_CONN_PTS },
  { id: 950009, name: 'Highway 4 Southbound', kind: 1, halfWidth: 4.0, bridge: false, pts: TRUNK4_SB_PTS },
  { id: 950010, name: 'Highway 4 - Highway 105 Connector', kind: 2, halfWidth: 3.4, bridge: false, pts: EAST_RAMP_PTS },
  { id: 950011, name: 'Old Victoria Road', kind: 2, halfWidth: 3.3, bridge: false, pts: LOCAL_ACCESS_PTS },
  { id: 950012, name: 'Old Victoria Road', kind: 2, halfWidth: 3.0, bridge: false, pts: OLD_VIC_TIE_PTS },
  { id: 950013, name: 'Field Street', kind: 2, halfWidth: 3.0, bridge: false, pts: FIELD_ST_OPEN_PTS },
];

export const FUTURE_SIGNALS: readonly FutureSignalSpec[] = [
  {
    id: 'hwy105-swing-signal',
    road: 'Highway 105',
    e: 624631.0,
    n: 5056046.5,
    // Approaching WB/SW toward Port Hastings roundabout (bearing ~224 deg CW from N)
    approachBearing: (224 * Math.PI) / 180,
    sideOffset: 7.4,
    halfWidth: 6.2,
  },
  {
    id: 'trunk4-swing-signal',
    road: 'Highway 4',
    e: 624432.0,
    n: 5055919.0,
    // Approaching NB/NW toward Trunk 4 underpass and bypass (bearing ~324 deg CW from N)
    approachBearing: (324 * Math.PI) / 180,
    sideOffset: 5.8,
    halfWidth: 4.6,
  },
];

export const FUTURE_SPLITTER_ISLANDS: readonly SplitterIslandSpec[] = [
  // West leg (Highway 104)
  { id: 'splitter-104', e: 624224.0, n: 5056093.0, bearing: (252 * Math.PI) / 180, length: 18, widthNear: 3.4, widthFar: 1.4 },
  // North-northwest leg (Highway 19)
  { id: 'splitter-19', e: 624242.0, n: 5056137.0, bearing: (324 * Math.PI) / 180, length: 16, widthNear: 3.0, widthFar: 1.3 },
  // Southeast leg (Highway 105)
  { id: 'splitter-105', e: 624296.0, n: 5056066.0, bearing: (146 * Math.PI) / 180, length: 16, widthNear: 3.2, widthFar: 1.4 },
  // South leg (Trunk 4 SB)
  { id: 'splitter-4', e: 624273.0, n: 5056058.0, bearing: (166 * Math.PI) / 180, length: 14, widthNear: 2.8, widthFar: 1.2 },
];

export const FUTURE_SIGNS: readonly FutureSignSpec[] = [
  // Standard roundabout YIELD signs at each entry
  { id: 'yield-104', e: 624227.0, n: 5056085.0, bearingDeg: 74, kind: 'yield', lines: ['YIELD'] },
  { id: 'yield-19', e: 624236.0, n: 5056136.0, bearingDeg: 142, kind: 'yield', lines: ['YIELD'] },
  { id: 'yield-105', e: 624303.0, n: 5056072.0, bearingDeg: 326, kind: 'yield', lines: ['YIELD'] },
  { id: 'yield-east', e: 624308.0, n: 5056106.0, bearingDeg: 258, kind: 'yield', lines: ['YIELD'] },
  // Central island ONE WAY chevron boards facing each entry
  { id: 'chev-104', e: 624249.5, n: 5056097.0, bearingDeg: 75, kind: 'chevron', lines: ['>>>'] },
  { id: 'chev-19', e: 624256.5, n: 5056116.5, bearingDeg: 145, kind: 'chevron', lines: ['>>>'] },
  { id: 'chev-105', e: 624278.0, n: 5056087.0, bearingDeg: 325, kind: 'chevron', lines: ['>>>'] },
  { id: 'chev-east', e: 624285.0, n: 5056102.0, bearingDeg: 268, kind: 'chevron', lines: ['>>>'] },
  // Advance Roundabout Ahead warning signs
  { id: 'ahead-104', e: 624130.0, n: 5056071.0, bearingDeg: 86, kind: 'roundabout-ahead', lines: ['ROUNDABOUT', 'AHEAD'] },
  { id: 'ahead-19', e: 624150.0, n: 5056189.0, bearingDeg: 112, kind: 'roundabout-ahead', lines: ['ROUNDABOUT', 'AHEAD'] },
  { id: 'ahead-105', e: 624535.0, n: 5055986.0, bearingDeg: 254, kind: 'roundabout-ahead', lines: ['ROUNDABOUT', 'AHEAD'] },
  // Guide signs (plain official NS highway names — no forbidden Just Drive words!)
  { id: 'guide-104-storage', e: 624145.0, n: 5056089.0, bearingDeg: 274, kind: 'guide', lines: ['HWY 104 WEST', '2 STORAGE LANES', 'SWING BRIDGE'] },
  { id: 'guide-104-eb', e: 624035.0, n: 5056099.0, bearingDeg: 108, kind: 'guide', lines: ['19 PORT HOOD', '105 BADDECK', '4 PORT HAWKESBURY'] },
  { id: 'guide-bypass', e: 624414.0, n: 5056022.0, bearingDeg: 336, kind: 'guide', lines: ['TRUNK 19 BYPASS', 'STAY RIGHT', 'NO ROUNDABOUT'] },
  { id: 'guide-105-eb', e: 624348.0, n: 5055992.0, bearingDeg: 128, kind: 'guide', lines: ['HWY 105 EAST', 'BADDECK', 'TRUNK 4 OVERPASS'] },
  // Swing-bridge signal warning signs
  { id: 'sig-warn-105', e: 624658.0, n: 5056082.0, bearingDeg: 220, kind: 'signal-ahead', lines: ['SWING BRIDGE', 'SIGNAL AHEAD'] },
  { id: 'sig-warn-t4', e: 624472.0, n: 5055902.0, bearingDeg: 300, kind: 'signal-ahead', lines: ['SWING BRIDGE', 'SIGNAL AHEAD'] },
  // Overpass vertical clearance signs on both Trunk 4 approaches
  { id: 'clear-t4-nb', e: 624423.0, n: 5055948.0, bearingDeg: 346, kind: 'clearance', lines: ['CLEARANCE', '5.0 m'] },
  { id: 'clear-t4-sb', e: 624405.0, n: 5055992.0, bearingDeg: 166, kind: 'clearance', lines: ['CLEARANCE', '5.0 m'] },
  // Field Street Access Closed barricade sign
  { id: 'field-closed', e: 624584.0, n: 5056066.5, bearingDeg: 108, kind: 'closed', lines: ['ACCESS CLOSED', 'USE OLD VICTORIA RD'] },
];

export const FUTURE_PH = Object.freeze({
  roundabout: ROUNDABOUT,
  overpass: OVERPASS,
  vicSite: VIC_SITE,
  roads: FUTURE_ROADS,
  bypassMedian: BYPASS_MEDIAN_PTS,
  businessSidewalk: BUSINESS_SIDEWALK_PTS,
  multiUsePathNW: MULTI_USE_PATH_NW_PTS,
  signals: FUTURE_SIGNALS,
  splitters: FUTURE_SPLITTER_ISLANDS,
  signs: FUTURE_SIGNS,
  fieldBarricade: { e: 624585.0, n: 5056067.0, bearingRad: (108 * Math.PI) / 180 },
  /** Default vehicle start when loading Future Port Hastings: on Hwy 104 EB facing the new roundabout and overpass. */
  defaultStart: { e: 624130.0, n: 5056080.0, heading: (86 * Math.PI) / 180 },
  /** Bounding box in EPSG:2961 covering all terrain grading, road painting, and canopy clearing. */
  boundsEN: [623710, 5055830, 624695, 5056355] as readonly [number, number, number, number],
  /** Core redevelopment zone inside which obsolete baked rotary/ramp roads are erased before painting new roads. */
  erasePolygonEN: [
    [624140, 5056195],
    [624365, 5056165],
    [624520, 5056125],
    [624649, 5056080],
    [624640, 5055865],
    [624455, 5055880],
    [624305, 5055950],
    [624180, 5056035],
    [624120, 5056105],
  ] as readonly Pt2[],
});

/** Precomputed road segments in EPSG:2961 for fast, allocation-free queries. */
interface Seg2 {
  readonly e0: number; readonly n0: number;
  readonly de: number; readonly dn: number;
  readonly len: number; readonly invLen2: number;
  readonly t0: number; readonly t1: number;
}

interface CompiledRoad {
  readonly spec: FutureRoadSpec;
  readonly segs: readonly Seg2[];
  readonly minE: number; readonly maxE: number;
  readonly minN: number; readonly maxN: number;
}

function compilePolyline(pts: readonly Pt2[]): { segs: Seg2[]; totalLen: number; minE: number; maxE: number; minN: number; maxN: number } {
  const segs: Seg2[] = [];
  let totalLen = 0;
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  const cum: number[] = [0];
  for (let i = 0; i < pts.length; i++) {
    const [e, n] = pts[i];
    if (e < minE) minE = e; if (e > maxE) maxE = e;
    if (n < minN) minN = n; if (n > maxN) maxN = n;
    if (i > 0) {
      totalLen += Math.hypot(e - pts[i - 1][0], n - pts[i - 1][1]);
      cum.push(totalLen);
    }
  }
  const denom = totalLen || 1;
  for (let i = 1; i < pts.length; i++) {
    const e0 = pts[i - 1][0], n0 = pts[i - 1][1];
    const de = pts[i][0] - e0, dn = pts[i][1] - n0;
    const len = Math.hypot(de, dn);
    if (len < 1e-6) continue;
    segs.push({ e0, n0, de, dn, len, invLen2: 1 / (len * len), t0: cum[i - 1] / denom, t1: cum[i] / denom });
  }
  return { segs, totalLen, minE, maxE, minN, maxN };
}

const COMPILED_ROADS: readonly CompiledRoad[] = FUTURE_ROADS.map(spec => {
  const c = compilePolyline(spec.pts);
  return { spec, segs: c.segs, minE: c.minE, maxE: c.maxE, minN: c.minN, maxN: c.maxN };
});
const COMPILED_HWY104 = COMPILED_ROADS.find(r => r.spec.id === 950002)!;
const COMPILED_HWY105 = COMPILED_ROADS.find(r => r.spec.id === 950005)!;
const COMPILED_TRUNK4 = COMPILED_ROADS.find(r => r.spec.id === 950006)!;
const COMPILED_TRUNK4_SB = COMPILED_ROADS.find(r => r.spec.id === 950009)!;
const COMPILED_SIDEWALK = compilePolyline(BUSINESS_SIDEWALK_PTS);
const COMPILED_MUP = compilePolyline(MULTI_USE_PATH_NW_PTS);
const COMPILED_MEDIAN = compilePolyline(BYPASS_MEDIAN_PTS);
const COMPILED_OLD_HWY19_ERASE = compilePolyline(OLD_HWY19_ERASE_PTS);

function nearestOnSegs(segs: readonly Seg2[], e: number, n: number): { dist: number; t: number } {
  let bestD2 = Infinity;
  let bestT = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const f = Math.max(0, Math.min(1, ((e - s.e0) * s.de + (n - s.n0) * s.dn) * s.invLen2));
    const dx = e - (s.e0 + s.de * f);
    const dz = n - (s.n0 + s.dn * f);
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestT = s.t0 + (s.t1 - s.t0) * f;
    }
  }
  return { dist: Math.sqrt(bestD2), t: bestT };
}

function pointInPolygon(poly: readonly Pt2[], e: number, n: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ei = poly[i][0], ni = poly[i][1];
    const ej = poly[j][0], nj = poly[j][1];
    if ((ni > n) !== (nj > n) && e < ((ej - ei) * (n - ni)) / (nj - ni) + ei) inside = !inside;
  }
  return inside;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

/** Project (E, N) into the Highway 105 overpass bridge local frame: u along span, v across. */
export function overpassLocal(e: number, n: number): { u: number; v: number } {
  const de = e - OVERPASS.centerE;
  const dn = n - OVERPASS.centerN;
  return {
    u: de * bridgeUE + dn * bridgeUN,
    v: de * bridgeVE + dn * bridgeVN,
  };
}

/** Raw (unexaggerated) deck surface elevation in metres along bridge longitudinal coordinate u. */
export function overpassDeckRawAt(u: number): number {
  const f = Math.max(-1, Math.min(1, u / (OVERPASS.length * 0.5)));
  return OVERPASS.deckRawAbut + OVERPASS.deckRawCrown * (1 - f * f);
}

/** Convert raw elevation (m) to world Y given terrain exaggeration and sea level. */
export function rawToWorldY(raw: number, exag: number, seaLevel: number): number {
  return raw > seaLevel ? seaLevel + (raw - seaLevel) * exag : raw;
}

/** Exact drivable deck height of the Highway 105 overpass over Trunk 4, or null when off-deck or out of vertical reach. */
export function futureBridgeDeckHeight(
  x: number,
  z: number,
  village: readonly [number, number],
  exag: number,
  seaLevel: number,
  referenceY?: number,
): number | null {
  if (referenceY === undefined || !Number.isFinite(referenceY)) return null;
  const e = x + village[0];
  const n = village[1] - z;
  const { u, v } = overpassLocal(e, n);
  if (Math.abs(u) > OVERPASS.contactHalfLength || Math.abs(v) > OVERPASS.halfWidth) return null;
  const deckY = rawToWorldY(overpassDeckRawAt(u), exag, seaLevel);
  // Only capture vehicles near bridge elevation; cars underneath on Trunk 4 are 6-9 m lower and stay on Trunk 4.
  if (deckY > referenceY + 0.75 || deckY < referenceY - 2.8) return null;
  return deckY;
}

/** Smoothly graded raw ground elevation (m) for the Future Port Hastings interchange. */
export function futureGroundHeight(
  x: number,
  z: number,
  surveyedRaw: number,
  village: readonly [number, number],
): number {
  const e = x + village[0];
  const n = village[1] - z;
  const [bE0, bN0, bE1, bN1] = FUTURE_PH.boundsEN;
  if (e < bE0 || e > bE1 || n < bN0 || n > bN1) return surveyedRaw;

  let h = surveyedRaw;

  // 1. Demolished former VIC regraded terrace.
  const vdx = e - VIC_SITE.centerE;
  const vdz = n - VIC_SITE.centerN;
  const vSin = Math.sin(VIC_SITE.bearingRad), vCos = Math.cos(VIC_SITE.bearingRad);
  const vu = vdx * vSin + vdz * vCos;
  const vv = vdx * vCos - vdz * vSin;
  const vicOver = Math.hypot(Math.max(0, Math.abs(vu) - VIC_SITE.halfLength), Math.max(0, Math.abs(vv) - VIC_SITE.halfWidth));
  if (vicOver < 14) {
    const w = 1 - smoothstep(0, 14, vicOver);
    h += (VIC_SITE.rawElevation - h) * w;
  }

  // 2. Modern roundabout flat circular pad (raw = 19.2 m).
  const rbDist = Math.hypot(e - ROUNDABOUT.e, n - ROUNDABOUT.n);
  if (rbDist < 62) {
    const w = 1 - smoothstep(35, 62, rbDist);
    h += (ROUNDABOUT.rawElevation - h) * w;
  }

  // 2b. Smooth cross-leveled Highway 104 approach grade into the roundabout (eliminates hillside roll and ramp kink).
  if (e >= 624040 && e <= 624260 && n >= 5056055 && n <= 5056145) {
    const near104 = nearestOnSegs(COMPILED_HWY104.segs, e, n);
    if (near104.dist < 18 && near104.t >= 0.62) {
      const alongW = smoothstep(0.62, 0.76, near104.t);
      const acrossW = 1 - smoothstep(7.0, 17.5, near104.dist);
      // Natural ground rises smoothly from ~13.0 m at t=0.66 to 19.2 m at roundabout entry (t=1.0)
      const target104 = 12.8 + (ROUNDABOUT.rawElevation - 12.8) * smoothstep(0.64, 0.96, near104.t);
      h += (target104 - h) * (alongW * acrossW);
    }
  }

  // 2c. Smooth cross-leveled bench for Trunk 4 Southbound past the demolished VIC terrace (keeps road off cliff drop).
  if (e >= 624250 && e <= 624455 && n >= 5055900 && n <= 5056085) {
    const nearSb = nearestOnSegs(COMPILED_TRUNK4_SB.segs, e, n);
    if (nearSb.dist < 18) {
      const acrossW = 1 - smoothstep(5.5, 17.5, nearSb.dist);
      // Smooth grade from 19.2 m at roundabout south leg to 20.1 m at Trunk 4 signal join
      const targetSb = ROUNDABOUT.rawElevation + (20.1 - ROUNDABOUT.rawElevation) * smoothstep(0.05, 0.95, nearSb.t);
      h += (targetSb - h) * acrossW;
    }
  }

  // 2d. Smooth cross-leveled grade along Trunk 4 NB -> Trunk 19 concrete-median bypass (prevents sideways hill roll).
  if (e >= 624140 && e <= 624440 && n >= 5055990 && n <= 5056205) {
    const nearBp = nearestOnSegs(COMPILED_TRUNK4.segs, e, n);
    if (nearBp.dist < 16 && nearBp.t >= 0.44) {
      const acrossW = 1 - smoothstep(5.8, 15.5, nearBp.dist);
      const alongW = smoothstep(0.44, 0.54, nearBp.t) * (1 - smoothstep(0.92, 1.0, nearBp.t));
      // Smoothly climbs from 19.8 m north of underpass up to 22.8 m near Hwy 19 merge
      const targetBp = 19.8 + 3.2 * smoothstep(0.48, 0.94, nearBp.t);
      h += (targetBp - h) * (acrossW * alongW);
    }
  }

  // 3. Highway 105 approach embankments rising smoothly to both bridge abutments (24.8 m raw).
  // Kept strictly outside the clear Trunk 4 underpass portal (|u| >= portalHalfSpan).
  const { u: bu, v: bv } = overpassLocal(e, n);
  if (e >= COMPILED_HWY105.minE - 28 && e <= COMPILED_HWY105.maxE + 28 && n >= COMPILED_HWY105.minN - 28 && n <= COMPILED_HWY105.maxN + 28) {
    const near105 = nearestOnSegs(COMPILED_HWY105.segs, e, n);
    if (near105.dist < 26) {
      // Parametric target elevation along Hwy 105:
      // t=0..0.29 climbs from roundabout (19.2 m) to 24.8 m; t=0.29..0.33 holds flat 24.8 m into west abutment (t~0.315);
      // east abutment is at t~0.407 (bu=+22.5 m), holding 24.8 m -> rising gently to 26.2 m and blending to natural ground by t=0.66.
      const t = near105.t;
      let target: number | null = null;
      let longitudinalWeight = 0;
      if (bu < -OVERPASS.portalHalfSpan && t <= 0.38) {
        const climb = smoothstep(0.02, 0.29, t);
        target = ROUNDABOUT.rawElevation + (OVERPASS.deckRawAbut - ROUNDABOUT.rawElevation) * climb;
        longitudinalWeight = smoothstep(-OVERPASS.portalHalfSpan, -OVERPASS.portalHalfSpan - 5.5, bu);
      } else if (bu > OVERPASS.portalHalfSpan && t >= 0.36 && t <= 0.68) {
        const taper = 1 - smoothstep(0.52, 0.68, t);
        target = OVERPASS.deckRawAbut + (26.2 - OVERPASS.deckRawAbut) * smoothstep(0.42, 0.56, t);
        longitudinalWeight = smoothstep(OVERPASS.portalHalfSpan, OVERPASS.portalHalfSpan + 5.5, bu) * taper;
      }
      if (target !== null && longitudinalWeight > 0) {
        const lateralWeight = 1 - smoothstep(7.5, 25.0, near105.dist);
        h += (target - h) * (lateralWeight * longitudinalWeight);
      }
    }
  }

  // 4. Trunk 4 underpass cut directly beneath the Highway 105 overpass bridge (raw = 18.6 m).
  if (Math.abs(bu) < OVERPASS.portalHalfSpan + 8 && Math.abs(bv) < 75) {
    const nearT4 = nearestOnSegs(COMPILED_TRUNK4.segs, e, n);
    if (nearT4.dist < 18) {
      const alongCut = 1 - smoothstep(14, 62, Math.abs(bv));
      const acrossCut = 1 - smoothstep(6.0, 17.5, nearT4.dist);
      const portalMask = 1 - smoothstep(OVERPASS.portalHalfSpan - 1.5, OVERPASS.portalHalfSpan + 6.5, Math.abs(bu));
      const cutWeight = alongCut * acrossCut * portalMask;
      if (cutWeight > 0) {
        h += (OVERPASS.underpassRaw - h) * cutWeight;
      }
    }
  }

  return h;
}

/** Road-field surface painting for the Future Port Hastings interchange.
 * Replaces obsolete baked rotary/ramp roads inside the redevelopment zone and paints all new roadways and cleared VIC pad. */
export function futureRoadSurface(
  x: number,
  z: number,
  village: readonly [number, number],
): SiteSurface | null {
  const e = x + village[0];
  const n = village[1] - z;
  const [bE0, bN0, bE1, bN1] = FUTURE_PH.boundsEN;
  if (e < bE0 || e > bE1 || n < bN0 || n > bN1) return null;

  // Check nearest new Future Port Hastings road first.
  let bestDist = Infinity;
  let bestHalf = 0;
  let bestKind = 0;
  let bestMargin = Infinity;

  // Roundabout ring (exact analytic circle for razor-sharp circular asphalt!).
  const rbCenterDist = Math.hypot(e - ROUNDABOUT.e, n - ROUNDABOUT.n);
  const rbRingDist = Math.abs(rbCenterDist - ROUNDABOUT.radius);
  if (rbRingDist <= ROUNDABOUT.laneHalfWidth + 1.8) {
    bestDist = rbRingDist;
    bestHalf = ROUNDABOUT.laneHalfWidth;
    bestKind = 1;
    bestMargin = rbRingDist - ROUNDABOUT.laneHalfWidth;
  }

  // Mountable concrete truck apron inside roundabout ring.
  if (rbCenterDist <= ROUNDABOUT.apronOuterRadius + 0.5 && rbCenterDist >= ROUNDABOUT.islandRadius - 0.5) {
    const apronCenter = (ROUNDABOUT.apronOuterRadius + ROUNDABOUT.islandRadius) * 0.5;
    const apronHalf = (ROUNDABOUT.apronOuterRadius - ROUNDABOUT.islandRadius) * 0.5;
    const d = Math.abs(rbCenterDist - apronCenter);
    if (d - apronHalf < bestMargin) {
      bestDist = d;
      bestHalf = apronHalf;
      bestKind = 9; // concrete
      bestMargin = d - apronHalf;
    }
  }

  const { u: bu, v: bv } = overpassLocal(e, n);
  const onOverpassSpan = Math.abs(bu) < OVERPASS.portalHalfSpan + 5.5 && Math.abs(bv) < OVERPASS.halfWidth + 3.0;

  for (let i = 1; i < COMPILED_ROADS.length; i++) {
    const cr = COMPILED_ROADS[i];
    // Skip Highway 105 terrain painting across the bridge gap so Trunk 4 asphalt shows cleanly underneath!
    if (cr.spec.elevatedSpan && onOverpassSpan) continue;
    if (e < cr.minE - 12 || e > cr.maxE + 12 || n < cr.minN - 12 || n > cr.maxN + 12) continue;
    const hit = nearestOnSegs(cr.segs, e, n);
    const hw = cr.spec.widthAt ? cr.spec.widthAt(hit.t) : cr.spec.halfWidth;
    const margin = hit.dist - hw;
    if (hit.dist <= hw + 1.8 && margin < bestMargin) {
      bestDist = hit.dist;
      bestHalf = hw;
      bestKind = cr.spec.kind;
      bestMargin = margin;
    }
  }

  if (bestKind > 0) {
    return { dist: bestDist, half: bestHalf, kind: bestKind, replaceRoad: true };
  }

  // Demolished VIC regraded gravel/earth site (kind 8 = packed yard gravel, outside any new roadway).
  const vdx = e - VIC_SITE.centerE;
  const vdz = n - VIC_SITE.centerN;
  const vSin = Math.sin(VIC_SITE.bearingRad), vCos = Math.cos(VIC_SITE.bearingRad);
  const vu = vdx * vSin + vdz * vCos;
  const vv = vdx * vCos - vdz * vSin;
  const vicOver = Math.hypot(Math.max(0, Math.abs(vu) - (VIC_SITE.halfLength - 6)), Math.max(0, Math.abs(vv) - (VIC_SITE.halfWidth - 4)));
  if (vicOver < 2.5) {
    return { dist: Math.max(0, vicOver), half: 2.2, kind: 8, replaceRoad: true };
  }

  // Erase obsolete baked rotary/ramp asphalt back to grass inside the redevelopment polygon
  // and along the realigned Highway 19 approach up to (but not across) the shared splice tie-in.
  if (pointInPolygon(FUTURE_PH.erasePolygonEN, e, n)) {
    return { dist: 99, half: 0, kind: 0, replaceRoad: true };
  }
  if (
    e >= COMPILED_OLD_HWY19_ERASE.minE - 7
    && e <= COMPILED_OLD_HWY19_ERASE.maxE + 7
    && n >= COMPILED_OLD_HWY19_ERASE.minN - 7
    && n <= COMPILED_OLD_HWY19_ERASE.maxN + 7
    && nearestOnSegs(COMPILED_OLD_HWY19_ERASE.segs, e, n).dist <= 6.5
  ) {
    return { dist: 99, half: 0, kind: 0, replaceRoad: true };
  }

  return null;
}

/** True when trees/canopy should be cleared for the new roadways, roundabout, overpass, sidewalks, or demolished VIC site. */
export function futureExcludesTree(e: number, n: number): boolean {
  const [bE0, bN0, bE1, bN1] = FUTURE_PH.boundsEN;
  if (e < bE0 || e > bE1 || n < bN0 || n > bN1) return false;
  if (Math.hypot(e - ROUNDABOUT.e, n - ROUNDABOUT.n) <= ROUNDABOUT.outerRadius + 8) return true;
  if (pointInPolygon(FUTURE_PH.erasePolygonEN, e, n)) return true;
  // VIC regraded footprint
  const vdx = e - VIC_SITE.centerE, vdz = n - VIC_SITE.centerN;
  const vSin = Math.sin(VIC_SITE.bearingRad), vCos = Math.cos(VIC_SITE.bearingRad);
  if (Math.abs(vdx * vSin + vdz * vCos) <= VIC_SITE.halfLength + 4 && Math.abs(vdx * vCos - vdz * vSin) <= VIC_SITE.halfWidth + 4) return true;
  for (let i = 1; i < COMPILED_ROADS.length; i++) {
    const cr = COMPILED_ROADS[i];
    if (e < cr.minE - 14 || e > cr.maxE + 14 || n < cr.minN - 14 || n > cr.maxN + 14) continue;
    const hit = nearestOnSegs(cr.segs, e, n);
    const hw = cr.spec.widthAt ? cr.spec.widthAt(hit.t) : cr.spec.halfWidth;
    if (hit.dist <= hw + 5.0) return true;
  }
  if (nearestOnSegs(COMPILED_SIDEWALK.segs, e, n).dist <= 4.0) return true;
  if (nearestOnSegs(COMPILED_MUP.segs, e, n).dist <= 3.5) return true;
  return false;
}

/** True when utility poles / old roadside props conflict with the new interchange. */
export function futureExcludesProp(e: number, n: number): boolean {
  return futureExcludesTree(e, n);
}

/** Remove the demolished former VIC buildings (30 & 73) from the surveyed building list. */
export function futureFilterBuildings(buildings: readonly Building[]): Building[] {
  return buildings.filter(b => !VIC_SITE.removedBuildingIds.has(b.id) && !VIC_SITE.removedBuildingIds.has(b.buildingId ?? -1));
}

/** Obsolete baked road IDs replaced inside the Port Hastings interchange zone. */
const REPLACED_ROAD_IDS = new Set<number>([
  32,  // Old Hwy 104 - Hwy 105 Rotary Off
  36,  // Old Hwy 105 NB
  37,  // Old Hwy 105 Ramp SB
  38,  // Old Hwy 105 Rotary
  39,  // Old Hwy 105 SB
  43,  // Old Hwy 19 rotary leg
  44,  // Old Hwy 19 rotary leg
  47,  // Old Exit 1 On Ramp
  49,  // Old Hwy 4 rotary leg
  50,  // Old Hwy 4 rotary leg
  121, // Old rotary connector track
]);

/** Clip a baked road polyline to keep only portions outside the interchange splice bounds. */
function trimRoadOutside(road: Road, keepPoint: (e: number, n: number) => boolean): Road[] {
  const out: Road[] = [];
  let cur: [number, number][] = [];
  for (const pt of road.pts) {
    if (keepPoint(pt[0], pt[1])) {
      cur.push(pt);
    } else {
      if (cur.length >= 2) out.push({ ...road, pts: cur });
      cur = [];
    }
  }
  if (cur.length >= 2) out.push({ ...road, pts: cur });
  return out;
}

/** Replace present-day Port Hastings rotary roads with the Future Port Hastings interchange polylines.
 * Coordinates stay in EPSG:2961 (matching raw `roadData.roads` before `new Roads(...)` converts to world). */
export function futureRoadOverrides(roads: readonly Road[]): Road[] {
  const out: Road[] = [];
  for (const road of roads) {
    if (REPLACED_ROAD_IDS.has(road.id)) continue;
    if (road.id === 34) {
      // Keep only the short western stub between the swing bridge (E=623711) and our Hwy 104 splice (E=623726.5)
      out.push(...trimRoadOutside(road, e => e <= 623728));
      continue;
    }
    if (road.id === 42) {
      // Highway 19: keep NW of splice (N >= 5056333)
      out.push(...trimRoadOutside(road, (_e, n) => n >= 5056333));
      continue;
    }
    if (road.id === 40) {
      // Highway 105: keep NE of splice (N >= 5056114)
      out.push(...trimRoadOutside(road, (_e, n) => n >= 5056114));
      continue;
    }
    if (road.id === 48) {
      // Trunk 4: keep SE of splice (E >= 624672)
      out.push(...trimRoadOutside(road, e => e >= 624672));
      continue;
    }
    if (road.id === 75) {
      // Old Victoria Road: keep north of splice (N >= 5056175)
      out.push(...trimRoadOutside(road, (_e, n) => n >= 5056175));
      continue;
    }
    if (road.id === 21) {
      // Field Street: replaced by open western stub + Access Closed barricade
      continue;
    }
    out.push(road);
  }
  for (const spec of FUTURE_ROADS) {
    out.push({
      id: spec.id,
      name: spec.name,
      kind: spec.kind,
      halfWidth: spec.halfWidth,
      bridge: spec.bridge,
      pts: spec.pts.map(([e, n]): [number, number] => [e, n]),
    });
  }
  return out;
}

// Continuous two-way ambient traffic corridors through Future Port Hastings (EPSG:2961):
// 1. Highway 104 <-> Slip <-> Highway 19 (shifted -1.55 m south across the 2-lane WB storage zone so EB/WB cars stay in painted lanes).
// 2. Highway 105 (past swing-bridge signal) <-> East Connector <-> Trunk 4.
// Both are at-grade and connect map edge to map edge so no ambient car ever stops in a lane at a dead end.
const TRAFFIC_104_19_PTS: readonly Pt2[] = (() => {
  // Highway 104 from swing-bridge splice to slip join, shifted smoothly by -1.55 m across the widened storage section.
  const h104Ctrl: readonly Pt2[] = [
    [623726.5, 5056113.2],
    [623798.5, 5056134.7],
    [623873.3, 5056142.1],
    [623947.8, 5056134.1],
    [624022.2, 5056111.5],
    [624087.3, 5056087.7],
    [624115.2, 5056082.1],
  ];
  const h104Smooth = smoothPolyline(h104Ctrl, 6);
  const h104Shifted: Pt2[] = h104Smooth.map((p, i) => {
    const t = i / Math.max(1, h104Smooth.length - 1);
    const shift = -1.55 * smoothstep(0.06, 0.22, t) * (1 - smoothstep(0.76, 0.96, t));
    if (Math.abs(shift) < 1e-4) return p;
    const prev = h104Smooth[Math.max(0, i - 1)];
    const next = h104Smooth[Math.min(h104Smooth.length - 1, i + 1)];
    const de = next[0] - prev[0], dn = next[1] - prev[1], len = Math.hypot(de, dn) || 1;
    return [p[0] + (-dn / len) * shift, p[1] + (de / len) * shift];
  });
  const slipTo19 = smoothPolyline([
    [624115.2, 5056082.1],
    [624163.8, 5056088.8],
    [624202.0, 5056107.0],
    [624211.0, 5056134.0],
    [624193.0, 5056163.0],
    [624149.3, 5056182.9],
    [624107.4, 5056191.8],
    [624056.3, 5056211.4],
    [624020.0, 5056246.0],
    [623988.0, 5056292.0],
    [623964.5, 5056334.0],
  ], 6);
  return [...h104Shifted, ...slipTo19.slice(1)];
})();

const TRAFFIC_105_4_PTS: readonly Pt2[] = smoothPolyline([
  [624673.3, 5056114.8], // Splice onto road 40 (Highway 105 NE)
  [624647.2, 5056063.3],
  [624604.6, 5056021.4],
  [624564.0, 5055990.3], // Highway 105 / East Connector junction
  [624546.7, 5055958.1],
  [624545.3, 5055921.7],
  [624558.8, 5055891.2],
  [624605.9, 5055876.5], // East Connector / Trunk 4 junction
  [624673.2, 5055845.6], // Splice onto road 48 (Trunk 4 SE)
], 6);

export const FUTURE_TRAFFIC_CORRIDORS: readonly { readonly id: number; readonly name: string; readonly halfWidth: number; readonly pts: readonly Pt2[] }[] = [
  { id: 950101, name: 'Highway 104', halfWidth: 4.5, pts: TRAFFIC_104_19_PTS },
  { id: 950102, name: 'Highway 105', halfWidth: 4.5, pts: TRAFFIC_105_4_PTS },
];

/** Build world-space road list for AmbientTraffic in Future Port Hastings: continuous at-grade highway corridors with no dead ends. */
export function futureTrafficRoads(worldRoads: readonly Road[], village: readonly [number, number]): Road[] {
  const [ve, vn] = village;
  const base = worldRoads.filter(r => r.id < 950000);
  for (const c of FUTURE_TRAFFIC_CORRIDORS) {
    base.push({
      id: c.id,
      name: c.name,
      kind: 1,
      halfWidth: c.halfWidth,
      bridge: false,
      pts: c.pts.map(([e, n]): [number, number] => [e - ve, vn - n]),
    });
  }
  return base;
}

/** Swing-bridge traffic signal phase synchronized directly to the Canso Canal swing bridge cycle. */
export function futureSwingSignalLamp(canalSeconds: number): Lamp {
  const t = ((canalSeconds % CANAL_CYCLE) + CANAL_CYCLE) % CANAL_CYCLE;
  if (t >= CANAL_WARNING && t < 64) return 'red';
  if (t >= CANAL_STOPPING && t < CANAL_WARNING) return 'amber';
  return 'green';
}

/** Build a world-space HeightSolid from an EPSG:2961 center, bearing (radians CW from N), half-extents, and vertical range. */
function makeHeightSolid(
  e: number,
  n: number,
  bearingRad: number,
  half: number,
  halfWidth: number,
  bottom: number,
  top: number,
  village: readonly [number, number],
  underDeck = false,
): HeightSolid {
  const x = e - village[0];
  const z = village[1] - n;
  return {
    x,
    z,
    half,
    halfWidth,
    heading: bearingRad,
    bottom,
    top,
    underDeck,
    ax: Math.sin(bearingRad),
    az: -Math.cos(bearingRad),
  };
}

/** Build all height-aware collision solids for the Future Port Hastings interchange.
 * Overpass parapets collide only at deck elevation; bridge abutments collide only at underpass elevation. */
export function futureSolids(
  village: readonly [number, number],
  exag: number,
  seaLevel: number,
  groundAt: (x: number, z: number) => number | null,
): HeightSolid[] {
  const solids: HeightSolid[] = [];
  const bridgeBearing = Math.atan2(bridgeUE, bridgeUN);
  const deckAbutY = rawToWorldY(OVERPASS.deckRawAbut, exag, seaLevel);
  const deckTopY = rawToWorldY(OVERPASS.deckRawAbut + OVERPASS.deckRawCrown, exag, seaLevel);
  const underY = rawToWorldY(OVERPASS.underpassRaw, exag, seaLevel);

  // 1. Overpass bridge concrete barrier parapets (N and S edges) — active ONLY at deck height!
  for (const side of [-1, 1] as const) {
    const pe = OVERPASS.centerE + bridgeVE * (side * (OVERPASS.driveHalfWidth + 0.3));
    const pn = OVERPASS.centerN + bridgeVN * (side * (OVERPASS.driveHalfWidth + 0.3));
    solids.push(makeHeightSolid(
      pe,
      pn,
      bridgeBearing,
      OVERPASS.contactHalfLength - 1.0,
      0.32,
      deckAbutY - 0.3,
      deckTopY + 1.25,
      village,
      false,
    ));
  }

  // 2. Overpass concrete abutments on west & east sides of Trunk 4 underpass — active ONLY below the girder soffit!
  // Clear 29 m wide portal between abutments (u = +/- 14.5 m); top below girder soffit so pitching trucks on deck never snag.
  for (const end of [-1, 1] as const) {
    const ae = OVERPASS.centerE + bridgeUE * (end * (OVERPASS.portalHalfSpan + 2.4));
    const an = OVERPASS.centerN + bridgeUN * (end * (OVERPASS.portalHalfSpan + 2.4));
    solids.push(makeHeightSolid(
      ae,
      an,
      bridgeBearing,
      2.4,
      OVERPASS.halfWidth + 0.6,
      underY - 2.0,
      deckAbutY - 1.2,
      village,
      true,
    ));
  }

  // 3. Concrete Jersey barrier median separating the Trunk 4 -> Trunk 19 bypass lane from roundabout/Hwy 105.
  for (let i = 0; i < COMPILED_MEDIAN.segs.length; i++) {
    const s = COMPILED_MEDIAN.segs[i];
    const me = s.e0 + s.de * 0.5;
    const mn = s.n0 + s.dn * 0.5;
    const gy = groundAt(me - village[0], village[1] - mn) ?? rawToWorldY(21.5, exag, seaLevel);
    solids.push(makeHeightSolid(
      me,
      mn,
      Math.atan2(s.de, s.dn),
      s.len * 0.5 + 0.15,
      0.36,
      gy - 0.5,
      gy + 0.92,
      village,
    ));
  }

  // 4. Field Street "Access Closed" concrete Jersey barricade.
  const fb = FUTURE_PH.fieldBarricade;
  const fby = groundAt(fb.e - village[0], village[1] - fb.n) ?? rawToWorldY(31.0, exag, seaLevel);
  solids.push(makeHeightSolid(
    fb.e,
    fb.n,
    fb.bearingRad + Math.PI * 0.5,
    3.6,
    0.4,
    fby - 0.5,
    fby + 1.0,
    village,
  ));

  // 5. Swing-bridge traffic signal mast-arm poles (shoulder mounted, clear of travel lanes).
  for (const sig of FUTURE_SIGNALS) {
    const rightE = Math.cos(sig.approachBearing);
    const rightN = -Math.sin(sig.approachBearing);
    const pe = sig.e + rightE * sig.sideOffset;
    const pn = sig.n + rightN * sig.sideOffset;
    const py = groundAt(pe - village[0], village[1] - pn) ?? rawToWorldY(22.0, exag, seaLevel);
    solids.push(makeHeightSolid(pe, pn, 0, 0.25, 0.25, py - 0.5, py + 6.5, village));
  }

  return solids;
}

/** Places menu entries for exploring the Future Port Hastings concept interchange in Just Drive. */
export function futurePortHastingsPlaces(): Place[] {
  const src = ['https://novascotia.ca/tran/highways/highway-104-port-hastings-roundabout.pdf', 'https://news.novascotia.ca/en/2024/10/22/port-hastings-intersection-upgrades'];
  return [
    {
      id: 'future-roundabout',
      area: 'cansocauseway',
      name: 'Future Port Hastings roundabout',
      kind: 'site',
      e: 624266.7,
      n: 5056101.5,
      radius: 95,
      note: 'Proposed modern roundabout replacing the Port Hastings rotary, with splitter islands and standard yield signage.',
      sources: src,
      start: { e: 624130.0, n: 5056080.0, heading: (86 * Math.PI) / 180 },
    },
    {
      id: 'future-overpass',
      area: 'cansocauseway',
      name: 'Trunk 4 overpass (Highway 105 bridge)',
      kind: 'site',
      e: 624414.0,
      n: 5055967.0,
      radius: 80,
      note: 'Proposed Highway 105 bridge spanning over Trunk 4, separating high-speed traffic.',
      sources: src,
      start: { e: 624360.0, n: 5055989.0, heading: (112 * Math.PI) / 180 },
    },
    {
      id: 'future-trunk4-bypass',
      area: 'cansocauseway',
      name: 'Trunk 4 underpass and Trunk 19 bypass',
      kind: 'site',
      e: 624418.0,
      n: 5055945.0,
      radius: 85,
      note: 'Drive past the Trunk 4 swing-bridge signal, under the new bridge, and onto the concrete-median bypass to Trunk 19.',
      sources: src,
      start: { e: 624454.0, n: 5055900.0, heading: (322 * Math.PI) / 180 },
    },
    {
      id: 'future-hwy104-storage',
      area: 'cansocauseway',
      name: 'Highway 104 two-lane causeway storage',
      kind: 'view',
      e: 623948.0,
      n: 5056134.0,
      radius: 90,
      note: 'Expanded two-lane westbound Highway 104 storage heading toward the Canso Causeway swing bridge.',
      sources: src,
      start: { e: 624090.0, n: 5056087.0, heading: (290 * Math.PI) / 180 },
    },
    {
      id: 'future-vic-site',
      area: 'cansocauseway',
      name: 'Former visitor centre site',
      kind: 'site',
      e: 624244.0,
      n: 5056028.0,
      radius: 75,
      note: 'Cleared and regraded footprint where the Port Hastings visitor information centre used to stand.',
      sources: src,
      start: { e: 624295.0, n: 5056015.0, heading: (325 * Math.PI) / 180 },
    },
  ];
}
