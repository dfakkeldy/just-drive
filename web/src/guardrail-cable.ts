import * as THREE from 'three';
import type { CausewaySite } from './causeway-riprap';
import { cowRailGap, type CowBody } from './cow-rest';
import { RAIL_ANCHOR, RAIL_CABLE, RAIL_METAL_POST, railMaterial } from './guardrail-look';
import { pushOut, type Pushable, type Solid } from './parked';
import type { Terrain } from './terrain';
import { CAR_SPEC } from './vehicle-spec';

/**
 * Generic high-tension three-cable guardrail constants (metres).
 * Heights and post spacing follow typical TL-3 three-strand wire-rope barriers:
 * 3.2 m (~10.5 ft) post spacing, three galvanized wire ropes at 0.42 / 0.58 / 0.74 m,
 * descending over two terminal bays into poured-concrete anchor blocks at both ends.
 */
export const CABLE_RAIL = Object.freeze({
  /** Overall west-to-east cable guardrail envelope (SE begins at Auld's Cove approach; NW begins east of pullout). */
  minE: 622290,
  /** East approach end easting, well clear of the canal lock turnoff (623604), signal portal (623615) and swing bridge (623625). */
  maxE: 623585,
  /** Per-side start/end eastings observed in 5 Dec 2026 drive footage: NW stays clear of the Auld's Cove pullout and canal turnoff; SE parallels the Railroad along the Auld's Cove approach. */
  nwMinE: 622612,
  nwMaxE: 623558,
  seMinE: 622290,
  seMaxE: 623585,
  /** Nominal shoulder offset outside Highway 104 asphalt edge (3.60 + 0.60 = 4.20 m; clears riprap >= 4.75 m). */
  shoulder: 0.60,
  /** Minimum SE shoulder offset outside asphalt edge where the parallel Railroad pinches close to Highway 104 (3.60 + 0.06 = 3.66 m). */
  minShoulder: 0.06,
  /** Minimum post/wire-centre clearance from the parallel Railroad centreline (keeps all post/wire vertices outside 0.7175 m half-gauge). */
  railClearance: 0.775,
  /** Standard high-tension cable barrier post spacing along each run. */
  postSpacing: 3.2,
  /** Terminal transition length at each end (two post bays descending into the concrete anchor). */
  terminalLength: 6.4,
  /** Three galvanized steel wire rope heights above the smoothed road edge (5 Dec 2026 side-camera frames). */
  cableHeights: [0.46, 0.64, 0.82] as readonly [number, number, number],
  /** Wire rope attachment heights on the terminal anchor head above the smoothed road edge. */
  anchorCableHeights: [0.27, 0.31, 0.35] as readonly [number, number, number],
  /** Thin galvanized steel post section (width along road, depth across road) and top height. */
  postAlong: 0.068,
  postAcross: 0.088,
  postTop: 0.94,
  /** Shorter terminal transition post height midway down the anchor slope. */
  terminalPostTop: 0.64,
  /** Minimum post embedment below drawn terrain so no post floats on any LOD. */
  postBury: 0.14,
  /** Visual cable tube radius (desktop / phone LOW; slightly fuller than 19 mm so wires do not drop out on 390px screens). */
  cableRadius: 0.015,
  cableRadiusLow: 0.018,
  /** Concrete anchor block footprint and exposed top above road edge. */
  anchorLength: 1.05,
  anchorWidth: 0.44,
  anchorTop: 0.24,
  anchorBury: 0.45,
  /** Solid collider half-width matching the steel post/cable envelope (clears both 3.60 m asphalt and 0.7175 m track half-gauge). */
  solidHalfWidth: 0.05,
  /** Exact cull distance from the nearest cable guardrail station (0 draws at pointtupper-start and diagonal views >1400 m). */
  cullDistance: 1400,
  /** Binomial smoothing half-width (stations) for the longitudinal height profile. */
  smooth: 4,
});

const SMOOTH_WEIGHTS = (() => {
  let row = [1];
  for (let n = 0; n < CABLE_RAIL.smooth * 2; n++) row = [1, ...row.slice(1).map((v, i) => v + row[i]), 1];
  return row;
})();

const SOLID_BIN_SIZE = 32;
const COLLIDE_PAD = 12;

export interface CableStation {
  readonly e: number;
  readonly n: number;
  readonly x: number;
  readonly z: number;
  readonly roadX: number;
  readonly roadZ: number;
  readonly ux: number;
  readonly uz: number;
  readonly ox: number;
  readonly oz: number;
  readonly along: number;
  readonly offset: number;
  readonly side: -1 | 1;
  readonly kind: 'anchor' | 'terminal' | 'line';
}

