import * as THREE from 'three';
import { buildCanalLockGeometry, canalLockCullPoints, canalLockSolids } from './canal-lock';
import type { CausewaySite } from './causeway-riprap';
import { pushOut, type Pushable, type Solid } from './parked';
import { towerWidthScale } from './tall-rules';
import { causewayTransmissionLines } from './tall-strait';
import type { Terrain } from './terrain';
import { Mesher, type RGB } from './yard-kit';
import { snowRoof } from './weather-surfaces';

export const CAUSEWAY_FIXTURES = Object.freeze({
  cullDistance: 1400,
  nwLightMinE: 622430,
  nwLightMaxE: 623600,
  nwLightSpacing: 58,
  nwLightOffset: -4.75,
  eastLightMinE: 623740,
  eastLightMaxE: 623955,
  eastLightSpacing: 54,
  eastLightOffset: -4.9,
  weatherMastE: 623564,
  weatherMastOffset: -5.4,
  lockHouseE: 623592,
  lockHouseN: 5056098,
  lockHouseAz: 72,
  railTrackMinE: 622295,
  railTrackMaxE: 623624,
  railGauge: 1.435,
});

const TOWER_BOX: readonly [number, number, number, number] = [622600, 5055200, 623850, 5056400];
const TOWER_NEIGHBOR_BOX: readonly [number, number, number, number] = [621500, 5054500, 625000, 5057500];
const POLE: RGB = [0.46, 0.48, 0.49], DARK: RGB = [0.24, 0.25, 0.26], HEAD: RGB = [0.36, 0.38, 0.40],
  LENS: RGB = [0.76, 0.78, 0.80], PED: RGB = [0.45, 0.44, 0.40], WBM: RGB = [0.44, 0.45, 0.44],
  WPOST: RGB = [0.30, 0.31, 0.31], STEEL: RGB = [0.33, 0.36, 0.38], RAIL: RGB = [0.28, 0.22, 0.17],
  TIE: RGB = [0.16, 0.12, 0.08], CAB: RGB = [0.70, 0.70, 0.68], WALL: RGB = [0.38, 0.40, 0.42],
  TRIM: RGB = [0.22, 0.24, 0.26], GLASS: RGB = [0.08, 0.11, 0.14];

interface SamplePt { readonly e: number; readonly n: number; readonly te: number; readonly tn: number; readonly re: number; readonly rn: number; readonly along: number; }
interface TowerPlacement { readonly e: number; readonly n: number; readonly ground: number; readonly height: number; readonly wScale: number; readonly yaw: number; readonly doubleCircuit: boolean; }

function sampleSpan(pts: readonly (readonly [number, number])[], minE: number, maxE: number, step: number): SamplePt[] {
  const cl: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    let [a0, b0] = pts[i], [a1, b1] = pts[i + 1];
    if (Math.max(a0, a1) < minE || Math.min(a0, a1) > maxE) continue;
    const de = a1 - a0;
    if (Math.abs(de) > 1e-9) {
      const clip = (x: number, lim: number): [number, number] => [lim, b0 + (b1 - b0) * ((lim - a0) / de)];
      if (a0 < minE) [a0, b0] = clip(a0, minE); else if (a0 > maxE) [a0, b0] = clip(a0, maxE);
      if (a1 < minE) [a1, b1] = clip(a1, minE); else if (a1 > maxE) [a1, b1] = clip(a1, maxE);
    }
    const push = (e: number, n: number) => {
      if (!cl.length || Math.hypot(e - cl[cl.length - 1][0], n - cl[cl.length - 1][1]) > 0.01) cl.push([e, n]);
    };
    push(a0, b0); push(a1, b1);
  }
  if (cl.length < 2) return [];
  const cum = [0];
  for (let i = 1; i < cl.length; i++) cum.push(cum[i - 1] + Math.hypot(cl[i][0] - cl[i - 1][0], cl[i][1] - cl[i - 1][1]));
  const total = cum[cum.length - 1];
  if (total < 1) return [];
  const count = Math.max(1, Math.round(total / step)), out: SamplePt[] = [];
  for (let k = 0, seg = 0; k <= count; k++) {
    const s = (k / count) * total;
    while (seg + 1 < cum.length - 1 && cum[seg + 1] < s) seg++;
    const sl = cum[seg + 1] - cum[seg], t = sl > 1e-9 ? Math.max(0, Math.min(1, (s - cum[seg]) / sl)) : 0;
    const [e0, n0] = cl[seg], [e1, n1] = cl[seg + 1], de = e1 - e0, dn = n1 - n0, l = Math.hypot(de, dn) || 1;
    out.push({ e: e0 + de * t, n: n0 + dn * t, te: de / l, tn: dn / l, re: dn / l, rn: -de / l, along: s });
  }
  return out;
}

