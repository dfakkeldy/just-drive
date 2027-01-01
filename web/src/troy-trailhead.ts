import { YardParts } from './areas/destructible';
import * as THREE from 'three';
import { pushOut, type Pushable, type Solid } from './parked';
import type { Road } from './roads';
import type { Site, SiteSurface, Terrain } from './terrain';
import { Mesher, type RGB } from './yard-kit';
import { snowRoof } from './weather-surfaces';

type Pt = readonly [number, number];
const O: Pt = [621300, 5060900];
const pt = (de: number, dn: number): Pt => [O[0] + de, O[1] + dn];
const pts = (arr: readonly Pt[]): readonly Pt[] => arr.map(([e, n]) => pt(e, n));
// Highway 19 centreline near Troy turnoff (621509.01, 5060968.63) with west unit normal (-0.986, -0.165).
const HWY_E = 621509.01, HWY_N = 5060968.63, HWY_WX = -0.986, HWY_WN = -0.165;
const PAD_GROUND = 5.65;

export const TROY_TRAILHEAD = Object.freeze({
  lotCenter: pt(8, -10),
  accessRoad: pts([[206, 67], [202, 62], [190, 52], [152, 20], [106, -19], [75, -44], [57, -50], [37, -45], [22, -36], [8, -10]]),
  parkingLot: pts([[26, -37], [27, -29], [18, -5], [8, 19], [-1, 22], [-14, 17], [-8, -6], [3, -32], [14, -40]]),
  trailConnector: pts([[-5, 18], [-12, 24], [-24, 30], [-42, 30], [-64, 28]]),
  hwySign: { e: O[0] + 196, n: O[1] + 50, az: 52 },
  infoBoard: { e: O[0] - 11.5, n: O[1] + 14.5, az: 148 },
  shelter: { e: O[0] - 22, n: O[1] + 27, az: 145 },
  kiosk: { e: O[0] - 16, n: O[1] + 32, az: 145 },
  fences: [
    pts([[13, -39], [3, -24], [-7, -5], [-10, 6]]),
    pts([[-11, 9], [-13, 16], [-9, 18]]),
    pts([[-2, 20], [8, 21]]),
    pts([[27, -36], [33, -34]]),
  ] as readonly (readonly Pt[])[],
  bollards: pts([[-7.4, 18.8], [-3.6, 19.8]]),
  markerPost: pt(-2.2, 22.2),
  padGround: PAD_GROUND,
  cullDistance: 900,
});

const p = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const GREY = p(0xaba599), WOOD = p(0x886442), FASCIA = p(0x745034), TEAL = p(0x1f8c68),
  GREEN = p(0x165a44), MEDAL = p(0x6e9d7d), CREAM = p(0xe8e2d0), WHITE = p(0xf0eee8),
  BLUE = p(0x2d6c88), YEL = p(0xd9cf55), INK = p(0x283236);

type Seg = { a: number; b: number; len: number; ux: number; uz: number };
const makeSegs = (a: readonly [number, number][]): Seg[] => {
  const out: Seg[] = [];
  for (let i = 1; i < a.length; i++) {
    const dx = a[i][0] - a[i - 1][0], dz = a[i][1] - a[i - 1][1], len = Math.hypot(dx, dz);
    if (len > 1e-4) out.push({ a: a[i - 1][0], b: a[i - 1][1], len, ux: dx / len, uz: dz / len });
  }
  return out;
};
const polyDist = (segs: readonly Seg[], x: number, z: number): number => {
  let min = Infinity;
  for (const s of segs) {
    const dx = x - s.a, dz = z - s.b, t = Math.max(0, Math.min(s.len, dx * s.ux + dz * s.uz));
    const d = Math.hypot(dx - s.ux * t, dz - s.uz * t);
    if (d < min) min = d;
  }
  return min;
};
const edgeDepth = (poly: readonly [number, number][], x: number, z: number): number => {
  let inside = false, near = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], dx = bx - ax, dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + dx * (z - az) / dz) inside = !inside;
    const l2 = dx * dx + dz * dz, t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < near) near = d;
  }
  return inside ? near : -near;
};
const inBox = (x: number, z: number, b: readonly [number, number, number, number]) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
const boxOf = (arr: readonly [number, number][], pad: number): [number, number, number, number] => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of arr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
};

export class TroyTrailheadSite {
  readonly sites: Site[] = [];
  readonly added: Road[] = [];
  readonly box: readonly [number, number, number, number];
  private readonly lotPoly: readonly [number, number][];
  private readonly accessSegs: readonly Seg[];
  private readonly connSegs: readonly Seg[];
  private readonly mouth: readonly [number, number];
  private readonly pad: readonly [number, number];

