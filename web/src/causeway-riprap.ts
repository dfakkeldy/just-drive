import * as THREE from 'three';
import { smooth, type RockSite } from './coast-site';
import { LAND_LIGHT, SUN_SHADOW } from './shaders';
import { towerWidthScale } from './tall-rules';
import { causewayTransmissionLines } from './tall-strait';
import type { Site, SiteSurface, Terrain } from './terrain';

/** Minimal baked road shape needed to locate Highway 104 across the Canso Causeway (EPSG:2961). */
export interface CausewayRoadInput {
  readonly name?: string | null;
  readonly kind: number;
  readonly halfWidth: number;
  readonly bridge: boolean;
  readonly pts: readonly (readonly [number, number])[];
}

export interface RoadEncoding {
  readonly distance: number;
  readonly halfWidth: number;
  readonly zero: number;
}

const DEFAULT_ROAD_ENCODING: RoadEncoding = { distance: 0.1, halfWidth: 0.05, zero: 128 };
const NOOP = () => {};

/** Public-data Canso Causeway bounds (EPSG:2961), measured from the baked NRCan DTM, NS/OSM Highway 104 line and 5 Dec 2026 drive footage. */
export const CAUSEWAY_SPAN = {
  /** West shore where the NW rockfill berm meets the Strait of Canso east of the Auld's Cove pullout. */
  nwMinE: 622612,
  /** East limit of the NW rockfill berm west of the canal access turnoff and weather mast. */
  nwMaxE: 623558,
  /** West shore where the SE rockfill slope leaves Auld's Cove mainland into the Strait. */
  seMinE: 622755,
  /** East limit of the SE rockfill slope at the Canso Canal south seawall. */
  seMaxE: 623618,
  /** Lateral rockfill reach (metres from Highway 104 centreline; waterlines lie at ~20–27 m). */
  nwMaxLat: 34,
  seMaxLat: 38,
  /** Maximum unexaggerated ground height (metres) for causeway rockfill; keeps higher shores and the canal mound grass. */
  maxRawHeight: 6.0,
  /** West-to-east span where parallel Railroad steals Highway 104 road-field texels (Auld's Cove approach + causeway). */
  roadRepairMinE: 622290,
  roadRepairMaxE: 623622,
  /** Wooden distribution pole exclusion span across the causeway, swing bridge and Port Hastings approach; real shore poles stay. */
  poleMinE: 622595,
  poleMaxE: 623930,
  poleNwMax: 12,
  poleSeMax: 20,
} as const;

const RIPRAP_AREAS = new Set(['cansocauseway', 'pointtupper']);
const BIN_SIZE = 16;
const BIN_PAD = 45;

interface PolyIndex {
  readonly ax: Float64Array;
  readonly ay: Float64Array;
  readonly dx: Float64Array;
  readonly dy: Float64Array;
  readonly invLen2: Float64Array;
  readonly minE: number;
  readonly maxE: number;
  readonly minN: number;
  readonly maxN: number;
  readonly binStart: Int32Array;
  readonly binEnd: Int32Array;
  readonly binMinN: Float64Array;
  readonly binMaxN: Float64Array;
  readonly binCount: number;
}

interface Hit {
  signed: number;
  absDist: number;
  eAt: number;
  nAt: number;
}

function buildIndex(points: readonly (readonly [number, number])[]): PolyIndex {
  const nSeg = Math.max(0, points.length - 1);
  const ax = new Float64Array(nSeg);
  const ay = new Float64Array(nSeg);
  const dx = new Float64Array(nSeg);
  const dy = new Float64Array(nSeg);
  const invLen2 = new Float64Array(nSeg);
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (let i = 0; i < nSeg; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    ax[i] = x0; ay[i] = y0;
    const vx = x1 - x0, vy = y1 - y0, l2 = vx * vx + vy * vy;
    dx[i] = vx; dy[i] = vy; invLen2[i] = l2 > 1e-12 ? 1 / l2 : 0;
    minE = Math.min(minE, x0, x1); maxE = Math.max(maxE, x0, x1);
    minN = Math.min(minN, y0, y1); maxN = Math.max(maxN, y0, y1);
  }
  const binCount = Math.max(1, Math.ceil((maxE - minE) / BIN_SIZE) + 1);
  const binStart = new Int32Array(binCount).fill(nSeg);
  const binEnd = new Int32Array(binCount).fill(0);
  const binMinN = new Float64Array(binCount).fill(Infinity);
  const binMaxN = new Float64Array(binCount).fill(-Infinity);
  for (let i = 0; i < nSeg; i++) {
    const lo = Math.min(ax[i], ax[i] + dx[i]) - BIN_PAD;
    const hi = Math.max(ax[i], ax[i] + dx[i]) + BIN_PAD;
    const loN = Math.min(ay[i], ay[i] + dy[i]) - BIN_PAD;
    const hiN = Math.max(ay[i], ay[i] + dy[i]) + BIN_PAD;
    const b0 = Math.max(0, Math.floor((lo - minE) / BIN_SIZE));
    const b1 = Math.min(binCount - 1, Math.floor((hi - minE) / BIN_SIZE));
    for (let b = b0; b <= b1; b++) {
      if (i < binStart[b]) binStart[b] = i;
      if (i + 1 > binEnd[b]) binEnd[b] = i + 1;
      if (loN < binMinN[b]) binMinN[b] = loN;
      if (hiN > binMaxN[b]) binMaxN[b] = hiN;
    }
  }
  return { ax, ay, dx, dy, invLen2, minE, maxE, minN, maxN, binStart, binEnd, binMinN, binMaxN, binCount };
}