export interface CableRun {
  readonly side: -1 | 1;
  readonly stations: readonly CableStation[];
  readonly length: number;
}

interface PolySample {
  readonly e: number;
  readonly n: number;
  readonly te: number;
  readonly tn: number;
  readonly re: number;
  readonly rn: number;
  readonly along: number;
}

/** Sample Highway 104 across [minE, maxE] at uniform arc-length intervals. */
function sampleCausewayLine(site: CausewaySite, minE: number, maxE: number): PolySample[] {
  const pts = site.hwPts;
  if (pts.length < 2) return [];
  const clipped: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [e0, n0] = pts[i], [e1, n1] = pts[i + 1];
    if (Math.max(e0, e1) < minE || Math.min(e0, e1) > maxE) continue;
    let a0 = e0, b0 = n0, a1 = e1, b1 = n1;
    const de = e1 - e0;
    if (Math.abs(de) > 1e-9) {
      if (a0 < minE) { const t = (minE - e0) / de; a0 = minE; b0 = n0 + (n1 - n0) * t; }
      if (a1 < minE) { const t = (minE - e0) / de; a1 = minE; b1 = n0 + (n1 - n0) * t; }
      if (a0 > maxE) { const t = (maxE - e0) / de; a0 = maxE; b0 = n0 + (n1 - n0) * t; }
      if (a1 > maxE) { const t = (maxE - e0) / de; a1 = maxE; b1 = n0 + (n1 - n0) * t; }
    }
    if (!clipped.length || Math.hypot(a0 - clipped[clipped.length - 1][0], b0 - clipped[clipped.length - 1][1]) > 1e-4) {
      clipped.push([a0, b0]);
    }
    if (Math.hypot(a1 - clipped[clipped.length - 1][0], b1 - clipped[clipped.length - 1][1]) > 1e-4) {
      clipped.push([a1, b1]);
    }
  }
  if (clipped.length < 2) return [];
  const cum: number[] = [0];
  for (let i = 1; i < clipped.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(clipped[i][0] - clipped[i - 1][0], clipped[i][1] - clipped[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total < CABLE_RAIL.terminalLength * 2 + CABLE_RAIL.postSpacing) return [];
  const bayCount = Math.max(4, Math.round(total / CABLE_RAIL.postSpacing));
  const out: PolySample[] = [];
  let seg = 0;
  for (let k = 0; k <= bayCount; k++) {
    const s = (k / bayCount) * total;
    while (seg + 1 < cum.length - 1 && cum[seg + 1] < s) seg++;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? Math.max(0, Math.min(1, (s - cum[seg]) / segLen)) : 0;
    const [e0, n0] = clipped[seg], [e1, n1] = clipped[seg + 1];
    const de = e1 - e0, dn = n1 - n0, l = Math.hypot(de, dn) || 1;
    const te = de / l, tn = dn / l;
    const re = tn, rn = -te;
    out.push({ e: e0 + de * t, n: n0 + dn * t, te, tn, re, rn, along: s });
  }
  return out;
}

/** Solve the largest SE lateral offset in [minSe, nominal] whose actual point clears the Railroad by at least railClearance. */
function solveSeOffset(site: CausewaySite, s: PolySample, nominal: number, minSe: number): number {
  const clear = CABLE_RAIL.railClearance;
  if (site.railDistance(s.e + s.re * nominal, s.n + s.rn * nominal) >= clear) return nominal;
  if (site.railDistance(s.e + s.re * minSe, s.n + s.rn * minSe) < clear) return minSe;
  let lo = minSe, hi = nominal;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) * 0.5;
    if (site.railDistance(s.e + s.re * mid, s.n + s.rn * mid) >= clear) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Build the two deterministic cable-barrier runs (NW and SE sides of Highway 104 across the causeway). */
export function buildCausewayCableRuns(site: CausewaySite): readonly CableRun[] {
  const [ve, vn] = site.village;
  const hw = site.hwHalfWidth;
  const nominal = hw + CABLE_RAIL.shoulder;
  const minSe = hw + CABLE_RAIL.minShoulder;
  const runs: CableRun[] = [];

  for (const side of [-1, 1] as const) {
    const minE = side < 0 ? CABLE_RAIL.nwMinE : CABLE_RAIL.seMinE;
    const maxE = side < 0 ? CABLE_RAIL.nwMaxE : CABLE_RAIL.seMaxE;
    const samples = sampleCausewayLine(site, minE, maxE);
    if (samples.length < 5) continue;
    const rawOffsets = new Float64Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      rawOffsets[i] = side > 0 ? solveSeOffset(site, samples[i], nominal, minSe) : nominal;
    }
    // Smooth the SE taper downward only so neither posts nor chord midpoints ever intrude toward the Railroad.
    const offsets = new Float64Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      if (side < 0) { offsets[i] = rawOffsets[i]; continue; }
      let sum = 0, w = 0;
      for (let d = -2; d <= 2; d++) {
        const j = Math.max(0, Math.min(samples.length - 1, i + d));
        const wt = 3 - Math.abs(d);
        sum += rawOffsets[j] * wt; w += wt;
      }
      offsets[i] = Math.min(rawOffsets[i], sum / w);
    }

    const stations: CableStation[] = [];
    const last = samples.length - 1;
    for (let i = 0; i <= last; i++) {
      const s = samples[i];
      const off = offsets[i];
      const e = s.e + s.re * (side * off);
      const n = s.n + s.rn * (side * off);
      const roadE = s.e + s.re * (side * hw);
      const roadN = s.n + s.rn * (side * hw);
      const ux = s.te, uz = -s.tn;
      const ox = s.re * side, oz = -s.rn * side;
      const kind: CableStation['kind'] =
        (i === 0 || i === last) ? 'anchor'
        : (i === 1 || i === last - 1) ? 'terminal'
        : 'line';
      stations.push({
        e, n,
        x: e - ve, z: vn - n,
        roadX: roadE - ve, roadZ: vn - roadN,
        ux, uz, ox, oz,
        along: s.along,
        offset: off,
        side,
        kind,
      });
    }
    runs.push({ side, stations, length: samples[last].along });
  }
  return runs;
}