  static forArea(areaId: string, village: readonly [number, number], mid?: readonly [number, number, number, number]): TroyTrailheadSite | null {
    if (mid) {
      const [e, n] = TROY_TRAILHEAD.lotCenter;
      return e >= mid[0] && e <= mid[2] && n >= mid[1] && n <= mid[3] ? new TroyTrailheadSite(village) : null;
    }
    return areaId === 'cansocauseway' ? new TroyTrailheadSite(village) : null;
  }

  constructor(readonly village: readonly [number, number]) {
    const [ve, vn] = village;
    const toW = ([e, n]: Pt): [number, number] => [e - ve, vn - n];
    const acc = TROY_TRAILHEAD.accessRoad.map(toW), lot = TROY_TRAILHEAD.parkingLot.map(toW), con = TROY_TRAILHEAD.trailConnector.map(toW);
    this.lotPoly = lot; this.accessSegs = makeSegs(acc); this.connSegs = makeSegs(con);
    this.mouth = acc[0]; this.pad = toW(pt(-19, 30));
    this.box = boxOf([...acc, ...lot, ...con], 12);
    const lBox = boxOf(lot, 6), aBox = boxOf(acc, 7), cBox = boxOf(con, 4);
    const flat = (_x: number, _z: number, g: number) => g;
    this.sites.push(
      {
        box: lBox, maxTexel: 2,
        height: (x, z, g) => {
          const d = edgeDepth(lot, x, z);
          if (d >= 0) return PAD_GROUND;
          if (d <= -5) return g;
          const t = (d + 5) / 5;
          return g + (PAD_GROUND - g) * (t * t * (3 - 2 * t));
        },
        surface: (x, z): SiteSurface | null => { const d = edgeDepth(lot, x, z); return d >= -2 ? { dist: Math.max(6.5, 10 - d), half: 10, kind: 8 } : null; },
        clearCanopy: (x, z) => inBox(x, z, lBox) && edgeDepth(lot, x, z) >= -3.5,
      },
      {
        box: aBox, maxTexel: 2, height: flat,
        surface: (x, z): SiteSurface | null => {
          if (edgeDepth(lot, x, z) >= -0.5) return null;
          // Keep Highway 19 asphalt and west white edge stripe intact across L8 and L7 (2 m/texel bilinear stencil).
          const westOfHwy = (x + ve - HWY_E) * HWY_WX + (vn - z - HWY_N) * HWY_WN;
          if (westOfHwy < 5.8) return null;
          const dist = polyDist(this.accessSegs, x, z), md = Math.hypot(x - this.mouth[0], z - this.mouth[1]);
          const half = md < 12 ? 2.8 + (1 - md / 12) * 2.2 : 2.8;
          // Shift dist and half together near the Highway 19 shoulder seam so bilinear blending with Highway 19 never drops below 3.6 m.
          const bias = westOfHwy < 12 ? (1 - (westOfHwy - 5.8) / 6.2) * 3.9 : 0;
          return dist <= half + 1.4 ? { dist: dist + bias, half: half + bias, kind: 4, gravelDrive: true } : null;
        },
        clearCanopy: (x, z) => inBox(x, z, aBox) && polyDist(this.accessSegs, x, z) <= 5.5,
      },
      {
        box: cBox, maxTexel: 2, height: flat,
        surface: (x, z): SiteSurface | null => {
          if (edgeDepth(lot, x, z) >= -0.5) return null;
          const dist = polyDist(this.connSegs, x, z);
          return dist <= 2.6 ? { dist, half: 1.5, kind: 4, gravelDrive: true } : null;
        },
        clearCanopy: (x, z) => inBox(x, z, cBox) && (polyDist(this.connSegs, x, z) <= 4.5 || Math.hypot(x - this.pad[0], z - this.pad[1]) <= 10),
      },
    );
    // Registered as kind 3 (drivable gravel road) so Places jumps to troy-station land directly at the parking lot.
    this.added.push({ id: 910100, name: 'Troy Station Road', kind: 3, bridge: false, halfWidth: 2.8, pts: TROY_TRAILHEAD.accessRoad.map(([e, n]) => [e, n]) });
  }