/** Exact nearest point and signed lateral offset (same sign as 25_bake_road_fields.py: positive on right/SE). */
function queryIndex(idx: PolyIndex, e: number, n: number, out: Hit): boolean {
  if (e < idx.minE - BIN_PAD || e > idx.maxE + BIN_PAD || n < idx.minN - BIN_PAD || n > idx.maxN + BIN_PAD) return false;
  const b = Math.max(0, Math.min(idx.binCount - 1, Math.floor((e - idx.minE) / BIN_SIZE)));
  if (n < idx.binMinN[b] || n > idx.binMaxN[b]) return false;
  const start = idx.binStart[b], end = idx.binEnd[b];
  if (start >= end) return false;
  let bestD2 = Infinity, bestI = -1, bestT = 0;
  for (let i = start; i < end; i++) {
    const inv = idx.invLen2[i];
    if (inv === 0) continue;
    const px = e - idx.ax[i], py = n - idx.ay[i];
    const dxi = idx.dx[i], dyi = idx.dy[i];
    const t = Math.max(0, Math.min(1, (px * dxi + py * dyi) * inv));
    const rx = px - t * dxi, ry = py - t * dyi;
    const d2 = rx * rx + ry * ry;
    if (d2 < bestD2) { bestD2 = d2; bestI = i; bestT = t; }
  }
  if (bestI < 0) return false;
  const dist = Math.sqrt(bestD2);
  const cross = idx.dx[bestI] * (n - idx.ay[bestI]) - idx.dy[bestI] * (e - idx.ax[bestI]);
  out.absDist = dist;
  out.signed = cross > 0 ? -dist : dist;
  out.eAt = idx.ax[bestI] + bestT * idx.dx[bestI];
  out.nAt = idx.ay[bestI] + bestT * idx.dy[bestI];
  return true;
}

/**
 * Canso Causeway rock armour slopes, overhead-wire canopy clearing, Highway 104 / Railroad edge repair
 * and wooden distribution pole exclusion for `cansocauseway` and `pointtupper`.
 *
 * Uses the area's own baked Highway 104 centerline without modifying ground heights or requiring a land rebake.
 */
export class CausewaySite implements Site, RockSite {
  readonly riprap = true;
  readonly roadPaint = true;
  readonly roadField = false as const;
  readonly samplesTerrain = false as const;
  readonly box: [number, number, number, number];
  readonly riprapBox: [number, number, number, number];
  readonly hwPts: readonly (readonly [number, number])[];
  readonly eastHwPts: readonly (readonly [number, number])[];
  readonly railPts: readonly (readonly [number, number])[];
  readonly hwHalfWidth: number;
  private readonly roadIndex: PolyIndex;
  private readonly railIndex: PolyIndex | null;
  private readonly poleIndex: PolyIndex;
  private readonly halfWidth: number;
  private readonly roadSign: 1 | -1;
  private readonly roadEncoding: RoadEncoding;
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastValid = false;
  private readonly lastHit: Hit = { signed: 0, absDist: Infinity, eAt: 0, nAt: 0 };
  private readonly railHit: Hit = { signed: 0, absDist: Infinity, eAt: 0, nAt: 0 };
  private readonly poleHit: Hit = { signed: 0, absDist: Infinity, eAt: 0, nAt: 0 };

