import * as THREE from 'three';
import type { CausewaySite } from './causeway-riprap';
import { RAIL_ANCHOR, RAIL_CABLE, RAIL_METAL_POST, railMaterial } from './guardrail-look';
import { pushOut, type Pushable, type Solid } from './parked';
import type { Terrain } from './terrain';

/**
 * Generic high-tension three-cable guardrail constants (metres).
 * Heights and post spacing follow typical TL-3 three-strand wire-rope barriers:
 * 3.2 m (~10.5 ft) post spacing, three galvanized wire ropes at 0.42 / 0.58 / 0.74 m,
 * descending over two terminal bays into poured-concrete anchor blocks at both ends.
 */
export const CABLE_RAIL = Object.freeze({
  /** West shore start easting (matches CAUSEWAY_SPAN.nwMinE and pole exclusion start). */
  minE: 622600,
  /** East approach end easting, well clear of the canal lock turnoff (623604), signal portal (623615) and swing bridge (623625). */
  maxE: 623585,
  /** Nominal shoulder offset outside Highway 104 asphalt edge (3.60 + 0.60 = 4.20 m; clears riprap >= 4.75 m). */
  shoulder: 0.60,
  /** Minimum SE shoulder offset outside asphalt edge where the parallel Railroad pinches close to Highway 104. */
  minShoulder: 0.24,
  /** Minimum horizontal clearance from the parallel Railroad centreline. */
  railClearance: 0.60,
  /** Standard high-tension cable barrier post spacing along each run. */
  postSpacing: 3.2,
  /** Terminal transition length at each end (two post bays descending into the concrete anchor). */
  terminalLength: 6.4,
  /** Three galvanized steel wire rope heights above the smoothed road edge. */
  cableHeights: [0.42, 0.58, 0.74] as readonly [number, number, number],
  /** Wire rope attachment heights on the terminal anchor head above the smoothed road edge. */
  anchorCableHeights: [0.27, 0.31, 0.35] as readonly [number, number, number],
  /** Thin galvanized steel post section (width along road, depth across road) and top height. */
  postAlong: 0.068,
  postAcross: 0.092,
  postTop: 0.82,
  /** Shorter terminal transition post height midway down the anchor slope. */
  terminalPostTop: 0.57,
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
  /** Solid collider half-width matching W-beam guardrail feel. */
  solidHalfWidth: 0.14,
  /** Cull distance from causeway bounding box (matches CausewayBoulders; 0 draws at pointtupper-start). */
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
function sampleCausewayLine(site: CausewaySite): PolySample[] {
  const pts = site.hwPts;
  if (pts.length < 2) return [];
  // Clip polyline to [minE, maxE] with exact linear interpolation at both endpoints.
  const clipped: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [e0, n0] = pts[i], [e1, n1] = pts[i + 1];
    if (Math.max(e0, e1) < CABLE_RAIL.minE || Math.min(e0, e1) > CABLE_RAIL.maxE) continue;
    let a0 = e0, b0 = n0, a1 = e1, b1 = n1;
    const de = e1 - e0;
    if (Math.abs(de) > 1e-9) {
      if (a0 < CABLE_RAIL.minE) { const t = (CABLE_RAIL.minE - e0) / de; a0 = CABLE_RAIL.minE; b0 = n0 + (n1 - n0) * t; }
      if (a1 < CABLE_RAIL.minE) { const t = (CABLE_RAIL.minE - e0) / de; a1 = CABLE_RAIL.minE; b1 = n0 + (n1 - n0) * t; }
      if (a0 > CABLE_RAIL.maxE) { const t = (CABLE_RAIL.maxE - e0) / de; a0 = CABLE_RAIL.maxE; b0 = n0 + (n1 - n0) * t; }
      if (a1 > CABLE_RAIL.maxE) { const t = (CABLE_RAIL.maxE - e0) / de; a1 = CABLE_RAIL.maxE; b1 = n0 + (n1 - n0) * t; }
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
    // Right-hand (SE) unit normal matching positive signed distance in CausewaySite.
    const re = tn, rn = -te;
    out.push({ e: e0 + de * t, n: n0 + dn * t, te, tn, re, rn, along: s });
  }
  return out;
}

/** Build the two deterministic cable-barrier runs (NW and SE sides of Highway 104 across the causeway). */
export function buildCausewayCableRuns(site: CausewaySite): readonly CableRun[] {
  const samples = sampleCausewayLine(site);
  if (samples.length < 5) return [];
  const [ve, vn] = site.village;
  const hw = site.hwHalfWidth;
  const nominal = hw + CABLE_RAIL.shoulder;
  const minSe = hw + CABLE_RAIL.minShoulder;
  const runs: CableRun[] = [];

  for (const side of [-1, 1] as const) {
    // Compute raw lateral offset at each station; SE smoothly tucks clear of the parallel Railroad where needed.
    const rawOffsets = new Float64Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      let off = nominal;
      if (side > 0) {
        const rd = site.railDistance(samples[i].e, samples[i].n);
        if (Number.isFinite(rd)) {
          off = Math.min(nominal, Math.max(minSe, rd - CABLE_RAIL.railClearance));
        }
      }
      rawOffsets[i] = off;
    }
    // Smooth the SE taper slightly while never violating the minimum railroad clearance.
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
      // World coordinates: x = east - ve, z = vn - north.
      const ux = s.te, uz = -s.tn;
      // Outward unit normal in world XZ (away from the road centreline).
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
 * culls cleanly outside 1400 m (0 draws at pointtupper-start), reseats on local L8/L7 terrain updates,
 * and reuses `pushOut` solids for zero-allocation collision and vehicle damage.
 */
export class CausewayCableRail {
  readonly group = new THREE.Group();
  readonly runs: readonly CableRun[];
  readonly solids: readonly Solid[];
  readonly postsMesh: THREE.InstancedMesh;
  readonly cablesMesh: THREE.Mesh;
  readonly postCapacity: number;
  placedPosts = 0;
  private readonly bins: readonly (readonly Solid[])[];
  private readonly binMinX: number;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;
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

    // Build deterministic collision solids and zero-allocation X-bins.
    const solids: Solid[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let postCap = 0;
    for (const run of this.runs) {
      for (let i = 0; i < run.stations.length; i++) {
        const s = run.stations[i];
        if (s.kind !== 'anchor') postCap++;
        if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
        if (s.z < minZ) minZ = s.z; if (s.z > maxZ) maxZ = s.z;
        if (i + 1 < run.stations.length) {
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
    this.minX = minX; this.maxX = maxX; this.minZ = minZ; this.maxZ = maxZ;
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
    const ha = CABLE_RAIL.postAlong * 0.5, ho = CABLE_RAIL.postAcross * 0.5;
    let soil = Infinity;
    for (let u = -1; u <= 1; u += 2) {
      for (let v = -1; v <= 1; v += 2) {
        const h = this.sampleGround(s.x + s.ux * u * ha + s.ox * v * ho, s.z + s.uz * u * ha + s.oz * v * ho);
        if (h !== null && h < soil) soil = h;
      }
    }
    return soil < Infinity ? soil : null;
  }

  private anchorSoil(s: CableStation): number | null {
    const ha = CABLE_RAIL.anchorLength * 0.5, ho = CABLE_RAIL.anchorWidth * 0.5;
    let soil = Infinity;
    for (let u = -1; u <= 1; u += 2) {
      for (let v = -1; v <= 1; v += 2) {
        const h = this.sampleGround(s.x + s.ux * u * ha + s.ox * v * ho, s.z + s.uz * u * ha + s.oz * v * ho);
        if (h !== null && h < soil) soil = h;
      }
    }
    return soil < Infinity ? soil : null;
  }

  update(camera: THREE.Vector3): void {
    const b = this.site.riprapBox;
    const dx = Math.max(b[0] - camera.x, 0, camera.x - b[2]);
    const dz = Math.max(b[1] - camera.z, 0, camera.z - b[3]);
    this.group.visible = Math.hypot(dx, dz) < CABLE_RAIL.cullDistance;
    if (!this.group.visible) return;

    const low = this.terrain.low;
    const stamp = this.terrain.drawnOver?.(b[0], b[1], b[2], b[3]) ?? String(this.terrain.dataRevision ?? 0);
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
    // Triangular prism tube cross-section (3 sides, outward unit normals).
    const ringCos = [1, -0.5, -0.5];
    const ringSin = [0, 0.8660254037844386, -0.8660254037844386];
    let postCount = 0;

    for (const run of this.runs) {
      const n = run.stations.length;
      const rawY = new Float64Array(n);
      const valid = new Uint8Array(n);
      const soils = new Float64Array(n);
      let anyValid = false;
      for (let i = 0; i < n; i++) {
        const s = run.stations[i];
        const roadH = this.sampleGround(s.roadX, s.roadZ);
        const postH = this.sampleGround(s.x, s.z);
        const h = roadH === null ? postH : postH === null ? roadH : Math.max(roadH, postH - 0.25);
        if (h !== null) {
          rawY[i] = h;
          valid[i] = 1;
          anyValid = true;
        }
        const soil = s.kind === 'anchor' ? this.anchorSoil(s) : this.postSoil(s);
        soils[i] = soil ?? (h ?? 0);
      }
      if (!anyValid) continue;

      // Smooth longitudinal reference height so wire ropes run taut without jittering over bank bumps.
      const smoothY = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0, w = 0;
        for (let d = -CABLE_RAIL.smooth; d <= CABLE_RAIL.smooth; d++) {
          const j = i + d;
          if (j >= 0 && j < n && valid[j]) {
            const wt = SMOOTH_WEIGHTS[d + CABLE_RAIL.smooth];
            sum += rawY[j] * wt; w += wt;
          }
        }
        if (w > 0) { smoothY[i] = sum / w; valid[i] = 1; }
      }

      // 1. Place instanced steel posts (line + transition posts; skip anchor stations).
      for (let i = 0; i < n; i++) {
        if (!valid[i]) continue;
        const s = run.stations[i];
        if (s.kind === 'anchor') {
          // Anchored concrete terminal block + galvanized steel anchor head.
          const top = Math.max(smoothY[i] + CABLE_RAIL.anchorTop, soils[i] + 0.16);
          const bottom = Math.min(soils[i] - CABLE_RAIL.anchorBury, top - 0.55);
          pushBox(pos, nor, rail, idx, s.x, s.z, s.ux, s.uz, s.ox, s.oz,
            CABLE_RAIL.anchorLength * 0.5, CABLE_RAIL.anchorWidth * 0.5, bottom, top, RAIL_ANCHOR);
          // Steel anchor bracket/fitting mounted atop the concrete block.
          pushBox(pos, nor, rail, idx, s.x, s.z, s.ux, s.uz, s.ox, s.oz,
            0.20, 0.08, top - 0.02, top + 0.15, RAIL_METAL_POST);
          continue;
        }
        if (postCount >= this.postCapacity) continue;
        const top = smoothY[i] + (s.kind === 'terminal' ? CABLE_RAIL.terminalPostTop : CABLE_RAIL.postTop);
        const bottom = Math.min(soils[i] - CABLE_RAIL.postBury, smoothY[i] - 0.30, top - 0.50);
        const height = top - bottom;
        // Right-handed matrix columns: X = (ux, 0, uz), Y = (0, height, 0), Z = SE = (ox*side, 0, oz*side), det = +height.
        const zx = s.ox * s.side, zz = s.oz * s.side;
        const e = this.basis.elements;
        e[0] = s.ux; e[1] = 0;      e[2] = s.uz; e[3] = 0;
        e[4] = 0;    e[5] = height; e[6] = 0;    e[7] = 0;
        e[8] = zx;   e[9] = 0;      e[10] = zz;  e[11] = 0;
        e[12] = s.x; e[13] = bottom; e[14] = s.z; e[15] = 1;
        this.matrix.copy(this.basis);
        this.postsMesh.setMatrixAt(postCount++, this.matrix);
      }

      // 2. Build the 3 continuous galvanized wire ropes (on LOW, step every 2nd line post to halve triangles).
      const cableIdx: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!valid[i]) continue;
        const mustKeep = i <= 2 || i >= n - 3 || !low || (i % 2 === 0);
        if (mustKeep) cableIdx.push(i);
      }
      if (cableIdx.length < 2) continue;

      for (let c = 0; c < 3; c++) {
        const runH = CABLE_RAIL.cableHeights[c];
        const anchorH = CABLE_RAIL.anchorCableHeights[c];
        // Slight alternating lateral weave (+/- 1.2 cm) around the steel post faces.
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

  /** Zero-allocation solid collision against the causeway cable guardrail runs. */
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

  /** True if a circle (x, z, radius) touches any causeway cable guardrail segment. */
  blocksCircle(x: number, z: number, radius: number): boolean {
    if (!this.solids.length) return false;
    if (x < this.minX - radius - 2 || x > this.maxX + radius + 2
      || z < this.minZ - radius - 2 || z > this.maxZ + radius + 2) return false;
    const bi = Math.floor((x - this.binMinX) / SOLID_BIN_SIZE);
    const lo = Math.max(0, bi - 1), hi = Math.min(this.bins.length - 1, bi + 1);
    const pad = radius + CABLE_RAIL.solidHalfWidth + 0.2;
    for (let b = lo; b <= hi; b++) {
      const bucket = this.bins[b];
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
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
    this.postsMesh.geometry.dispose();
    this.cablesMesh.geometry.dispose();
    if (this.ownsMaterials) {
      for (const m of this.ownMaterials) m?.dispose();
    }
  }
}