  private covers(e: number, n: number, pad: number): boolean {
    const x = e - this.village[0], z = this.village[1] - n;
    return inBox(x, z, this.box) && (edgeDepth(this.lotPoly, x, z) >= -pad || polyDist(this.accessSegs, x, z) <= 3.6 + pad
      || polyDist(this.connSegs, x, z) <= 2.2 + pad || Math.hypot(x - this.pad[0], z - this.pad[1]) <= 9 + pad);
  }
  readonly excludesTree = (e: number, n: number): boolean => this.covers(e, n, 2.5);
  readonly excludesGrass = (e: number, n: number): boolean => this.covers(e, n, 1.0);
}

export class TroyTrailhead {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly solids: Solid[] = [];
  readonly low: boolean;
  private readonly cx: number;
  private readonly cz: number;
  private readonly parts=new YardParts();
  private stamp = '';
  private built = false;

  constructor(readonly site: TroyTrailheadSite, private readonly terrain: Terrain, private readonly village: readonly [number, number], low = terrain.low) {
    this.low = low;
    this.group.name = 'Troy Station trailhead';
    this.cx = TROY_TRAILHEAD.lotCenter[0] - village[0];
    this.cz = village[1] - TROY_TRAILHEAD.lotCenter[1];
    const addS = (e: number, n: number, az: number, depthAlongAz: number, widthAcrossAz: number) =>
      this.solids.push({ x: e - village[0], z: village[1] - n, half: depthAlongAz * 0.5, halfWidth: widthAcrossAz * 0.5, heading: THREE.MathUtils.degToRad(az) });
    for (const run of TROY_TRAILHEAD.fences) {
      for (let i = 1; i < run.length; i++) {
        const [ae, an] = run[i - 1], [be, bn] = run[i];
        addS((ae + be) * 0.5, (an + bn) * 0.5, Math.atan2(be - ae, bn - an) * 180 / Math.PI, Math.hypot(be - ae, bn - an) + 0.16, 0.22);
      }
    }
    for (const [e, n] of TROY_TRAILHEAD.bollards) addS(e, n, 0, 0.24, 0.24);
    const T = TROY_TRAILHEAD;
    addS(T.markerPost[0], T.markerPost[1], 0, 0.20, 0.20);
    // Placed structures face `az` along local +z (depth) and span left/right across `az` along local x (width).
    addS(T.hwySign.e, T.hwySign.n, T.hwySign.az, 0.35, 2.3);
    addS(T.infoBoard.e, T.infoBoard.n, T.infoBoard.az, 0.30, 1.35);
    addS(T.kiosk.e, T.kiosk.n, T.kiosk.az, 0.45, 2.3);
    addS(T.shelter.e, T.shelter.n, T.shelter.az, 2.6, 3.2);
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (terrain.uniforms?.winterCover) snowRoof(material, terrain.uniforms.winterCover);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.name = 'Troy Station trailhead mesh';
    this.mesh.userData.shadowSet = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.group.add(this.mesh);
    this.group.visible = false;
  }

  private gAt(e: number, n: number): number | null {
    const x = e - this.village[0], z = this.village[1] - n;
    return this.terrain.meshHeightAt?.(x, z, true) ?? this.terrain.heightAt(x, z);
  }