  static forArea(
    areaId: string,
    roads: readonly CausewayRoadInput[],
    village: readonly [number, number],
    roadEncoding?: Partial<RoadEncoding>,
  ): CausewaySite | null {
    if (!RIPRAP_AREAS.has(areaId)) return null;
    const hw = roads.find(r => r.name === 'Highway 104' && !r.bridge &&
      r.pts.some(([e, n]) => e >= 622800 && e <= 623500 && n >= 5055400 && n <= 5056050));
    if (!hw) return null;
    const bridge = roads.find(r => r.name === 'Highway 104' && r.bridge &&
      r.pts.some(([e, n]) => e >= 623620 && e <= 623720 && n >= 5056070 && n <= 5056120));
    const eastHw = roads.find(r => r.name === 'Highway 104' && !r.bridge &&
      r.pts.some(([e, n]) => e >= 623710 && e <= 623960 && n >= 5056080 && n <= 5056200));
    const rail = roads.find(r => r.name === 'Railroad' &&
      r.pts.some(([e, n]) => e >= 622800 && e <= 623500 && n >= 5055400 && n <= 5056050));
    const hwPts = hw.pts.filter(([e, n]) => e >= CAUSEWAY_SPAN.roadRepairMinE - 40 && e <= CAUSEWAY_SPAN.roadRepairMaxE + 40 && n >= 5055320 && n <= 5056140);
    if (hwPts.length < 2) return null;
    // Keep west-to-east vertex order so positive signed distance is consistently the SE (Strait/rail) side.
    const reversed = hwPts[0][0] > hwPts[hwPts.length - 1][0];
    const ordered = reversed ? [...hwPts].reverse() : hwPts;
    const rawEast = eastHw?.pts.filter(([e, n]) => e >= 623705 && e <= 623980 && n >= 5056080 && n <= 5056200) ?? [];
    const eastOrdered = rawEast.length >= 2 && rawEast[0][0] > rawEast[rawEast.length - 1][0] ? [...rawEast].reverse() : rawEast;
    const rawRail = rail?.pts.filter(([e, n]) => e >= CAUSEWAY_SPAN.roadRepairMinE - 40 && e <= CAUSEWAY_SPAN.roadRepairMaxE + 40 && n >= 5055320 && n <= 5056140) ?? [];
    const railPts = rawRail.length >= 2 && rawRail[0][0] > rawRail[rawRail.length - 1][0] ? [...rawRail].reverse() : rawRail;
    const polePts: (readonly [number, number])[] = [...ordered];
    const appendOrdered = (pts: readonly (readonly [number, number])[]) => {
      if (pts.length < 2) return;
      const ord = pts[0][0] <= pts[pts.length - 1][0] ? pts : [...pts].reverse();
      for (const p of ord) {
        const prev = polePts[polePts.length - 1];
        if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.1) polePts.push(p);
      }
    };
    if (bridge) appendOrdered(bridge.pts);
    if (eastOrdered.length >= 2) appendOrdered(eastOrdered);
    const encoding: RoadEncoding = {
      distance: roadEncoding?.distance ?? DEFAULT_ROAD_ENCODING.distance,
      halfWidth: roadEncoding?.halfWidth ?? DEFAULT_ROAD_ENCODING.halfWidth,
      zero: roadEncoding?.zero ?? DEFAULT_ROAD_ENCODING.zero,
    };
    return new CausewaySite(ordered, polePts, hw.halfWidth, village, reversed ? -1 : 1, railPts.length >= 2 ? railPts : null, encoding, eastOrdered);
  }

  constructor(
    hwPts: readonly (readonly [number, number])[],
    polePts: readonly (readonly [number, number])[],
    halfWidth: number,
    readonly village: readonly [number, number],
    roadSign: 1 | -1 = 1,
    railPts: readonly (readonly [number, number])[] | null = null,
    roadEncoding: RoadEncoding = DEFAULT_ROAD_ENCODING,
    eastHwPts: readonly (readonly [number, number])[] = [],
  ) {
    this.hwPts = hwPts;
    this.eastHwPts = eastHwPts;
    this.railPts = railPts ?? [];
    this.hwHalfWidth = halfWidth;
    this.roadIndex = buildIndex(hwPts);
    this.railIndex = railPts ? buildIndex(railPts) : null;
    this.poleIndex = buildIndex(polePts);
    this.halfWidth = halfWidth;
    this.roadSign = roadSign;
    this.roadEncoding = roadEncoding;
    const [ve, vn] = village;
    const pad = 42;
    this.box = [
      this.roadIndex.minE - pad - ve,
      vn - (this.roadIndex.maxN + pad),
      this.roadIndex.maxE + pad - ve,
      vn - (this.roadIndex.minN - pad),
    ];
    this.riprapBox = [
      CAUSEWAY_SPAN.nwMinE - pad - ve,
      vn - (this.roadIndex.maxN + pad),
      CAUSEWAY_SPAN.seMaxE + pad - ve,
      vn - (5055350 - pad),
    ];
  }

  private sampleWorld(x: number, z: number): boolean {
    if (x !== this.lastX || z !== this.lastZ) {
      this.lastX = x;
      this.lastZ = z;
      this.lastValid = queryIndex(this.roadIndex, x + this.village[0], this.village[1] - z, this.lastHit);
    }
    return this.lastValid;
  }

  contains(x: number, z: number): boolean {
    return x >= this.riprapBox[0] && x <= this.riprapBox[2] && z >= this.riprapBox[1] && z <= this.riprapBox[3];
  }

  /** Cover both the riprap span and the road-edge repair span so `prepareMesh` runs on every overlapping tile. */
  intersects(x: number, z: number, size: number): boolean {
    return x + size >= this.box[0] && x <= this.box[2] && z + size >= this.box[1] && z <= this.box[3];
  }

  affectsTile(x: number, z: number, size: number): boolean {
    return x + size >= this.box[0] && x <= this.box[2] && z + size >= this.box[1] && z <= this.box[3];
  }

  /** Keep the surveyed LiDAR causeway embankment shape unchanged. */
  height(_x: number, _z: number, surveyed: number): number {
    return surveyed;
  }

  /** Full causeway embankment mask [0..1] (including road/rail crest) used to clear bogus overhead-wire DSM canopy. */
  private embankmentWeight(east: number, north: number, rawHeight: number): number {
    const hit = this.sampleWorld(east - this.village[0], this.village[1] - north) ? this.lastHit : null;
    if (!hit) return 0;
    const s = hit.signed;
    const eAt = hit.eAt;
    const nwEnd = smooth(CAUSEWAY_SPAN.nwMinE - 8, CAUSEWAY_SPAN.nwMinE + 12, eAt)
      * (1 - smooth(CAUSEWAY_SPAN.nwMaxE - 9, CAUSEWAY_SPAN.nwMaxE + 7, eAt));
    const seEnd = smooth(CAUSEWAY_SPAN.seMinE - 10, CAUSEWAY_SPAN.seMinE + 13, eAt)
      * (1 - smooth(CAUSEWAY_SPAN.seMaxE - 10, CAUSEWAY_SPAN.seMaxE + 4, eAt));
    const endFade = nwEnd + (seEnd - nwEnd) * smooth(-3, 3, s);
    if (endFade <= 0.001) return 0;
    const latFade = s < 0
      ? 1 - smooth(CAUSEWAY_SPAN.nwMaxLat - 6, CAUSEWAY_SPAN.nwMaxLat + 2, -s)
      : 1 - smooth(CAUSEWAY_SPAN.seMaxLat - 6, CAUSEWAY_SPAN.seMaxLat + 2, s);
    if (latFade <= 0.001) return 0;
    const heightFade = 1 - smooth(CAUSEWAY_SPAN.maxRawHeight - 0.4, CAUSEWAY_SPAN.maxRawHeight + 0.6, rawHeight);
    return endFade * latFade * heightFade;
  }

  /**
   * Riprap armour weight [0..1] strictly on the causeway side slopes between the road shoulders / rail bed
   * and the waterline, keeping Highway 104 asphalt and the gravel rail bed flat and unperturbed.
   */
  riprapWeight(east: number, north: number, rawHeight: number): number {
    const emb = this.embankmentWeight(east, north, rawHeight);
    if (emb <= 0.001) return 0;
    // Stay clear of Highway 104 asphalt (3.6 m) so rock normals never bleed onto the road or white edge stripe,
    // while meeting the roughened gravel shoulder cleanly with no olive grass seam between them.
    const hwClear = smooth(this.halfWidth + 0.5, this.halfWidth + 1.5, this.lastHit.absDist);
    if (hwClear <= 0.001) return 0;
    // Also stay clear of the gravel Railroad bed running along the SE side of the causeway.
    let railClear = 1;
    if (this.lastHit.signed > 0 && this.railIndex && queryIndex(this.railIndex, east, north, this.railHit)) {
      railClear = smooth(2.15, 2.85, this.railHit.absDist);
      if (railClear <= 0.001) return 0;
    }
    return emb * hwClear * railClear;
  }

  /** Unsigned horizontal distance (metres) to the parallel Railroad centreline, or Infinity when absent. */
  railDistance(east: number, north: number): number {
    if (!this.railIndex || !queryIndex(this.railIndex, east, north, this.railHit)) return Infinity;
    return this.railHit.absDist;
  }

  /** Nearest Highway 104 distance (metres) for boulder clearance checks. */
  highwayDistance(east: number, north: number): number {
    if (!queryIndex(this.roadIndex, east, north, this.lastHit)) return Infinity;
    this.lastX = east - this.village[0];
    this.lastZ = this.village[1] - north;
    this.lastValid = true;
    return this.lastHit.absDist;
  }

  weights(x: number, z: number, rawHeight: number, _slope: number): [number, number, number, number] {
    if (!this.contains(x, z)) return [0, 0, 0, 0];
    return [0, 0, 0, this.riprapWeight(x + this.village[0], this.village[1] - z, rawHeight)];
  }

  /** Clear bogus LiDAR DSM overhead-wire/tower canopy returns and stray trees across the entire rockfill causeway. */
  treeAllowed(x: number, z: number, rawHeight: number, _slope: number): boolean {
    if (!this.contains(x, z)) return true;
    return this.embankmentWeight(x + this.village[0], this.village[1] - z, rawHeight) < 0.05;
  }

  clearCanopy(x: number, z: number): boolean {
    if (!this.contains(x, z) || !this.sampleWorld(x, z)) return false;
    const { signed: s, eAt } = this.lastHit;
    if (s < 0) return eAt >= CAUSEWAY_SPAN.nwMinE && eAt <= CAUSEWAY_SPAN.nwMaxE && -s <= CAUSEWAY_SPAN.nwMaxLat;
    return eAt >= CAUSEWAY_SPAN.seMinE && eAt <= CAUSEWAY_SPAN.seMaxE && s <= CAUSEWAY_SPAN.seMaxLat;
  }

  /** Canopy exclusion callback for `terrain.canopyExcludes`, clearing both per-sample and averaged hull canopy. */
  readonly excludesCanopy = (east: number, north: number): boolean =>
    this.clearCanopy(east - this.village[0], this.village[1] - north);

  /**
   * Leave CPU road-contact bytes untouched so `surfaceAt` preserves baked Highway 104 and Railroad contact
   * measurements on both sides of the lane boundary; visual road-edge repair runs strictly on the GPU texture copy.
   */
  surface(_x: number, _z: number): SiteSurface | null {
    return null;
  }

  /**
   * Encode Highway 104's exact signed distance into the GPU texture's unused alpha channel (`1..255`, zero at `128`,
   * 0.15 m per step = +/-19.05 m range covering L8..L5 interpolation footprints; `0` outside the repair span) while
   * leaving all RGB channels (including parallel Railroad distance and half-width) and CPU `t.road` 100% unmodified.
   */
  repairRoadBytes(src: Uint8Array, x0: number, z0: number, mpp: number, size = 257): Uint8Array {
    const out = src.slice();
    // Clear alpha everywhere first because 3-channel RGB road PNGs decode with alpha = 255.
    for (let k = 3; k < out.length; k += 4) out[k] = 0;
    if (x0 + (size - 1) * mpp < this.box[0] || x0 > this.box[2] || z0 + (size - 1) * mpp < this.box[1] || z0 > this.box[3]) return out;
    const endPad = mpp * Math.SQRT2 + 1.0;
    const alphaStep = 0.15;
    const maxDist = 18.5;
    const zero = this.roadEncoding.zero;
    for (let b = 0; b < size; b++) {
      const z = z0 + b * mpp;
      if (z < this.box[1] || z > this.box[3]) continue;
      for (let a = 0; a < size; a++) {
        const x = x0 + a * mpp;
        if (x < this.box[0] || x > this.box[2]) continue;
        if (!this.sampleWorld(x, z)) continue;
        const { absDist, signed, eAt } = this.lastHit;
        if (absDist > maxDist) continue;
        if (eAt < CAUSEWAY_SPAN.roadRepairMinE - endPad || eAt > CAUSEWAY_SPAN.roadRepairMaxE + endPad) continue;
        const k = (b * size + a) * 4;
        out[k + 3] = Math.max(1, Math.min(255, zero + Math.round((signed * this.roadSign) / alphaStep)));
      }
    }
    return out;
  }

  prepareMesh(mesh: THREE.Mesh): void {
    const mat = mesh.material as THREE.ShaderMaterial;
    if (mat.defines?.LOW) mesh.onBeforeRender = NOOP;
    if (mat.defines?.SITE_GRAVEL) return;
    const roadTex = mat.uniforms?.tRoad?.value as THREE.DataTexture | undefined;
    const data = roadTex?.image?.data as Uint8Array | undefined;
    if (!roadTex || !data || roadTex.image.width !== 257 || roadTex.image.height !== 257) return;
    // Skip the shared empty `noRoad` texture (all zero bytes) on tiles without baked road data.
    let hasRoad = false;
    for (let k = 2; k < data.length; k += 4) if (data[k] > 0) { hasRoad = true; break; }
    if (!hasRoad) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const mpp = Number(mat.uniforms.texel?.value ?? 1);
    roadTex.image.data = this.repairRoadBytes(data, pos.getX(0), pos.getZ(0), mpp, 257);
    roadTex.needsUpdate = true;
  }

  /** Exclude wooden roadside distribution poles along the Canso Causeway and swing bridge; keep shore poles. */
  readonly excludesPole = (east: number, north: number): boolean => {
    if (east < CAUSEWAY_SPAN.poleMinE - 25 || east > CAUSEWAY_SPAN.poleMaxE + 25) return false;
    if (!queryIndex(this.poleIndex, east, north, this.poleHit)) return false;
    const { signed, eAt } = this.poleHit;
    return eAt >= CAUSEWAY_SPAN.poleMinE && eAt <= CAUSEWAY_SPAN.poleMaxE
      && signed >= -CAUSEWAY_SPAN.poleNwMax && signed <= CAUSEWAY_SPAN.poleSeMax;
  };
}