/** Unit upright steel post geometry (5 faces, no bottom; Y spans [0..1]) for InstancedMesh. */
function buildPostGeometry(): THREE.BufferGeometry {
  const ha = CABLE_RAIL.postAlong * 0.5;
  const ho = CABLE_RAIL.postAcross * 0.5;
  const pos: number[] = [];
  const nor: number[] = [];
  const rail: number[] = [];
  const idx: number[] = [];
  // Local axes: +X = along road, +Y = up [0..1], +Z = SE (right-handed basis with +X and +Y).
  const faces: readonly { corners: readonly [number, number, number][]; n: readonly [number, number, number] }[] = [
    { corners: [[ha, 0, ho], [ha, 0, -ho], [ha, 1, -ho], [ha, 1, ho]], n: [1, 0, 0] },
    { corners: [[-ha, 0, -ho], [-ha, 0, ho], [-ha, 1, ho], [-ha, 1, -ho]], n: [-1, 0, 0] },
    { corners: [[ha, 0, -ho], [-ha, 0, -ho], [-ha, 1, -ho], [ha, 1, -ho]], n: [0, 0, -1] },
    { corners: [[-ha, 0, ho], [ha, 0, ho], [ha, 1, ho], [-ha, 1, ho]], n: [0, 0, 1] },
    { corners: [[-ha, 1, ho], [ha, 1, ho], [ha, 1, -ho], [-ha, 1, -ho]], n: [0, 1, 0] },
  ];
  for (const f of faces) {
    const base = pos.length / 3;
    for (const [x, y, z] of f.corners) {
      pos.push(x, y, z);
      nor.push(f.n[0], f.n[1], f.n[2]);
      rail.push(y, x + z, RAIL_METAL_POST);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('rail', new THREE.Float32BufferAttribute(rail, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** Append an oriented 5-face box (no bottom) into merged geometry buffers. */
function pushBox(
  pos: number[], nor: number[], rail: number[], idx: number[],
  cx: number, cz: number, ux: number, uz: number, ox: number, oz: number,
  ha: number, ho: number, bottom: number, top: number, kind: number,
): void {
  const c = (a: number, o: number, y: number): [number, number, number] => [
    cx + ux * (a * ha) + ox * (o * ho),
    y,
    cz + uz * (a * ha) + oz * (o * ho),
  ];
  const midY = (bottom + top) * 0.5;
  const q: [number, number, number][] = [
    c(-1, -1, bottom), c(1, -1, bottom), c(-1, 1, bottom), c(1, 1, bottom),
    c(-1, -1, top), c(1, -1, top), c(-1, 1, top), c(1, 1, top),
  ];
  const faces = [[1, 3, 7, 5], [2, 0, 4, 6], [4, 5, 7, 6], [0, 1, 5, 4], [3, 2, 6, 7]];
  for (let f = 0; f < faces.length; f++) {
    const [a, b, cc, d] = faces[f];
    const base = pos.length / 3;
    const ex = q[b][0] - q[a][0], ey = q[b][1] - q[a][1], ez = q[b][2] - q[a][2];
    const fx = q[d][0] - q[a][0], fy = q[d][1] - q[a][1], fz = q[d][2] - q[a][2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const mx = (q[a][0] + q[cc][0]) * 0.5 - cx;
    const my = (q[a][1] + q[cc][1]) * 0.5 - midY;
    const mz = (q[a][2] + q[cc][2]) * 0.5 - cz;
    const flip = nx * mx + ny * my + nz * mz < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    for (const i of [a, b, cc, d]) {
      pos.push(q[i][0], q[i][1], q[i][2]);
      nor.push(nx, ny, nz);
      rail.push(q[i][0] * 0.7 + q[i][2] * 0.5, q[i][1] - bottom, kind);
    }
    if (flip) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/**
 * Three-cable wire-rope guardrail along both sides of Highway 104 across the Canso Causeway.
 * Renders in 2 draw calls (1 instanced post mesh + 1 merged mesh for all 6 cables and 4 anchored terminals),
 * culls cleanly outside 1400 m of the actual cable runs (0 draws at pointtupper-start or diagonal distant views),
 * reseats on local L8/L7 terrain updates, and reuses `pushOut` solids for zero-allocation collision and vehicle damage.
 */
export class CausewayCableRail {
  readonly group = new THREE.Group();
  readonly runs: readonly CableRun[];
  readonly solids: readonly Solid[];
  readonly postsMesh: THREE.InstancedMesh;
  readonly cablesMesh: THREE.Mesh;
  readonly postCapacity: number;
  readonly box: readonly [number, number, number, number];
  placedPosts = 0;
  private readonly bins: readonly (readonly Solid[])[];
  private readonly binMinX: number;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;
  private readonly cullPoints: Float64Array;
  private readonly ownMaterials: (THREE.MeshLambertMaterial | undefined)[];
  private readonly ownsMaterials: boolean;
  private readonly matrix = new THREE.Matrix4();
  private readonly basis = new THREE.Matrix4();
  private stamp = '';
  private builtLow: boolean | null = null;

  constructor(
    readonly site: CausewaySite,
    private readonly terrain: Terrain,
    sharedMaterials?: (THREE.MeshLambertMaterial | undefined)[],
  ) {
    this.group.name = 'Causeway cable guardrails';
    this.ownMaterials = sharedMaterials ?? [];
    this.ownsMaterials = !sharedMaterials;
    this.runs = buildCausewayCableRuns(site);

    const solids: Solid[] = [];
    const cullCoords: number[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let postCap = 0;
    const expand = (x: number, z: number, pad = 0) => {
      if (x - pad < minX) minX = x - pad; if (x + pad > maxX) maxX = x + pad;
      if (z - pad < minZ) minZ = z - pad; if (z + pad > maxZ) maxZ = z + pad;
    };
    const anchorPad = Math.hypot(CABLE_RAIL.anchorLength * 0.5, CABLE_RAIL.anchorWidth * 0.5);

    for (const run of this.runs) {
      const last = run.stations.length - 1;
      for (let i = 0; i <= last; i++) {
        const s = run.stations[i];
        if (i === 0 || i === last || i % 4 === 0) cullCoords.push(s.x, s.z);
        if (s.kind === 'anchor') {
          expand(s.x, s.z, anchorPad);
          // Oriented solid matching the full concrete terminal anchor block footprint.
          solids.push({
            x: s.x,
            z: s.z,
            heading: Math.atan2(s.ux, -s.uz),
            half: CABLE_RAIL.anchorLength * 0.5,
            halfWidth: CABLE_RAIL.anchorWidth * 0.5,
          });
        } else {
          postCap++;
          expand(s.x, s.z, CABLE_RAIL.solidHalfWidth);
        }
        if (i < last) {
          const b = run.stations[i + 1];
          const dx = b.x - s.x, dz = b.z - s.z, len = Math.hypot(dx, dz);
          if (len > 1e-4) {
            solids.push({
              x: (s.x + b.x) * 0.5,
              z: (s.z + b.z) * 0.5,
              heading: Math.atan2(dx, -dz),
              half: len * 0.5 + 0.03,
              halfWidth: CABLE_RAIL.solidHalfWidth,
            });
          }
        }
      }
    }
    this.solids = solids;
    this.cullPoints = new Float64Array(cullCoords);
    this.minX = minX; this.maxX = maxX; this.minZ = minZ; this.maxZ = maxZ;
    this.box = [minX, minZ, maxX, maxZ];
    this.binMinX = Number.isFinite(minX) ? Math.floor(minX / SOLID_BIN_SIZE) * SOLID_BIN_SIZE : 0;
    const binCount = Number.isFinite(minX) ? Math.max(1, Math.floor((maxX - this.binMinX) / SOLID_BIN_SIZE) + 1) : 1;
    const bins: Solid[][] = Array.from({ length: binCount }, () => []);
    for (const solid of solids) {
      const bi = Math.max(0, Math.min(binCount - 1, Math.floor((solid.x - this.binMinX) / SOLID_BIN_SIZE)));
      bins[bi].push(solid);
    }
    this.bins = bins;
    this.postCapacity = Math.max(1, postCap);

    const low = this.terrain.low;
    const mat = this.materialFor(low);
    this.postsMesh = new THREE.InstancedMesh(buildPostGeometry(), mat, this.postCapacity);
    this.postsMesh.name = 'Causeway cable guardrail posts';
    this.postsMesh.count = 0;
    this.postsMesh.frustumCulled = true;
    this.postsMesh.userData.shadowSet = true;
    this.postsMesh.castShadow = false;
    this.postsMesh.receiveShadow = true;

    this.cablesMesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.cablesMesh.name = 'Causeway cable guardrail wires and anchors';
    this.cablesMesh.visible = false;
    this.cablesMesh.frustumCulled = true;
    this.cablesMesh.userData.shadowSet = true;
    this.cablesMesh.castShadow = false;
    this.cablesMesh.receiveShadow = true;

    this.group.add(this.postsMesh, this.cablesMesh);
    this.group.visible = false;
  }

  private materialFor(low: boolean): THREE.MeshLambertMaterial {
    return this.ownMaterials[Number(low)] ??= railMaterial(low);
  }

  private sampleGround(x: number, z: number): number | null {
    return this.terrain.meshHeightAt?.(x, z, true) ?? this.terrain.heightAt(x, z);
  }

  private postSoil(s: CableStation): number | null {
    const centre = this.sampleGround(s.x, s.z);
    if (centre === null) return null;
    const ha = CABLE_RAIL.postAlong * 0.5, ho = CABLE_RAIL.postAcross * 0.5;
    let soil = centre;
    for (let u = -1; u <= 1; u += 2) {
      for (let v = -1; v <= 1; v += 2) {
        const h = this.sampleGround(s.x + s.ux * u * ha + s.ox * v * ho, s.z + s.uz * u * ha + s.oz * v * ho);
        if (h === null) return null;
        if (h < soil) soil = h;
      }
    }
    return soil;
  }

  private anchorSoil(s: CableStation): number | null {
    const centre = this.sampleGround(s.x, s.z);
    if (centre === null) return null;
    const ha = CABLE_RAIL.anchorLength * 0.5, ho = CABLE_RAIL.anchorWidth * 0.5;
    let soil = centre;
    for (let u = -1; u <= 1; u += 2) {
      for (let v = -1; v <= 1; v += 2) {
        const h = this.sampleGround(s.x + s.ux * u * ha + s.ox * v * ho, s.z + s.uz * u * ha + s.oz * v * ho);
        if (h === null) return null;
        if (h < soil) soil = h;
      }
    }
    return soil;
  }

  /** Fast AABB pre-check followed by exact minimum distance to the actual diagonal cable runs. */
  private withinCullDistance(camera: THREE.Vector3): boolean {
    if (!this.cullPoints.length) return false;
    const lim = CABLE_RAIL.cullDistance;
    const dxBox = Math.max(this.minX - camera.x, 0, camera.x - this.maxX);
    const dzBox = Math.max(this.minZ - camera.z, 0, camera.z - this.maxZ);
    if (dxBox * dxBox + dzBox * dzBox >= lim * lim) return false;
    const lim2 = lim * lim;
    for (let i = 0; i < this.cullPoints.length; i += 2) {
      const dx = camera.x - this.cullPoints[i], dz = camera.z - this.cullPoints[i + 1];
      if (dx * dx + dz * dz < lim2) return true;
    }
    return false;
  }

  update(camera: THREE.Vector3): void {
    this.group.visible = this.withinCullDistance(camera);
    if (!this.group.visible) return;

    const low = this.terrain.low;
    const stamp = this.terrain.drawnOver?.(this.minX, this.minZ, this.maxX, this.maxZ) ?? String(this.terrain.dataRevision ?? 0);
    if (stamp === this.stamp && low === this.builtLow) return;
    this.stamp = stamp;
    this.builtLow = low;

    const mat = this.materialFor(low);
    if (this.postsMesh.material !== mat) this.postsMesh.material = mat;
    if (this.cablesMesh.material !== mat) this.cablesMesh.material = mat;

    const pos: number[] = [];
    const nor: number[] = [];
    const rail: number[] = [];
    const idx: number[] = [];
    const radius = low ? CABLE_RAIL.cableRadiusLow : CABLE_RAIL.cableRadius;
    const ringCos = [1, -0.5, -0.5];
    const ringSin = [0, 0.8660254037844386, -0.8660254037844386];
    let postCount = 0;

    for (const run of this.runs) {
      const n = run.stations.length;
      const rawY = new Float64Array(n);
      const rawValid = new Uint8Array(n);
      const soils = new Float64Array(n);
      let anyValid = false;
      for (let i = 0; i < n; i++) {
        const s = run.stations[i];
        const roadH = this.sampleGround(s.roadX, s.roadZ);
        const postH = this.sampleGround(s.x, s.z);
        const soil = s.kind === 'anchor' ? this.anchorSoil(s) : this.postSoil(s);
        if (postH !== null && soil !== null) {
          rawY[i] = roadH === null ? postH : Math.max(roadH, postH - 0.25);
          soils[i] = soil;
          rawValid[i] = 1;
          anyValid = true;
        }
      }
      if (!anyValid) continue;

      // Smooth only supported stations using strictly immutable rawValid samples so partial terrain never creates floating rails.
      const smoothY = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (!rawValid[i]) continue;
        let sum = 0, w = 0;
        for (let d = -CABLE_RAIL.smooth; d <= CABLE_RAIL.smooth; d++) {
          const j = i + d;
          if (j >= 0 && j < n && rawValid[j]) {
            const wt = SMOOTH_WEIGHTS[d + CABLE_RAIL.smooth];
            sum += rawY[j] * wt; w += wt;
          }
        }
        smoothY[i] = w > 0 ? sum / w : rawY[i];
      }

      // 1. Place instanced steel posts and concrete terminal anchors only on supported stations.
      for (let i = 0; i < n; i++) {
        if (!rawValid[i]) continue;
        const s = run.stations[i];
        if (s.kind === 'anchor') {
          const top = Math.max(smoothY[i] + CABLE_RAIL.anchorTop, soils[i] + 0.16);
          const bottom = Math.min(soils[i] - CABLE_RAIL.anchorBury, top - 0.55);
          pushBox(pos, nor, rail, idx, s.x, s.z, s.ux, s.uz, s.ox, s.oz,
            CABLE_RAIL.anchorLength * 0.5, CABLE_RAIL.anchorWidth * 0.5, bottom, top, RAIL_ANCHOR);
          pushBox(pos, nor, rail, idx, s.x, s.z, s.ux, s.uz, s.ox, s.oz,
            0.20, 0.08, top - 0.02, top + 0.15, RAIL_METAL_POST);
          continue;
        }
        if (postCount >= this.postCapacity) continue;
        const top = smoothY[i] + (s.kind === 'terminal' ? CABLE_RAIL.terminalPostTop : CABLE_RAIL.postTop);
        const bottom = Math.min(soils[i] - CABLE_RAIL.postBury, smoothY[i] - 0.30, top - 0.50);
        const height = top - bottom;
        const zx = s.ox * s.side, zz = s.oz * s.side;
        const e = this.basis.elements;
        e[0] = s.ux; e[1] = 0;      e[2] = s.uz; e[3] = 0;
        e[4] = 0;    e[5] = height; e[6] = 0;    e[7] = 0;
        e[8] = zx;   e[9] = 0;      e[10] = zz;  e[11] = 0;
        e[12] = s.x; e[13] = bottom; e[14] = s.z; e[15] = 1;
        this.matrix.copy(this.basis);
        this.postsMesh.setMatrixAt(postCount++, this.matrix);
      }

      // 2. Build the 3 wire ropes strictly across contiguous supported spans (never bridge across unloaded terrain).
      const segments: number[][] = [];
      let cur: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!rawValid[i]) {
          if (cur.length >= 2) segments.push(cur);
          cur = [];
          continue;
        }
        const isEdge = i === 0 || i === n - 1 || !rawValid[i - 1] || !rawValid[i + 1];
        const mustKeep = isEdge || i <= 2 || i >= n - 3 || !low || (i % 2 === 0);
        if (mustKeep) cur.push(i);
      }
      if (cur.length >= 2) segments.push(cur);

      for (const cableIdx of segments) {
        for (let c = 0; c < 3; c++) {
          const runH = CABLE_RAIL.cableHeights[c];
          const anchorH = CABLE_RAIL.anchorCableHeights[c];
          const lat = c === 1 ? 0.012 : -0.012;
          const ringBase = pos.length / 3;
          for (let ci = 0; ci < cableIdx.length; ci++) {
            const i = cableIdx[ci];
            const s = run.stations[i];
            const fromStart = s.along;
            const fromEnd = run.length - s.along;
            const ramp = Math.min(1, Math.min(fromStart, fromEnd) / CABLE_RAIL.terminalLength);
            const anchorTop = Math.max(smoothY[i] + CABLE_RAIL.anchorTop, soils[i] + 0.16);
            const baseAnchorY = anchorTop + (anchorH - CABLE_RAIL.anchorTop);
            const y = (smoothY[i] + runH) * ramp + baseAnchorY * (1 - ramp);
            const cx = s.x + s.ox * lat;
            const cz = s.z + s.oz * lat;
            for (let k = 0; k < 3; k++) {
              const nx = s.ox * ringCos[k];
              const ny = ringSin[k];
              const nz = s.oz * ringCos[k];
              pos.push(cx + nx * radius, y + ny * radius, cz + nz * radius);
              nor.push(nx, ny, nz);
              rail.push(s.along, k * 0.33, RAIL_CABLE);
            }
            if (ci > 0) {
              const prev = ringBase + (ci - 1) * 3;
              const curr = ringBase + ci * 3;
              for (let k = 0; k < 3; k++) {
                const k2 = (k + 1) % 3;
                const a = prev + k, b = curr + k, cc = curr + k2, d = prev + k2;
                if (run.side > 0) idx.push(a, b, cc, a, cc, d);
                else idx.push(a, cc, b, a, d, cc);
              }
            }
          }
        }
      }
    }

    this.placedPosts = postCount;
    this.postsMesh.count = postCount;
    this.postsMesh.instanceMatrix.needsUpdate = true;
    if (postCount > 0) this.postsMesh.computeBoundingSphere();

    const oldGeo = this.cablesMesh.geometry;
    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    nextGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    nextGeo.setAttribute('rail', new THREE.Float32BufferAttribute(rail, 3));
    nextGeo.setIndex(idx);
    if (pos.length > 0) nextGeo.computeBoundingSphere();
    this.cablesMesh.geometry = nextGeo;
    this.cablesMesh.visible = idx.length > 0;
    oldGeo.dispose();
  }

  /** Pure, side-effect-free clearance check for a vehicle or trailer envelope against all cable and anchor solids. */
  allowsBody(body: { x: number; z: number; heading: number; spec?: Pushable['spec'] }): boolean {
    if (!this.solids.length) return true;
    const env = (body.spec ?? CAR_SPEC).envelope;
    const reach = env.reach + env.radius + 2;
    if (body.x < this.minX - reach || body.x > this.maxX + reach
      || body.z < this.minZ - reach || body.z > this.maxZ + reach) return true;
    const sinH = Math.sin(body.heading), cosH = Math.cos(body.heading);
    const r = Math.max(0, env.radius - 1e-6), r2 = r * r;
    const bi = Math.floor((body.x - this.binMinX) / SOLID_BIN_SIZE);
    const lo = Math.max(0, bi - 1), hi = Math.min(this.bins.length - 1, bi + 1);
    for (let b = lo; b <= hi; b++) {
      const bucket = this.bins[b];
      for (let si = 0; si < bucket.length; si++) {
        const s = bucket[si];
        const lim = s.half + reach;
        if (Math.abs(s.x - body.x) > lim || Math.abs(s.z - body.z) > lim) continue;
        const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
        for (let ci = 0; ci < env.circles.length; ci++) {
          const off = env.circles[ci], side = env.circleSides?.[ci];
          let cx = body.x + sinH * off - s.x, cz = body.z - cosH * off - s.z;
          if (side) { cx += cosH * side; cz += sinH * side; }
          const a = cx * ax + cz * az, ac = cx * -az + cz * ax;
          const da = Math.abs(a) > s.half ? Math.abs(a) - s.half : 0;
          const db = Math.abs(ac) > s.halfWidth ? Math.abs(ac) - s.halfWidth : 0;
          if (da * da + db * db < r2) return false;
        }
      }
    }
    return true;
  }

  /** Zero-allocation solid collision against the causeway cable guardrail runs and concrete terminal anchors. */
  block(car: Pushable, dt = 1 / 120): boolean {
    if (!this.solids.length) return false;
    if (car.x < this.minX - COLLIDE_PAD || car.x > this.maxX + COLLIDE_PAD
      || car.z < this.minZ - COLLIDE_PAD || car.z > this.maxZ + COLLIDE_PAD) return false;
    const bi = Math.floor((car.x - this.binMinX) / SOLID_BIN_SIZE);
    const lo = Math.max(0, bi - 1), hi = Math.min(this.bins.length - 1, bi + 1);
    let moved = false;
    for (let b = lo; b <= hi; b++) {
      const bucket = this.bins[b];
      if (!bucket.length) continue;
      const cx = car.x, cz = car.z, cvx = car.vx, cvz = car.vz;
      const hit = pushOut(car, bucket, false, dt);
      if (hit > 0 || car.x !== cx || car.z !== cz || car.vx !== cvx || car.vz !== cvz) moved = true;
    }
    return moved;
  }

  /** Minimum horizontal gap between a cow body and the causeway cable guardrail solids (agrees with animalPassage). */
  cowClearance(body: CowBody): number {
    if (!this.solids.length) return Infinity;
    const pad = Math.hypot(body.halfWidth, body.halfLength) + 4;
    if (body.x < this.minX - pad || body.x > this.maxX + pad
      || body.z < this.minZ - pad || body.z > this.maxZ + pad) return Infinity;
    const bi = Math.floor((body.x - this.binMinX) / SOLID_BIN_SIZE);
    const lo = Math.max(0, bi - 1), hi = Math.min(this.bins.length - 1, bi + 1);
    let minimum = Infinity;
    const aPt = { x: 0, z: 0 }, bPt = { x: 0, z: 0 };
    for (let b = lo; b <= hi; b++) {
      const bucket = this.bins[b];
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const lim = s.half + pad;
        if (Math.abs(s.x - body.x) > lim || Math.abs(s.z - body.z) > lim) continue;
        const ax = Math.sin(s.heading) * s.half, az = -Math.cos(s.heading) * s.half;
        aPt.x = s.x - ax; aPt.z = s.z - az;
        bPt.x = s.x + ax; bPt.z = s.z + az;
        const g = cowRailGap(body, aPt, bPt);
        if (g < minimum) minimum = g;
      }
    }
    return minimum;
  }

  /** True if a circle (x, z, radius) touches any causeway cable guardrail segment or concrete anchor. */
  blocksCircle(x: number, z: number, radius: number): boolean {
    if (!this.solids.length) return false;
    if (x < this.minX - radius - 2 || x > this.maxX + radius + 2
      || z < this.minZ - radius - 2 || z > this.maxZ + radius + 2) return false;
    const bi = Math.floor((x - this.binMinX) / SOLID_BIN_SIZE);
    const lo = Math.max(0, bi - 1), hi = Math.min(this.bins.length - 1, bi + 1);
    for (let b = lo; b <= hi; b++) {
      const bucket = this.bins[b];
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const pad = radius + s.halfWidth + 0.2;
        const dx = x - s.x, dz = z - s.z;
        const reach = s.half + pad;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
        const along = dx * ax + dz * az;
        const across = dx * -az + dz * ax;
        const qa = Math.max(-s.half, Math.min(s.half, along));
        if (Math.hypot(along - qa, across) < pad) return true;
      }
    }
    return false;
  }

  dispose(): void {
    this.postsMesh.dispose();
    this.postsMesh.geometry.dispose();
    this.cablesMesh.geometry.dispose();
    if (this.ownsMaterials) {
      for (const m of this.ownMaterials) m?.dispose();
    }
  }
}