  update(camera: THREE.Vector3): void {
    this.group.visible = Math.hypot(camera.x - this.cx, camera.z - this.cz) < TROY_TRAILHEAD.cullDistance;
    if (!this.group.visible) return;
    const b = this.site.box, stamp = this.terrain.drawnOver?.(b[0], b[1], b[2], b[3]) ?? String(this.terrain.dataRevision ?? 0);
    if (this.built && stamp === this.stamp) return;
    this.stamp = stamp; this.built = true;

    const [ve, vn] = this.village, m = new Mesher(!!this.terrain.uniforms?.winterCover), seg = this.low ? 5 : 8, T = TROY_TRAILHEAD;
    m.noSnow();
    const place = (e: number, n: number, az: number): boolean => {
      const y = this.gAt(e, n);
      if (y === null) return false;
      m.at(e - ve, y, vn - n, THREE.MathUtils.degToRad(180 - az));
      return true;
    };

    // Contacts start with each fence run, then the bollards and five landmarks.
    const marker=this.solids.length-5, bollards=marker-T.bollards.length;
    let fence=0;
    if (place(T.hwySign.e, T.hwySign.n, T.hwySign.az)) {
      const first=m.pos.length/3;
      for (const x of [-1.08, 1.08]) { m.cyl(x, 0.95, 0, 0.085, 2.95, GREY, 'y', seg); m.cyl(x, 2.48, 0, 0.085, 0.14, GREY, 'y', seg, 0.01); }
      m.box(0, 1.62, 0, 2.08, 1.24, 0.09, GREEN, false);
      m.box(0, 1.12, 0.055, 1.98, 0.24, 0.02, CREAM, false);
      m.box(0, 1.38, 0.055, 1.88, 0.24, 0.02, WHITE, false);
      m.cyl(0, 2.26, 0, 0.34, 0.10, MEDAL, 'z', this.low ? 8 : 12);
      m.cyl(0, 2.26, 0.055, 0.24, 0.02, GREEN, 'z', this.low ? 8 : 12);
      if (!this.low) { m.box(-0.28, 1.78, 0.055, 1.15, 0.09, 0.015, CREAM, false); m.box(-0.34, 1.62, 0.055, 1.0, 0.08, 0.015, CREAM, false); m.box(0.68, 1.72, 0.055, 0.28, 0.28, 0.015, BLUE, false); }
      this.parts.record(marker+1,'sign',first,m.pos.length/3);
    }
    T.fences.forEach((run, rIdx) => {
      for (let i = 1; i < run.length; i++) {
        const [ae, an] = run[i - 1], [be, bn] = run[i], len = Math.hypot(be - ae, bn - an);
        const slot=fence++;
        if (len < 0.2) continue;
        const first=m.pos.length/3;
        const nP = Math.max(1, Math.round(len / 2.5)), yaw = Math.atan2(bn - an, be - ae);
        const ys = Array.from({ length: nP + 1 }, (_, j) => this.gAt(ae + (be - ae) * j / nP, an + (bn - an) * j / nP));
        for (let j = i > 1 ? 1 : 0; j <= nP; j++) {
          const y = ys[j]; if (y === null) continue;
          const gate = (rIdx === 0 && ((i === 1 && j === 0) || (i === run.length - 1 && j === nP))) || (rIdx === 3 && i === 1 && j === 0);
          const tall = gate ? 1.55 : 1.08;
          m.at(ae + (be - ae) * j / nP - ve, y, vn - (an + (bn - an) * j / nP), yaw);
          m.cyl(0, tall * 0.5 - 0.25, 0, gate ? 0.11 : 0.085, tall + 0.5, GREY, 'y', seg);
          if (rIdx === 0 && i === run.length - 1 && j === nP) {
            m.box(-0.32, 0.72, 0.11, 0.56, 0.42, 0.03, WHITE, false);
            if (!this.low) m.box(-0.32, 0.78, 0.13, 0.44, 0.08, 0.015, INK, false);
          }
        }
        for (let j = 0; j < nP; j++) {
          const y0 = ys[j], y1 = ys[j + 1]; if (y0 === null || y1 === null) continue;
          const sl = len / nP, r = 0.055;
          m.at(ae + (be - ae) * j / nP - ve, y0, vn - (an + (bn - an) * j / nP), yaw);
          for (const h of [0.46, 0.90]) {
            const ya = h, yb = h + y1 - y0;
            m.quad([[0, ya + r, r], [sl, yb + r, r], [sl, yb + r, -r], [0, ya + r, -r]], GREY);
            m.quad([[0, ya - r, r], [sl, yb - r, r], [sl, yb + r, r], [0, ya + r, r]], GREY);
            m.quad([[0, ya + r, -r], [sl, yb + r, -r], [sl, yb - r, -r], [0, ya - r, -r]], GREY);
            m.quad([[0, ya - r, -r], [sl, yb - r, -r], [sl, yb - r, r], [0, ya - r, r]], GREY);
          }
        }
        this.parts.record(slot,'fence',first,m.pos.length/3);
      }
    });
    if (place(T.infoBoard.e, T.infoBoard.n, T.infoBoard.az)) {
      const first=m.pos.length/3;
      for (const x of [-0.62, 0.62]) { m.cyl(x, 1.05, 0, 0.08, 2.9, GREY, 'y', seg); m.cyl(x, 2.55, 0, 0.08, 0.14, GREY, 'y', seg, 0.01); }
      m.box(0, 1.72, 0, 1.18, 1.44, 0.08, GREEN, false);
      if (!this.low) for (let r = 0; r < 4; r++) for (const x of [-0.26, 0.26]) m.box(x, 2.12 - r * 0.26, 0.05, 0.42, 0.18, 0.015, r % 2 === 0 ? YEL : CREAM, false);
      else m.box(0, 1.72, 0.05, 0.92, 1.05, 0.015, CREAM, false);
      this.parts.record(marker+2,'sign',first,m.pos.length/3);
    }
    T.bollards.forEach(([e, n], bi) => {
      if (!place(e, n, 155)) return;
      const first=m.pos.length/3;
      m.cyl(0, 0.55, 0, 0.11, 1.9, GREY, 'y', seg);
      m.box(0, 1.32, 0.12, 0.46, 0.36, 0.03, WHITE, false);
      m.box(0, 0.95, 0.12, bi ? 0.40 : 0.34, bi ? 0.30 : 0.26, 0.03, bi ? WHITE : GREEN, false);
      this.parts.record(bollards+bi,'post',first,m.pos.length/3);
    });
    if (place(T.markerPost[0], T.markerPost[1], 155)) {
      const first=m.pos.length/3;
      m.box(0, 0.65, 0, 0.09, 1.7, 0.09, WOOD, true);
      m.box(0, 1.38, 0.06, 0.34, 0.46, 0.03, WHITE, false);
      m.box(0, 1.24, 0.08, 0.28, 0.22, 0.015, BLUE, false);
      this.parts.record(marker,'post',first,m.pos.length/3);
    }
    if (place(T.shelter.e, T.shelter.n, T.shelter.az)) {
      const first=m.pos.length/3;
      for (const x of [-1.45, 1.45]) for (const z of [-1.2, 1.2]) m.box(x, 0.85, z, 0.16, 3.1, 0.16, GREY, true);
      m.snowBase(null, 'metal');
      m.box(0, 2.35, 0, 3.3, 0.14, 2.8, FASCIA, false);
      const L = 1.9, W = 1.65, ev = 2.42, tp = 3.25;
      // All hip roof exterior faces wound CCW from above (upward normals).
      m.quad([[-L, ev, -W], [-0.55, tp, 0], [0.55, tp, 0], [L, ev, -W]], TEAL);
      m.quad([[-0.55, tp, 0], [-L, ev, W], [L, ev, W], [0.55, tp, 0]], TEAL);
      m.tri(-L, ev, -W, -L, ev, W, -0.55, tp, 0, TEAL);
      m.tri(L, ev, W, L, ev, -W, 0.55, tp, 0, TEAL);
      m.noSnow();
      m.box(0, 0.76, 0, 1.9, 0.08, 0.78, WOOD, false);
      for (const z of [-0.66, 0.66]) m.box(0, 0.46, z, 1.9, 0.07, 0.28, WOOD, false);
      for (const x of [-0.70, 0.70]) m.box(x, 0.38, 0, 0.10, 0.76, 1.48, WOOD, true);
      this.parts.record(marker+4,'shelter',first,m.pos.length/3);
    }
    if (place(T.kiosk.e, T.kiosk.n, T.kiosk.az)) {
      const first=m.pos.length/3;
      for (const x of [-1.05, 1.05]) m.box(x, 0.90, 0, 0.16, 3.2, 0.16, GREY, true);
      m.box(0, 1.58, 0, 2.25, 1.28, 0.10, WOOD, false);
      m.box(0, 1.64, 0.06, 2.05, 1.02, 0.02, BLUE, false);
      if (!this.low) for (const x of [-0.58, 0.14, 0.72]) m.box(x, 1.64, 0.075, 0.48, 0.78, 0.015, x > 0.5 ? YEL : CREAM, false);
      m.box(0, 0.58, 0.06, 2.05, 0.46, 0.02, WHITE, false);
      m.snowBase(null, 'metal');
      m.box(0, 2.40, 0, 2.55, 0.12, 0.88, FASCIA, false);
      // Both pitched kiosk roof slopes wound CCW from above (upward normals).
      m.quad([[-1.42, 2.46, -0.60], [-1.42, 2.82, 0], [1.42, 2.82, 0], [1.42, 2.46, -0.60]], TEAL);
      m.quad([[-1.42, 2.82, 0], [-1.42, 2.46, 0.60], [1.42, 2.46, 0.60], [1.42, 2.82, 0]], TEAL);
      m.noSnow();
      this.parts.record(marker+3,'sign',first,m.pos.length/3);
    }

    const old = this.mesh.geometry, next = m.geometry();
    next.computeBoundingSphere();
    this.parts.attach(next,this.solids);
    this.mesh.geometry = next;
    this.mesh.visible = (next.index?.count ?? next.getAttribute('position')?.count ?? 0) > 0;
    old.dispose();
  }

  resolveSolids(body: Pushable): void { pushOut(body, this.solids, true); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