/** Causeway transmission tower base footprints derived from the same line data and width scale used by `TallLandmarks`. */
export interface CausewayTowerFootprint {
  readonly e: number;
  readonly n: number;
  readonly half: number;
}

const CAUSEWAY_TOWER_BOX: readonly [number, number, number, number] = [622500, 5055200, 623800, 5056300];
let cachedTowerFootprints: readonly CausewayTowerFootprint[] | null = null;
export function causewayTowerFootprints(): readonly CausewayTowerFootprint[] {
  if (!cachedTowerFootprints) {
    const out: CausewayTowerFootprint[] = [];
    for (const line of causewayTransmissionLines(CAUSEWAY_TOWER_BOX)) {
      for (const t of line.towers) {
        out.push({ e: t.e, n: t.n, half: towerWidthScale(t.height, t.kind) * 0.13 });
      }
    }
    cachedTowerFootprints = out;
  }
  return cachedTowerFootprints;
}

const CAUSEWAY_BOULDER_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute vec4 aRock;
varying vec3 vWorld, vNormal, vLocal, vBase;
varying vec4 vRock;
void main() {
  mat4 world = modelMatrix * instanceMatrix;
  vec4 w = world * vec4(position, 1.0);
  mat3 basis = mat3(world);
  vNormal = normalize(basis * (normal / vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]))));
  vLocal = position; vWorld = w.xyz; vBase = world[3].xyz; vRock = aRock;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <clipping_planes_vertex>
}
`;

const CAUSEWAY_BOULDER_FRAG = /* glsl */ `
#include <common>
#include <packing>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
${LAND_LIGHT}
${SUN_SHADOW}
uniform float coastExag;
varying vec3 vWorld, vNormal, vLocal, vBase;
varying vec4 vRock;
void main() {
  #include <clipping_planes_fragment>
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormal);
  float faceHash = hash(floor(vBase.xz * 0.5) + floor(n * 3.5).xz + floor(n.y * 3.5));
  vec3 cD = vec3(0.088, 0.094, 0.098), cM = vec3(0.186, 0.195, 0.188), wG = vec3(0.242, 0.232, 0.214), oR = vec3(0.270, 0.198, 0.156), pG = vec3(0.325, 0.320, 0.298);
  float t = vRock.x;
  vec3 mineral = t < 0.34 ? mix(cD, cM, t / 0.34) : t < 0.72 ? mix(cM, wG, (t - 0.34) / 0.38) : t < 0.88 ? mix(wG, oR, (t - 0.72) / 0.16) : mix(oR, pG, (t - 0.88) / 0.12);
  mineral = mix(mineral, mix(cD, wG, vRock.y), 0.24) * vRock.z * (0.86 + 0.26 * faceHash);