const ID = new THREE.Matrix4();
function bar3(m: Mesher, parent: THREE.Matrix4, ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, k: RGB): void {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
  if (l < 1e-4) return;
  m.within(parent, (ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5, Math.atan2(-dz, dx), 0, Math.atan2(dy, Math.hypot(dx, dz)));
  m.box(0, 0, 0, l, thick, thick, k, false);
}

export function causewayCustomTowers(): TowerPlacement[] {
  const out: TowerPlacement[] = [];
  // Read unclipped neighbours so boundary towers (e.g. Port Hastings transition tower) get their true bisector yaw.
  for (const line of causewayTransmissionLines(TOWER_NEIGHBOR_BOX)) {
    line.towers.forEach((t, i) => {
      if (t.e < TOWER_BOX[0] || t.e > TOWER_BOX[2] || t.n < TOWER_BOX[1] || t.n > TOWER_BOX[3]) return;
      const a = line.towers[Math.max(0, i - 1)], b = line.towers[Math.min(line.towers.length - 1, i + 1)];
      out.push({
        e: t.e, n: t.n, ground: t.ground ?? 0, height: t.height,
        wScale: towerWidthScale(t.height, t.kind), yaw: Math.atan2(a.e - b.e, b.n - a.n), doubleCircuit: line.circuits === 2,
      });
    });
  }
  return out;
}

const FACES: readonly [number, number][] = [[0, 1], [1, 3], [3, 2], [2, 0]];

function addTower(m: Mesher, t: TowerPlacement, low: boolean): void {
  const H = t.height, bw = t.wScale * 0.13, fr = m.frame;
  const legT = low ? 0.24 : 0.20, brT = low ? 0.14 : 0.12, armT = low ? 0.26 : 0.22;
  const brace = (cFn: (s: number, f: number) => [number, number, number], steps: number, fMax: number) => {
    for (let k = 0; k < steps; k++) {
      const f0 = (k / steps) * fMax, f1 = ((k + 1) / steps) * fMax;
      for (const [ca, cb] of FACES) {
        const a0 = cFn(ca, f0), b0 = cFn(cb, f0), a1 = cFn(ca, f1), b1 = cFn(cb, f1);
        bar3(m, fr, a0[0], a0[1], a0[2], b1[0], b1[1], b1[2], brT, STEEL);
        if (!low) bar3(m, fr, a1[0], a1[1], a1[2], b0[0], b0[1], b0[2], brT, STEEL);
      }
    }
  };
  if (t.doubleCircuit) {
    const hw = (f: number) => f <= 0.62 ? bw * (1 - f) : bw * 0.38 * Math.max(0.06, 1 - ((f - 0.62) / 0.38) * 0.94);
    const cn = (s: number, f: number): [number, number, number] => { const w = hw(f); return [s & 1 ? w : -w, f * H, s & 2 ? w : -w]; };
    for (let s = 0; s < 4; s++) {
      const a = cn(s, 0), md = cn(s, 0.62), tp = cn(s, 1);
      bar3(m, fr, a[0], a[1] - 0.6, a[2], md[0], md[1], md[2], legT, STEEL);
      bar3(m, fr, md[0], md[1], md[2], tp[0], tp[1], tp[2], legT * 0.85, STEEL);
    }
    brace(cn, low ? 4 : 7, 0.94);
    for (const [f, sp] of [[0.66, 5.8], [0.79, 6.2], [0.92, 5.8]]) {
      const y = f * H, w = hw(f);
      bar3(m, fr, -sp, y, 0, sp, y, 0, armT, STEEL);
      for (const sd of [-1, 1]) {
        bar3(m, fr, sd * w, y + 1.5, 0, sd * sp, y, 0, brT * 1.15, STEEL);
        if (!low) bar3(m, fr, sd * w, y - 0.9, 0, sd * sp * 0.75, y, 0, brT, STEEL);
      }
    }
    bar3(m, fr, -1.2, H, 0, 1.2, H, 0, brT * 1.1, STEEL);
    return;
  }
  const wF = 0.74, wW = bw * 0.30, topSp = 4.6, yW = wF * H, yT = H;
  const cn = (s: number, f: number): [number, number, number] => { const w = bw + (wW - bw) * (f / wF); return [s & 1 ? w : -w, f * H, s & 2 ? w : -w]; };
  for (let s = 0; s < 4; s++) { const a = cn(s, 0), b = cn(s, wF); bar3(m, fr, a[0], a[1] - 0.6, a[2], b[0], b[1], b[2], legT, STEEL); }
  brace(cn, low ? 3 : 5, wF);
  for (const sd of [-1, 1]) {
    for (const z of [-wW * 0.85, wW * 0.85]) bar3(m, fr, sd * wW, yW, z, sd * topSp, yT, 0, legT * 0.95, STEEL);
    bar3(m, fr, 0, yW + (yT - yW) * 0.35, 0, sd * topSp * 0.68, yT, 0, brT * 1.1, STEEL);
  }
  bar3(m, fr, -topSp - 0.4, yT, 0, topSp + 0.4, yT, 0, armT, STEEL);
  bar3(m, fr, -topSp * 0.72, yT - 1.3, 0, topSp * 0.72, yT - 1.3, 0, brT * 1.1, STEEL);
}

export class CausewayFixtures {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly solids: Solid[] = [];
  readonly nwLights: readonly SamplePt[];
  readonly eastLights: readonly SamplePt[];
  readonly towers: readonly TowerPlacement[];
  readonly low: boolean;
  private readonly box: readonly [number, number, number, number];
  private readonly cullPts: Float64Array;
  private stamp = '';
  private built = false;

  constructor(readonly site: CausewaySite, private readonly terrain: Terrain, low = terrain.low, private readonly includeStaticSeGates = true, private readonly widenedEastApproach = false) {
    this.low = low;
    this.group.name = 'Causeway fixtures';
    const [ve, vn] = site.village, F = CAUSEWAY_FIXTURES;
    this.nwLights = sampleSpan(site.hwPts, F.nwLightMinE, F.nwLightMaxE, F.nwLightSpacing);
    this.eastLights = sampleSpan(site.eastHwPts, F.eastLightMinE, F.eastLightMaxE, F.eastLightSpacing);
    this.towers = causewayCustomTowers();
    const cc: number[] = [];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const tr = (e: number, n: number) => {
      const x = e - ve, z = vn - n;
      cc.push(x, z);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    };
    const addLights = (list: readonly SamplePt[], off: (e: number) => number, r: number) => {
      for (const s of list) {
        const d = off(s.e), e = s.e + s.re * d, n = s.n + s.rn * d;
        tr(e, n);
        this.solids.push({ x: e - ve, z: vn - n, half: r, halfWidth: r, heading: Math.atan2(s.te, s.tn) });
      }
    };
    addLights(this.nwLights, () => F.nwLightOffset, 0.30);
    addLights(this.eastLights, e => this.eastLightOffsetAt(e), 0.25);
    // Weather/camera lattice mast solid.
    const ms = sampleSpan(site.hwPts, F.weatherMastE - 2, F.weatherMastE + 2, 4);
    if (ms.length) {
      const s = ms[0], e = s.e + s.re * F.weatherMastOffset, n = s.n + s.rn * F.weatherMastOffset;
      tr(e, n);
      this.solids.push({ x: e - ve, z: vn - n, half: 0.45, halfWidth: 0.45, heading: Math.atan2(s.te, s.tn) });
    }
    // Approach W-beam guardrail solids at both ends of the swing bridge.
    const eastRailHi = this.widenedEastApproach ? 623748 : 623812;
    for (const [pts, lo, hi, lat] of [
      [site.hwPts, 623588, 623618, 4.15],
      [site.hwPts, 623562, 623610, -4.25],
      [site.eastHwPts, 623716, eastRailHi, 4.20],
      [site.eastHwPts, 623716, eastRailHi, -4.20],
    ] as const) {
      const sp = sampleSpan(pts, lo, hi, 3.8);
      for (let i = 0; i + 1 < sp.length; i++) {
        const a = sp[i], b = sp[i + 1];
        const ae = a.e + a.re * lat, an = a.n + a.rn * lat, be = b.e + b.re * lat, bn = b.n + b.rn * lat;
        const sl = Math.hypot(be - ae, bn - an);
        tr((ae + be) * 0.5, (an + bn) * 0.5);
        this.solids.push({ x: (ae + be) * 0.5 - ve, z: vn - (an + bn) * 0.5, half: sl * 0.5 + 0.1, halfWidth: 0.22, heading: Math.atan2(be - ae, bn - an) });
      }
    }
    for (const t of this.towers) tr(t.e, t.n);
    for (const [ce, cn] of canalLockCullPoints()) tr(ce, cn);
    this.solids.push(...canalLockSolids(site.village));
    tr(F.lockHouseE, F.lockHouseN);
    this.solids.push({ x: F.lockHouseE - ve, z: vn - F.lockHouseN, half: 3.0, halfWidth: 2.3, heading: THREE.MathUtils.degToRad(F.lockHouseAz) });
    this.cullPts = new Float64Array(cc);
    this.box = [x0, z0, x1, z1];
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (terrain.uniforms?.winterCover) snowRoof(material, terrain.uniforms.winterCover);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.name = 'Causeway fixtures mesh';
    this.mesh.userData.shadowSet = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  private eastLightOffsetAt(e: number): number {
    if (!this.widenedEastApproach) return CAUSEWAY_FIXTURES.eastLightOffset;
    const u = Math.max(0, Math.min(1, (e - 623746) / 70));
    return -(4.9 + 2.2 * u * u * (3 - 2 * u));
  }

  private near(c: THREE.Vector3): boolean {
    if (!this.cullPts.length) return false;
    const lim = CAUSEWAY_FIXTURES.cullDistance, lim2 = lim * lim;
    const dx = Math.max(this.box[0] - c.x, 0, c.x - this.box[2]), dz = Math.max(this.box[1] - c.z, 0, c.z - this.box[3]);
    if (dx * dx + dz * dz >= lim2) return false;
    for (let i = 0; i < this.cullPts.length; i += 2) {
      const a = c.x - this.cullPts[i], b = c.z - this.cullPts[i + 1];
      if (a * a + b * b < lim2) return true;
    }
    return false;
  }

  private groundAt(e: number, n: number): number | null {
    const [ve, vn] = this.site.village, x = e - ve, z = vn - n;
    return this.terrain.meshHeightAt?.(x, z, true) ?? this.terrain.heightAt(x, z);
  }

  update(camera: THREE.Vector3): boolean {
    const vis = this.near(camera);
    this.group.visible = vis;
    if (!vis) return false;
    if ((this.terrain.pending ?? 0) > 0) return this.built;
    const b = this.site.box;
    const stamp = this.terrain.drawnOver?.(b[0], b[1], b[2] + 380, b[3]) ?? String(this.terrain.dataRevision ?? 0);
    if (this.built && stamp === this.stamp) return true;
    this.stamp = stamp;
    this.built = true;

    const [ve, vn] = this.site.village, F = CAUSEWAY_FIXTURES, m = new Mesher(!!this.terrain.uniforms?.winterCover), seg = this.low ? 5 : 6;
    m.noSnow();
    // 1. NW cobra-head streetlights on concrete pedestals.
    for (const s of this.nwLights) {
      const e = s.e + s.re * F.nwLightOffset, n = s.n + s.rn * F.nwLightOffset, y = this.groundAt(e, n);
      if (y === null) continue;
      m.at(e - ve, y, vn - n, Math.atan2(s.rn, s.re));
      m.box(0, -0.18, 0, 0.56, 1.15, 0.56, PED, true);
      m.cyl(0, 5.1, 0, 0.11, 9.4, POLE, 'y', seg, 0.065);
      m.box(1.05, 9.65, 0, 2.1, 0.09, 0.09, POLE, false);
      m.box(2.05, 9.62, 0, 0.68, 0.14, 0.28, HEAD, false);
      if (!this.low) m.box(2.08, 9.54, 0, 0.44, 0.03, 0.20, LENS, false);
    }
    // 2. Port Hastings curved-davit streetlights east of swing bridge.
    for (const s of this.eastLights) {
      const off = this.eastLightOffsetAt(s.e), e = s.e + s.re * off, n = s.n + s.rn * off, y = this.groundAt(e, n);
      if (y === null) continue;
      m.at(e - ve, y, vn - n, Math.atan2(s.rn, s.re));
      const fr = m.frame;
      m.cyl(0, 4.7, 0, 0.11, 9.6, POLE, 'y', seg, 0.07);
      bar3(m, fr, 0, 9.4, 0, 1.3, 10.25, 0, 0.09, POLE);
      bar3(m, fr, 1.3, 10.25, 0, 2.45, 10.35, 0, 0.08, POLE);
      m.at(e - ve, y, vn - n, Math.atan2(s.rn, s.re));
      m.box(2.45, 10.28, 0, 0.62, 0.14, 0.26, HEAD, false);
    }
    // 3. NW canal weather/camera lattice mast + lock utility building.
    const ms = sampleSpan(this.site.hwPts, F.weatherMastE - 2, F.weatherMastE + 2, 4);
    if (ms.length) {
      const s = ms[0], e = s.e + s.re * F.weatherMastOffset, n = s.n + s.rn * F.weatherMastOffset, y = this.groundAt(e, n);
      if (y !== null) {
        m.at(e - ve, y, vn - n, Math.atan2(s.rn, s.re));
        m.box(0, 0.15, 0, 0.65, 0.9, 0.65, PED, true);
        m.box(0.24, 1.85, 0, 0.42, 0.85, 0.56, CAB, false);
        for (const [sx, sz] of [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]]) m.box(sx, 5.4, sz, 0.05, 10.6, 0.05, POLE, true);
        for (let h = 1.2; h <= 10.2; h += 1.5) m.box(0, h, 0, 0.46, 0.05, 0.46, DARK, false);
      }
    }
    {
      const y = this.groundAt(F.lockHouseE, F.lockHouseN);
      if (y !== null) {
        m.at(F.lockHouseE - ve, y, vn - F.lockHouseN, Math.PI / 2 - THREE.MathUtils.degToRad(F.lockHouseAz));
        m.snowBase(y, 'normal');
        m.box(0, 2.35, 0, 5.8, 5.5, 4.4, WALL, true);
        m.box(0, 5.18, 0, 6.0, 0.22, 4.6, TRIM, false);
        m.noSnow();
        m.box(0, 3.85, 2.22, 2.6, 0.85, 0.06, GLASS, false);
        m.box(0, 1.15, 2.22, 1.0, 2.1, 0.06, TRIM, false);
      }
    }
    // 4. Approach W-beam steel guardrails at both ends of the swing bridge.
    const eastRailHi = this.widenedEastApproach ? 623748 : 623812;
    for (const [pts, lo, hi, lat] of [
      [this.site.hwPts, 623588, 623618, 4.15],
      [this.site.hwPts, 623562, 623610, -4.25],
      [this.site.eastHwPts, 623716, eastRailHi, 4.20],
      [this.site.eastHwPts, 623716, eastRailHi, -4.20],
    ] as const) {
      const sp = sampleSpan(pts, lo, hi, 3.8);
      for (let i = 0; i < sp.length; i++) {
        const s = sp[i], e = s.e + s.re * lat, n = s.n + s.rn * lat, y = this.groundAt(e, n);
        if (y === null) continue;
        m.at(e - ve, y, vn - n, Math.atan2(s.tn, s.te));
        m.box(0, 0.28, 0, 0.14, 1.08, 0.14, WPOST, true);
        if (i + 1 < sp.length) {
          const b = sp[i + 1], be = b.e + b.re * lat, bn = b.n + b.rn * lat, by = this.groundAt(be, bn);
          if (by !== null) bar3(m, ID, e - ve, y + 0.58, vn - n, be - ve, by + 0.58, vn - bn, 0.28, WBM);
        }
      }
    }
    // 5. Parallel single-track railway steel rails (+ timber ties on desktop).
    const rs = sampleSpan(this.site.railPts, F.railTrackMinE, F.railTrackMaxE, this.low ? 10 : 5);
    if (rs.length >= 2) {
      const hg = F.railGauge * 0.5, ry = rs.map(s => this.groundAt(s.e, s.n));
      for (let i = 0; i + 1 < rs.length; i++) {
        const y0 = ry[i], y1 = ry[i + 1];
        if (y0 === null || y1 === null) continue;
        const a = rs[i], b = rs[i + 1];
        for (const sd of [-1, 1]) {
          bar3(m, ID, a.e + a.re * sd * hg - ve, y0 + 0.08, vn - (a.n + a.rn * sd * hg), b.e + b.re * sd * hg - ve, y1 + 0.08, vn - (b.n + b.rn * sd * hg), 0.09, RAIL);
        }
      }
      if (!this.low) {
        for (const s of sampleSpan(this.site.railPts, 622600, 623620, 2.6)) {
          const y = this.groundAt(s.e, s.n);
          if (y !== null) { m.at(s.e - ve, y + 0.03, vn - s.n, Math.atan2(s.tn, s.te)); m.box(0, 0, 0, 0.22, 0.06, 2.35, TIE, true); }
        }
      }
    }
    // 6. Real silhouettes of the 10 causeway transmission towers.
    const sl = this.terrain.seaLevel ?? -0.2, ex = this.terrain.exag ?? 1.5;
    for (const t of this.towers) {
      const y = t.ground > sl ? sl + (t.ground - sl) * ex : t.ground;
      m.at(t.e - ve, y, vn - t.n, t.yaw);
      addTower(m, t, this.low);
    }
    // 7. Canso Canal concrete walls, lock chamber, gate recesses, sector gates, approach walls and boom piers.
    buildCanalLockGeometry(m, this.site.village, sl, ex, this.low, this.includeStaticSeGates);

    const old = this.mesh.geometry, next = m.geometry();
    next.computeBoundingSphere();
    this.mesh.geometry = next;
    this.mesh.visible = (next.index?.count ?? next.getAttribute('position')?.count ?? 0) > 0;
    old.dispose();
    return true;
  }

  resolveSolids(body: Pushable): void { pushOut(body, this.solids, true); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
