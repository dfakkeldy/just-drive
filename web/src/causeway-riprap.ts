import type * as THREE from 'three';
import { smooth, type RockSite } from './coast-site';
import type { Site, SiteSurface } from './terrain';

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

/** Public-data Canso Causeway bounds (EPSG:2961), measured from the baked NRCan DTM and NS/OSM Highway 104 line. */
export const CAUSEWAY_SPAN = {
  /** West shore where the NW rockfill slope meets the Strait of Canso (Auld's Cove). */
  nwMinE: 622600,
  /** East limit of the NW rockfill slope before the grassy Canso Canal lock island. */
  nwMaxE: 623565,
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
  /** Wooden distribution pole exclusion span across the causeway and swing bridge; real shore poles stay. */
  poleMinE: 622600,
  poleMaxE: 623715,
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
  for (let i = 0; i < nSeg; i++) {
    const lo = Math.min(ax[i], ax[i] + dx[i]) - BIN_PAD;
    const hi = Math.max(ax[i], ax[i] + dx[i]) + BIN_PAD;
    const b0 = Math.max(0, Math.floor((lo - minE) / BIN_SIZE));
    const b1 = Math.min(binCount - 1, Math.floor((hi - minE) / BIN_SIZE));
    for (let b = b0; b <= b1; b++) {
      if (i < binStart[b]) binStart[b] = i;
      if (i + 1 > binEnd[b]) binEnd[b] = i + 1;
    }
  }
  return { ax, ay, dx, dy, invLen2, minE, maxE, minN, maxN, binStart, binEnd, binCount };
}

/** Exact nearest point and signed lateral offset (same sign as 25_bake_road_fields.py: positive on right/SE). */
function queryIndex(idx: PolyIndex, e: number, n: number, out: Hit): boolean {
  if (e < idx.minE - BIN_PAD || e > idx.maxE + BIN_PAD || n < idx.minN - BIN_PAD || n > idx.maxN + BIN_PAD) return false;
  const b = Math.max(0, Math.min(idx.binCount - 1, Math.floor((e - idx.minE) / BIN_SIZE)));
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
    const rail = roads.find(r => r.name === 'Railroad' &&
      r.pts.some(([e, n]) => e >= 622800 && e <= 623500 && n >= 5055400 && n <= 5056050));
    const hwPts = hw.pts.filter(([e, n]) => e >= CAUSEWAY_SPAN.roadRepairMinE - 40 && e <= CAUSEWAY_SPAN.roadRepairMaxE + 40 && n >= 5055320 && n <= 5056140);
    if (hwPts.length < 2) return null;
    // Keep west-to-east vertex order so positive signed distance is consistently the SE (Strait/rail) side.
    const reversed = hwPts[0][0] > hwPts[hwPts.length - 1][0];
    const ordered = reversed ? [...hwPts].reverse() : hwPts;
    const railPts = rail?.pts.filter(([e, n]) => e >= CAUSEWAY_SPAN.nwMinE - 40 && e <= CAUSEWAY_SPAN.seMaxE + 40 && n >= 5055320 && n <= 5056140) ?? [];
    const polePts: (readonly [number, number])[] = [...ordered];
    if (bridge && bridge.pts.length >= 2) {
      const bOrdered = bridge.pts[0][0] <= bridge.pts[bridge.pts.length - 1][0] ? bridge.pts : [...bridge.pts].reverse();
      for (const p of bOrdered) {
        const prev = polePts[polePts.length - 1];
        if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.1) polePts.push(p);
      }
    }
    const encoding: RoadEncoding = {
      distance: roadEncoding?.distance ?? DEFAULT_ROAD_ENCODING.distance,
      halfWidth: roadEncoding?.halfWidth ?? DEFAULT_ROAD_ENCODING.halfWidth,
      zero: roadEncoding?.zero ?? DEFAULT_ROAD_ENCODING.zero,
    };
    return new CausewaySite(ordered, polePts, hw.halfWidth, village, reversed ? -1 : 1, railPts.length >= 2 ? railPts : null, encoding);
  }

  constructor(
    hwPts: readonly (readonly [number, number])[],
    polePts: readonly (readonly [number, number])[],
    halfWidth: number,
    readonly village: readonly [number, number],
    roadSign: 1 | -1 = 1,
    railPts: readonly (readonly [number, number])[] | null = null,
    roadEncoding: RoadEncoding = DEFAULT_ROAD_ENCODING,
  ) {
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
    // Stay clear of Highway 104 asphalt (3.6 m) so rock normals never bleed onto the road,
    // while meeting the gravel shoulder (3.6..5.5 m) cleanly with no grass strip between them.
    const hwClear = smooth(this.halfWidth + 0.5, this.halfWidth + 1.5, this.lastHit.absDist);
    if (hwClear <= 0.001) return 0;
    // Also stay clear of the gravel Railroad bed running along the SE side of the causeway.
    let railClear = 1;
    if (this.lastHit.signed > 0 && this.railIndex && queryIndex(this.railIndex, east, north, this.railHit)) {
      railClear = smooth(2.2, 3.3, this.railHit.absDist);
      if (railClear <= 0.001) return 0;
    }
    return emb * hwClear * railClear;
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