#ifdef LOW
  mineral *= 0.82 + 0.32 * (0.5 + 0.5 * sin(vWorld.x * 6.7 + vWorld.y * 5.3) * cos(vWorld.z * 7.1 - vWorld.y * 4.9));
#else
  float gMed = vnoise(vWorld.xz * 3.8 + vWorld.y * 3.1);
  mineral *= 0.70 + 0.38 * gMed + 0.24 * vnoise(vWorld.xz * 14.0 - vWorld.y * 11.0);
  vec2 bp = vWorld.xz * 5.6 + vec2(vWorld.y * 4.1, -vWorld.y * 3.3);
  n = normalize(n + vec3(vnoise(bp + vec2(0.18, 0.0)) - vnoise(bp - vec2(0.18, 0.0)), (gMed - 0.5) * 0.32, vnoise(bp + vec2(0.0, 0.18)) - vnoise(bp - vec2(0.0, 0.18))) * 0.85);
#endif
  mineral *= mix(0.44, 1.0, smoothstep(-0.35, 0.28, vLocal.y)) * mix(0.36, 1.0, smoothstep(seaLevel + 0.08, seaLevel + 1.15, seaLevel + (vWorld.y - seaLevel) / coastExag));
  float diff = max(dot(n, sunDir), 0.0);
#ifdef SHADOWS
  diff *= sunShadow(vWorld);
#endif
  vec3 light = sunColor * diff + skyColor * (0.65 + 0.55 * n.y) + sunColor * vec3(0.060, 0.050, 0.035);
  vec3 col=applyFog(mineral*light,vWorld,cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface CausewayBoulderCandidate {
  readonly e: number;
  readonly n: number;
  readonly x: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
  readonly footR: number;
  readonly minLocalY: number;
  readonly maxLocalY: number;
  readonly tone: number;
  readonly warmth: number;
  readonly bright: number;
}

let cachedQuarryVerts: readonly (readonly [number, number, number])[] | null = null;

/** Build a watertight, flat-shaded 20-triangle angular quarried riprap stone with an embedded skirt. */
export function buildQuarryBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const cache = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i), oy = pos.getY(i), oz = pos.getZ(i);
    const key = `${Math.round(ox * 1000)},${Math.round(oy * 1000)},${Math.round(oz * 1000)}`;
    let v = cache.get(key);
    if (!v) {
      const h1 = Math.sin(ox * 12.9898 + oy * 78.233 + oz * 37.719) * 43758.5453;
      const h2 = Math.sin(ox * 39.346 + oy * 11.135 + oz * 83.155) * 24634.6345;
      const h3 = Math.sin(ox * 73.156 + oy * 52.235 + oz * 19.742) * 19283.7465;
      const r1 = (h1 - Math.floor(h1)) - 0.5;
      const r2 = (h2 - Math.floor(h2)) - 0.5;
      const r3 = (h3 - Math.floor(h3)) - 0.5;
      const vx = Math.max(-0.88, Math.min(0.95, ox * (1.04 + 0.34 * r1)));
      const vz = Math.max(-0.90, Math.min(0.84, oz * (0.94 + 0.34 * r2)));
      const vy = oy < -0.15 ? -0.68 + 0.14 * r3 : Math.min(0.74, oy * (0.68 + 0.26 * r3) + 0.06 * r1);
      v = [vx, vy, vz];
      cache.set(key, v);
    }
    pos.setXYZ(i, v[0], v[1], v[2]);
  }
  if (!cachedQuarryVerts) cachedQuarryVerts = [...cache.values()];
  geo.computeVertexNormals();
  return geo;
}

function quarryUniqueVertices(): readonly (readonly [number, number, number])[] {
  if (!cachedQuarryVerts) { const g = buildQuarryBoulderGeometry(); g.dispose(); }
  return cachedQuarryVerts!;
}

/**
 * Single-draw instanced angular quarried riprap stones seated onto the drawn Canso Causeway embankment mesh.
 * Tracks local causeway tile coverage via `terrain.drawnOver` and culls outside 1400 m (0 rock draws at `pointtupper-start`).
 */
export class CausewayBoulders {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  readonly candidates: readonly CausewayBoulderCandidate[];
  readonly capacity: number;
  readonly low: boolean;
  placed = 0;
  enabled = true;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private stamp = '';
  private shadowBound = false;

  constructor(readonly site: CausewaySite, private readonly terrain: Terrain, low = terrain.low) {
    this.low = low;
    this.group.name = 'Causeway riprap armour';
    this.capacity = low ? 1250 : 3200;
    this.candidates = CausewayBoulders.generateCandidates(site, low);
    const geo = buildQuarryBoulderGeometry();
    geo.setAttribute('aRock', new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4));
    const mat = new THREE.ShaderMaterial({
      clipping: true,
      vertexShader: CAUSEWAY_BOULDER_VERT,
      fragmentShader: CAUSEWAY_BOULDER_FRAG,
      defines: low ? { LOW: 1 } : { SHADOWS: 1 },
      uniforms: {
        ...terrain.uniforms,
        coastExag: { value: terrain.exag },
        tShadow: { value: null },
        shadowOn: { value: 0 },
        shadowMatrix: { value: new THREE.Matrix4() },
        shadowTexel: { value: new THREE.Vector2(1, 1) },
      },
    });
    terrain.night?.applyCoast(mat);
    this.mesh = new THREE.InstancedMesh(geo, mat, this.capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = true;
    // Main view and desktop planar mirror only; never add an extra shadow-map draw.
    this.mesh.userData.shadowSet = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  static generateCandidates(site: CausewaySite, low: boolean): CausewayBoulderCandidate[] {
    const pts = site.hwPts;
    if (pts.length < 2) return [];
    const [ve, vn] = site.village;
    const towers = causewayTowerFootprints();
    const verts = quarryUniqueVertices();
    const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
    const tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpV = new THREE.Vector3();
    const out: CausewayBoulderCandidate[] = [];
    let seed = 19550813;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const step = low ? 2.45 : 1.65;
    const tryAdd = (e: number, n: number, sx: number, sy: number, sz: number) => {
      const yaw = rand() * Math.PI * 2;
      const pitch = (rand() - 0.5) * 0.55;
      const roll = (rand() - 0.5) * 0.55;
      const tone = rand(), warmth = rand(), bright = 0.72 + 0.56 * rand();
      // Measure exact rotated footprint radius, vertical bounds, and max horizontal span (enforcing 0.5-2.0 m riprap).
      tmpE.set(pitch, yaw, roll);
      tmpQ.setFromEuler(tmpE);
      tmpS.set(sx, sy, sz);
      tmpM.compose(tmpP, tmpQ, tmpS);
      let footR = 0, minLocalY = Infinity, maxLocalY = -Infinity;
      const rxz: [number, number][] = [];
      for (const [vx, vy, vz] of verts) {
        tmpV.set(vx, vy, vz).applyMatrix4(tmpM);
        rxz.push([tmpV.x, tmpV.z]);
        const hr = Math.hypot(tmpV.x, tmpV.z);
        if (hr > footR) footR = hr;
        if (tmpV.y < minLocalY) minLocalY = tmpV.y;
        if (tmpV.y > maxLocalY) maxLocalY = tmpV.y;
      }
      let maxSpan2 = 0;
      for (let a = 0; a < rxz.length; a++) {
        for (let b = a + 1; b < rxz.length; b++) {
          const d2 = (rxz[a][0] - rxz[b][0]) ** 2 + (rxz[a][1] - rxz[b][1]) ** 2;
          if (d2 > maxSpan2) maxSpan2 = d2;
        }
      }
      const maxSpan = Math.sqrt(maxSpan2);
      if (maxSpan < 0.50 || maxSpan > 2.00) return;
      if (site.highwayDistance(e, n) - footR < site.hwHalfWidth + 1.15) return;
      if (site.railDistance(e, n) - footR < 3.05) return;
      for (const t of towers) {
        if (Math.hypot(e - t.e, n - t.n) < t.half * Math.SQRT2 + footR + 0.15) return;
      }
      out.push({ e, n, x: e - ve, z: vn - n, sx, sy, sz, yaw, pitch, roll, footR, minLocalY, maxLocalY, tone, warmth, bright });
    };

    let carry = 0;
    let stationIdx = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const dx = x1 - x0, dy = y1 - y0;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 1e-4) continue;
      const tx = dx / segLen, ty = dy / segLen;
      // Right-hand (SE) unit normal matching positive signed distance in CausewaySite.
      const rx = ty, ry = -tx;
      let d = carry;
      while (d < segLen) {
        const ce = x0 + tx * d, cn = y0 + ty * d;
        if (ce >= CAUSEWAY_SPAN.nwMinE + 4 && ce <= CAUSEWAY_SPAN.seMaxE - 4) {
          // True 0.5-2.0 m angular quarried riprap (radius 0.26-0.98 m -> diameter ~0.5-1.95 m).
          if (ce <= CAUSEWAY_SPAN.nwMaxE - 3) {
            // 1. NW wave-defence boulder berm right behind the cable guardrail: large pale/pink granite blocks rising above shoulder level.
            const along1 = (rand() - 0.5) * 1.2;
            const lat1 = -(5.8 + rand() * 4.8);
            const nearEdge = lat1 > -7.6;
            const s1 = nearEdge ? (0.48 + rand() * 0.36) : (0.62 + rand() * 0.38);
            tryAdd(ce + tx * along1 + rx * lat1, cn + ty * along1 + ry * lat1,
              s1 * (0.88 + 0.26 * rand()), s1 * (0.78 + 0.38 * rand()), s1 * (0.84 + 0.26 * rand()));

            if (!low) {
              // Second foreground berm stone so the NW wave wall reads as a dense, stacked granite berm.
              const alongC = (rand() - 0.5) * 1.3;
              const latC = -(5.9 + rand() * 5.2);
              const sC = latC > -7.8 ? (0.46 + rand() * 0.36) : (0.58 + rand() * 0.38);
              tryAdd(ce + tx * alongC + rx * latC, cn + ty * alongC + ry * latC,
                sC * (0.86 + 0.28 * rand()), sC * (0.76 + 0.38 * rand()), sC * (0.84 + 0.28 * rand()));
            }

            // 2. NW mid-slope & waterline toe (1.0-1.95 m quarried armour blocks).
            const along2 = (rand() - 0.5) * 1.4;
            const isToe = low ? (stationIdx % 2 === 0) : false;
            const lat2 = isToe ? -(16.5 + rand() * 6.0) : -(11.0 + rand() * 6.4);
            const s2 = 0.56 + rand() * 0.42;
            tryAdd(ce + tx * along2 + rx * lat2, cn + ty * along2 + ry * lat2,
              s2 * (0.86 + 0.26 * rand()), s2 * (0.68 + 0.30 * rand()), s2 * (0.84 + 0.26 * rand()));

            if (!low) {
              const along3 = (rand() - 0.5) * 1.4;
              const lat3 = -(17.0 + rand() * 5.6);
              const s3 = 0.58 + rand() * 0.40;
              tryAdd(ce + tx * along3 + rx * lat3, cn + ty * along3 + ry * lat3,
                s3 * (0.86 + 0.24 * rand()), s3 * (0.68 + 0.28 * rand()), s3 * (0.84 + 0.24 * rand()));
            }
          }
          // 3. SE upper crest, mid-slope & waterline toe (strictly outside the 3 m Railroad buffer).
          if (ce >= CAUSEWAY_SPAN.seMinE + 4 && ce <= CAUSEWAY_SPAN.seMaxE - 5) {
            const along4 = (rand() - 0.5) * 1.4;
            const lat4 = low ? (11.5 + rand() * 12.5) : (11.4 + rand() * 6.0);
            const s4 = 0.44 + rand() * 0.44;
            tryAdd(ce + tx * along4 + rx * lat4, cn + ty * along4 + ry * lat4,
              s4 * (0.86 + 0.26 * rand()), s4 * (0.62 + 0.28 * rand()), s4 * (0.84 + 0.26 * rand()));

            if (!low && stationIdx % 2 === 0) {
              const along5 = (rand() - 0.5) * 1.5;
              const lat5 = 17.4 + rand() * 8.0;
              const s5 = 0.56 + rand() * 0.42;
              tryAdd(ce + tx * along5 + rx * lat5, cn + ty * along5 + ry * lat5,
                s5 * (0.86 + 0.24 * rand()), s5 * (0.66 + 0.28 * rand()), s5 * (0.84 + 0.24 * rand()));
            }
          }
        }
        stationIdx++;
        d += step;
      }
      carry = d - segLen;
    }
    return out;
  }

  update(camera: THREE.Vector3): void {
    if (!this.low && !this.shadowBound && this.terrain.uniforms?.tShadow) {
      const u = (this.mesh.material as THREE.ShaderMaterial).uniforms;
      for (const key of ['tShadow', 'shadowOn', 'shadowMatrix', 'shadowTexel']) u[key] = this.terrain.uniforms[key];
      this.shadowBound = true;
    }
    const b = this.site.riprapBox;
    const dx = Math.max(b[0] - camera.x, 0, camera.x - b[2]);
    const dz = Math.max(b[1] - camera.z, 0, camera.z - b[3]);
    this.group.visible = this.enabled && Math.hypot(dx, dz) < 1400;
    if (!this.group.visible) return;
    if ((this.terrain.pending ?? 0) > 0) return;
    // Track only the drawn tiles intersecting the causeway box so distant tile loads/evictions trigger zero refits.
    const stamp = this.terrain.drawnOver(b[0], b[1], b[2], b[3]);
    if (!stamp || stamp === this.stamp) return;
    this.stamp = stamp;
    const rockAttr = this.mesh.geometry.getAttribute('aRock') as THREE.InstancedBufferAttribute;
    let count = 0;
    const sea = this.terrain.seaLevel, exag = this.terrain.exag;
    for (const c of this.candidates) {
      if (count >= this.capacity) break;
      const yc = this.terrain.meshHeightAt(c.x, c.z, true);
      if (yc === null) continue;
      const rawC = sea + (yc - sea) / exag;
      if (rawC < -0.50 || rawC > CAUSEWAY_SPAN.maxRawHeight - 0.25) continue;
      if (this.site.riprapWeight(c.e, c.n, rawC) < 0.42) continue;
      const r = c.footR;
      const y1 = this.terrain.meshHeightAt(c.x + r, c.z, true);
      const y2 = this.terrain.meshHeightAt(c.x - r, c.z, true);
      const y3 = this.terrain.meshHeightAt(c.x, c.z + r, true);
      const y4 = this.terrain.meshHeightAt(c.x, c.z - r, true);
      if (y1 === null || y2 === null || y3 === null || y4 === null) continue;
      const yMin = Math.min(yc, y1, y2, y3, y4);
      const yMax = Math.max(yc, y1, y2, y3, y4);
      if (yMax - yMin > Math.max(2.0, c.sy * 2.8)) continue;
      // Embed the lowest transformed vertex strictly below yMin while keeping the top protruding above yc.
      // On the NW upper berm crest, seat boulders proud (still embedded below yMin) to match the stacked wave wall.
      const seatY = Math.min(yMin - c.minLocalY - 0.05, yMin + (yc - yMin) * 0.55 - c.minLocalY * 0.60);
      if (seatY + c.maxLocalY < yc + 0.12) continue;
      this.pos.set(c.x, seatY, c.z);
      this.euler.set(c.pitch, c.yaw, c.roll);
      this.quat.setFromEuler(this.euler);
      this.scl.set(c.sx, c.sy, c.sz);
      this.matrix.compose(this.pos, this.quat, this.scl);
      this.mesh.setMatrixAt(count, this.matrix);
      rockAttr.setXYZW(count, c.tone, c.warmth, c.bright, rawC);
      count++;
    }
    this.placed = count;
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    rockAttr.needsUpdate = true;
    if (count > 0) this.mesh.computeBoundingSphere();
  }
}
