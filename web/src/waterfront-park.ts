/**
 * Port Hawkesbury waterfront park at Granville Street and Prince Street (Point Tupper area).
 * Includes the scrolled stainless-steel sculpture on its concrete plinth and bench slab,
 * south-corner timber gazebo with picnic table and planter box, two split-rail fence runs,
 * gravel lot with concrete wheel stops, paved accessible bays, shore asphalt path,
 * trail post, low coastal evergreens and shore Adirondack chairs.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pushOut, type Pushable, type Solid } from './parked';
import { canvas, Kit, mergeKit, v } from './site-kit';
import type { Terrain } from './terrain';
import { WATERFRONT_PARK, waterfrontParkSolids, type ParkPt } from './waterfront-park-data';
import { artTags } from './art-tags';
import { snowRoof } from './weather-surfaces';

export { WATERFRONT_PARK, waterfrontParkSolids };

const C = {
  timber: 0xc2beb2,
  gazeboTimber: 0xb2aca0,
  picnicWood: 0x98866e,
  shingle: 0x45484c,
  fascia: 0xedeae2,
  finial: 0x323539,
  slab: 0xc8c4b9,
  plinth: 0xd5d1c7,
  wheelStop: 0xd2cdc2,
  benchMetal: 0x2c2f33,
  benchWood: 0x7a6855,
  planterPanel: 0xc4b298,
  planterTrim: 0x2f3134,
  soil: 0x453c2f,
  gravel: 0xbcb6a6,
  asphalt: 0x585b60,
  path: 0x66696e,
  yellow: 0xdfc44d,
  blueSign: 0x3b84b8,
  greenSign: 0x3c8055,
  whiteSign: 0xeeece5,
  postGreen: 0x264e36,
  metalPost: 0x9aa0a4,
  spruceA: 0x365433,
  spruceB: 0x41623a,
  spruceC: 0x4c6b40,
  shrub: 0x7c4a38,
  brush: 0x695a3e,
};

/** Swept 3D curved ribbon in the XY plane extruded across z in [-depth/2, +depth/2]. */
function sweptRibbon(
  controls: readonly [number, number][],
  thickness: (t: number) => number,
  depth: number,
  steps: number,
): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(controls.map(([x, y]) => new THREE.Vector2(x, y)));
  const pts = curve.getPoints(steps);
  const halfD = depth / 2;
  const inner: [number, number][] = [];
  const outer: [number, number][] = [];
  const norms: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x, ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len, ny = tx / len;
    const ht = thickness(i / (pts.length - 1)) / 2;
    inner.push([pts[i].x - nx * ht, pts[i].y - ny * ht]);
    outer.push([pts[i].x + nx * ht, pts[i].y + ny * ht]);
    norms.push([nx, ny]);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[], na: number[], nb: number[], nc: number[]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const dot = cx * (na[0] + nb[0] + nc[0]) + cy * (na[1] + nb[1] + nc[1]) + cz * (na[2] + nb[2] + nc[2]);
    if (dot < 0) {
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      nor.push(na[0], na[1], na[2], nc[0], nc[1], nc[2], nb[0], nb[1], nb[2]);
    } else {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    }
  };
  const pushFlatQuad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    pushTri(a, b, c, n, n, n);
    pushTri(a, c, d, n, n, n);
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const i0 = inner[i], o0 = outer[i], i1 = inner[i + 1], o1 = outer[i + 1];
    const n0 = norms[i], n1 = norms[i + 1];
    pushFlatQuad([i0[0], i0[1], halfD], [o0[0], o0[1], halfD], [o1[0], o1[1], halfD], [i1[0], i1[1], halfD], [0, 0, 1]);
    pushFlatQuad([o0[0], o0[1], -halfD], [i0[0], i0[1], -halfD], [i1[0], i1[1], -halfD], [o1[0], o1[1], -halfD], [0, 0, -1]);
    const no0 = [n0[0], n0[1], 0], no1 = [n1[0], n1[1], 0];
    pushTri([o0[0], o0[1], -halfD], [o0[0], o0[1], halfD], [o1[0], o1[1], halfD], no0, no0, no1);
    pushTri([o0[0], o0[1], -halfD], [o1[0], o1[1], halfD], [o1[0], o1[1], -halfD], no0, no1, no1);
    const ni0 = [-n0[0], -n0[1], 0], ni1 = [-n1[0], -n1[1], 0];
    pushTri([i0[0], i0[1], halfD], [i0[0], i0[1], -halfD], [i1[0], i1[1], -halfD], ni0, ni0, ni1);
    pushTri([i0[0], i0[1], halfD], [i1[0], i1[1], -halfD], [i1[0], i1[1], halfD], ni0, ni1, ni1);
  }
  const cap = (idx: number) => {
    const a = inner[idx], b = outer[idx];
    const p = pts[idx], q = pts[idx === 0 ? 1 : idx - 1];
    const dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy) || 1;
    const n = [dx / l, dy / l, 0];
    pushFlatQuad([a[0], a[1], -halfD], [b[0], b[1], -halfD], [b[0], b[1], halfD], [a[0], a[1], halfD], n);
  };
  cap(0);
  cap(pts.length - 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Lofted flared base and waisted stem between left and right 2D profile curves. */
function loftedStem(
  leftCtrl: readonly [number, number][],
  rightCtrl: readonly [number, number][],
  depth: number,
  steps: number,
): THREE.BufferGeometry {
  const lc = new THREE.SplineCurve(leftCtrl.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(steps);
  const rc = new THREE.SplineCurve(rightCtrl.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(steps);
  const halfD = depth / 2;
  const pos: number[] = [];
  const nor: number[] = [];
  const edgeNormal = (pts: THREE.Vector2[], i: number, flip: number): [number, number, number] => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    return [flip * (-dy / l), flip * (dx / l), 0];
  };
  const pushTri = (a: number[], b: number[], c: number[], na: number[], nb: number[], nc: number[]) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const dot = cx * (na[0] + nb[0] + nc[0]) + cy * (na[1] + nb[1] + nc[1]) + cz * (na[2] + nb[2] + nc[2]);
    if (dot < 0) {
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
      nor.push(na[0], na[1], na[2], nc[0], nc[1], nc[2], nb[0], nb[1], nb[2]);
    } else {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    }
  };
  for (let i = 0; i < steps; i++) {
    const l0 = lc[i], l1 = lc[i + 1], r0 = rc[i], r1 = rc[i + 1];
    pushTri([l0.x, l0.y, halfD], [r0.x, r0.y, halfD], [r1.x, r1.y, halfD], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
    pushTri([l0.x, l0.y, halfD], [r1.x, r1.y, halfD], [l1.x, l1.y, halfD], [0, 0, 1], [0, 0, 1], [0, 0, 1]);
    pushTri([r0.x, r0.y, -halfD], [l0.x, l0.y, -halfD], [l1.x, l1.y, -halfD], [0, 0, -1], [0, 0, -1], [0, 0, -1]);
    pushTri([r0.x, r0.y, -halfD], [l1.x, l1.y, -halfD], [r1.x, r1.y, -halfD], [0, 0, -1], [0, 0, -1], [0, 0, -1]);
    const nl0 = edgeNormal(lc, i, 1), nl1 = edgeNormal(lc, i + 1, 1);
    pushTri([l0.x, l0.y, -halfD], [l0.x, l0.y, halfD], [l1.x, l1.y, halfD], nl0, nl0, nl1);
    pushTri([l0.x, l0.y, -halfD], [l1.x, l1.y, halfD], [l1.x, l1.y, -halfD], nl0, nl1, nl1);
    const nr0 = edgeNormal(rc, i, -1), nr1 = edgeNormal(rc, i + 1, -1);
    pushTri([r0.x, r0.y, halfD], [r0.x, r0.y, -halfD], [r1.x, r1.y, -halfD], nr0, nr0, nr1);
    pushTri([r0.x, r0.y, halfD], [r1.x, r1.y, -halfD], [r1.x, r1.y, halfD], nr0, nr1, nr1);
  }
  // Close top of stem so downward rays cannot enter the hollow interior
  const lt = lc[steps], rt = rc[steps];
  pushTri([lt.x, lt.y, -halfD], [lt.x, lt.y, halfD], [rt.x, rt.y, halfD], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
  pushTri([lt.x, lt.y, -halfD], [rt.x, rt.y, halfD], [rt.x, rt.y, -halfD], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Build the 3D brushed-grey metal scrolled wave sculpture in local coordinates (base at y = 0.74, top ~3.82 m). */
export function buildSculptureGeometry(low: boolean): THREE.BufferGeometry {
  const depth = 1.12;
  const stemSteps = low ? 6 : 12;
  const scrollSteps = low ? 14 : 28;
  const lipSteps = low ? 8 : 16;

  // 1. Flared foot tapering smoothly upward into a slim waisted stem
  const stem = loftedStem(
    [[-0.98, 0.74], [-0.52, 0.98], [-0.26, 1.44], [-0.18, 1.92], [-0.20, 2.40]],
    [[0.60, 0.74], [0.30, 0.98], [0.19, 1.44], [0.17, 1.92], [0.24, 2.40]],
    depth,
    stemSteps,
  );

  // 2. Lower right outward-curled wave lip above the east half of the pedestal
  const lowCurl = sweptRibbon(
    [[0.20, 0.86], [0.54, 0.84], [0.84, 0.98], [0.88, 1.18], [0.68, 1.28], [0.36, 1.22]],
    t => 0.14 - 0.04 * t,
    depth * 0.96,
    lipSteps,
  );

  // 3. Left bold curled scroll ribbon with a clean round through-opening
  const leftScroll = sweptRibbon(
    [
      [-0.12, 2.20],
      [-0.10, 2.60],
      [-0.22, 3.06],
      [-0.50, 3.22],
      [-0.78, 3.02],
      [-0.82, 2.66],
      [-0.64, 2.42],
      [-0.40, 2.42],
    ],
    t => 0.28 - 0.06 * t,
    depth,
    scrollSteps,
  );

  // 4. Right taller scroll ribbon arching over the top toward the left scroll with a deep open eye
  const rightScroll = sweptRibbon(
    [
      [0.12, 2.20],
      [0.42, 2.44],
      [0.80, 2.78],
      [0.96, 3.20],
      [0.84, 3.60],
      [0.52, 3.78],
      [0.18, 3.68],
      [-0.04, 3.46],
      [-0.38, 3.40],
    ],
    t => 0.29 - 0.08 * t,
    depth,
    scrollSteps,
  );

  const merged = mergeGeometries([stem, lowCurl, leftScroll, rightScroll]);
  stem.dispose();
  lowCurl.dispose();
  leftScroll.dispose();
  rightScroll.dispose();
  if (!merged) throw new Error('waterfront-park: sculpture geometry could not be merged');
  return merged;
}

  /** Build a subtle speckled crushed-gravel repeating texture for desktop. */
function makeGravelTexture(): THREE.CanvasTexture {
  return canvas(128, 128, g => {
    g.fillStyle = '#dddad0';
    g.fillRect(0, 0, 128, 128);
    let seed = 1337;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1400; i++) {
      const l = Math.round((0.68 + rand() * 0.28) * 255);
      g.fillStyle = `rgb(${l},${l - 2},${l - 6})`;
      const s = rand() < 0.7 ? 2 : 3;
      g.fillRect(Math.floor(rand() * 128), Math.floor(rand() * 128), s, s);
    }
  }, true);
}

/** Standard white wheelchair accessible symbol on a blue square (no text). */
function makeAccessibleTexture(): THREE.CanvasTexture {
  return canvas(128, 128, g => {
    g.fillStyle = '#4890be';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#f2f3ee';
    g.fillStyle = '#f2f3ee';
    g.lineWidth = 6;
    g.strokeRect(7, 7, 114, 114);
    g.beginPath();
    g.arc(62, 34, 9, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(60, 48);
    g.lineTo(58, 72);
    g.lineTo(84, 72);
    g.lineTo(94, 98);
    g.lineTo(103, 95);
    g.stroke();
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(59, 59);
    g.lineTo(79, 59);
    g.stroke();
    g.lineWidth = 8;
    g.beginPath();
    g.arc(57, 84, 21, 0.25 * Math.PI, 1.38 * Math.PI);
    g.stroke();
  }, false);
}

/** Terrain-conforming ground decal builder (vertex-coloured, polygonOffset prevents z-fighting). */
class GroundDecals {
  private pos: number[] = [];
  private col: number[] = [];

  constructor(
    private readonly village: readonly [number, number],
    private readonly groundAt: (x: number, z: number) => number,
  ) {}

  private pt(e: number, n: number, lift: number): [number, number, number] {
    const x = e - this.village[0], z = this.village[1] - n;
    return [x, this.groundAt(x, z) + lift, z];
  }

  private tri(a: [number, number, number], b: [number, number, number], d: [number, number, number], c: THREE.Color): void {
    const up = (b[0] - a[0]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[0] - a[0]) < 0;
    const pts = up ? [a, b, d] : [a, d, b];
    for (const p of pts) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(c.r, c.g, c.b);
    }
  }

  quad(e0: number, n0: number, e1: number, n1: number, e2: number, n2: number, e3: number, n3: number, color: number, lift: number, nu = 4, nv = 4): void {
    const c = new THREE.Color(color);
    const grid: [number, number, number][][] = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const row: [number, number, number][] = [];
      for (let j = 0; j <= nv; j++) {
        const w = j / nv;
        const e = (1 - u) * (1 - w) * e0 + u * (1 - w) * e1 + u * w * e2 + (1 - u) * w * e3;
        const n = (1 - u) * (1 - w) * n0 + u * (1 - w) * n1 + u * w * n2 + (1 - u) * w * n3;
        row.push(this.pt(e, n, lift));
      }
      grid.push(row);
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        this.tri(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], c);
        this.tri(grid[i][j], grid[i + 1][j + 1], grid[i][j + 1], c);
      }
    }
  }

  rect(e0: number, e1: number, n0: number, n1: number, color: number, lift: number, step = 2): void {
    const nu = Math.max(1, Math.ceil(Math.abs(e1 - e0) / step));
    const nv = Math.max(1, Math.ceil(Math.abs(n1 - n0) / step));
    this.quad(e0, n0, e1, n0, e1, n1, e0, n1, color, lift, nu, nv);
  }

  stripe(a: ParkPt, b: ParkPt, width: number, color: number, lift: number): void {
    const de = b[0] - a[0], dn = b[1] - a[1], len = Math.hypot(de, dn) || 1;
    const pe = (-dn / len) * (width / 2), pn = (de / len) * (width / 2);
    const steps = Math.max(1, Math.ceil(len / 2));
    this.quad(
      a[0] - pe, a[1] - pn,
      b[0] - pe, b[1] - pn,
      b[0] + pe, b[1] + pn,
      a[0] + pe, a[1] + pn,
      color, lift, steps, 1,
    );
  }

  ribbon(pts: readonly ParkPt[], width: number, color: number, lift: number): void {
    const c = new THREE.Color(color);
    const half = width / 2;
    const left: ParkPt[] = [];
    const right: ParkPt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const de = b[0] - a[0], dn = b[1] - a[1], len = Math.hypot(de, dn) || 1;
      const pe = (-dn / len) * half, pn = (de / len) * half;
      left.push([pts[i][0] + pe, pts[i][1] + pn]);
      right.push([pts[i][0] - pe, pts[i][1] - pn]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const segLen = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      const n = Math.max(1, Math.ceil(segLen / 2.2));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const lerp = (p: ParkPt, q: ParkPt, t: number): ParkPt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        const l0 = lerp(left[i], left[i + 1], t0), r0 = lerp(right[i], right[i + 1], t0);
        const l1 = lerp(left[i], left[i + 1], t1), r1 = lerp(right[i], right[i + 1], t1);
        const p0 = this.pt(l0[0], l0[1], lift), p1 = this.pt(r0[0], r0[1], lift);
        const p2 = this.pt(r1[0], r1[1], lift), p3 = this.pt(l1[0], l1[1], lift);
        this.tri(p0, p1, p2, c);
        this.tri(p0, p2, p3, c);
      }
    }
  }

  geometry(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    const n = new Float32Array(this.pos.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const uv = new Float32Array((this.pos.length / 3) * 2);
    for (let i = 0, u = 0; i < this.pos.length; i += 3, u += 2) {
      uv[u] = this.pos[i] * 0.45;
      uv[u + 1] = this.pos[i + 2] * 0.45;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }
}

/** Build a terrain-conforming textured quad for the blue wheelchair bay symbol. */
function groundTexturedSquare(
  village: readonly [number, number],
  groundAt: (x: number, z: number) => number,
  e0: number,
  e1: number,
  n0: number,
  n1: number,
  lift: number,
): THREE.BufferGeometry {
  const sample = (e: number, n: number): [number, number, number] => {
    const x = e - village[0], z = village[1] - n;
    return [x, groundAt(x, z) + lift, z];
  };
  // Oriented so the wheelchair icon faces east toward approaching vehicles
  const sw = sample(e0, n0), se = sample(e1, n0), ne = sample(e1, n1), nw = sample(e0, n1);
  const pos = [...sw, ...se, ...ne, ...sw, ...ne, ...nw];
  const nor = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const uv = [0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function addSplitRailFence(
  kit: Kit,
  a: ParkPt,
  b: ParkPt,
  bays: number,
  skipFirstPost: boolean,
  signs: readonly { bay: number; w: number; h: number; color: number; side: 1 | -1 }[] = [],
): void {
  const de = b[0] - a[0], dn = b[1] - a[1], len = Math.hypot(de, dn);
  const az = (Math.atan2(de, dn) * 180) / Math.PI;
  kit.point(a[0], a[1], az);
  const step = len / bays;
  for (let i = 0; i <= bays; i++) {
    const x = i * step;
    const y = kit.ground(x, 0);
    if (!(i === 0 && skipFirstPost)) {
      kit.box(0.15, 1.15, 0.15, x, y + 0.48, 0, C.timber);
    }
    if (i < bays) {
      const yNext = kit.ground(x + step, 0);
      const dy = yNext - y;
      const rLen = Math.hypot(step, dy);
      const rz = Math.atan2(dy, step);
      for (const h of [0.42, 0.84]) {
        kit.box(rLen + 0.08, 0.15, 0.055, x + step / 2, y + dy / 2 + h, 0.09, C.timber, { rz });
      }
      for (const s of signs) {
        if (s.bay === i) {
          kit.withSnow('none', () => {
            kit.box(s.w, s.h, 0.03, x + step * 0.52, y + dy / 2 + 0.65, 0.13 * s.side, s.color);
          });
        }
      }
    }
  }
}

/** Adirondack chair facing along compass azimuth `az` (local +x is front). */
function addAdirondackChair(kit: Kit, e: number, n: number, az: number, color: number, lift = 0): void {
  kit.point(e, n, az, lift);
  // Sloped seat
  kit.box(0.68, 0.09, 0.64, 0, 0.36, 0, color, { rz: 0.12 });
  // Reclined fanned backrest on the -x side
  for (const z of [-0.23, 0, 0.23]) {
    kit.box(0.06, 0.8, 0.19, -0.34, 0.72, z, color, { rz: 0.28 });
  }
  // Wide armrests and front/back legs
  for (const z of [-0.36, 0.36]) {
    kit.box(0.74, 0.07, 0.13, 0.02, 0.55, z, color);
    kit.box(0.09, 0.54, 0.08, 0.25, 0.27, z, color);
    kit.box(0.1, 0.38, 0.09, -0.24, 0.19, z, color);
  }
}

function addEvergreen(kit: Kit, e: number, n: number, h: number, r: number, color: number): void {
  kit.point(e, n, 0);
  const seg = kit.low ? 6 : 7;
  kit.cylinder(r * 0.14, r * 0.09, h * 0.25, 0, -0.15, 0, 0x4b3b2c, 6);
  const tiers = kit.low ? 2 : 4;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y0 = h * (0.14 + t * 0.21);
    const th = h * (0.42 - t * 0.05);
    const tr = r * (1 - t * 0.24);
    kit.cylinder(tr, tr * 0.06, th, 0, y0, 0, color, seg);
  }
}

function addParkBench(kit: Kit, x: number, z: number): void {
  kit.withSnow('none', () => {
    const g = kit.ground(x, z);
    const y0 = Math.max(0.08, g);
    for (const sx of [-0.74, 0.74]) {
      kit.box(0.07, 0.44, 0.07, x + sx, y0 + 0.22, z + 0.18, C.benchMetal, { rx: 0.14 });
      kit.box(0.07, 0.44, 0.07, x + sx, y0 + 0.22, z - 0.16, C.benchMetal, { rx: -0.14 });
      kit.box(0.06, 0.46, 0.06, x + sx, y0 + 0.62, z - 0.23, C.benchMetal, { rx: -0.2 });
      kit.box(0.06, 0.05, 0.54, x + sx, y0 + 0.42, z, C.benchMetal);
    }
    for (const sz of [-0.14, 0.02, 0.18]) {
      kit.box(1.74, 0.045, 0.11, x, y0 + 0.45, z + sz, C.benchWood);
    }
    for (const [sy, sz] of [[0.62, -0.22], [0.76, -0.26]] as const) {
      kit.box(1.74, 0.11, 0.04, x, y0 + sy, z + sz, C.benchWood, { rx: -0.2 });
    }
  });
}

export class WaterfrontPark {
  readonly group = new THREE.Group();
  readonly solids: Solid[];
  readonly centre: { x: number; z: number };
  built = false;
  triangles = 0;
  private disposed = false;
  private gazeboBaseY: number | null = null;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly village: readonly [number, number],
    private readonly terrain: Terrain,
    private readonly low: boolean,
  ) {
    this.group.name = 'waterfront-park';
    this.solids = waterfrontParkSolids(village);
    this.centre = {
      x: WATERFRONT_PARK.anchor.e - village[0],
      z: village[1] - WATERFRONT_PARK.anchor.n,
    };
    this.scene.add(this.group);
  }

  resolveSolids(car: Pushable): void {
    if (this.disposed) return;
    if (Math.hypot(car.x - this.centre.x, car.z - this.centre.z) < 95) {
      pushOut(car, this.solids);
    }
  }

  roofAt(x: number, z: number): number {
    if (this.disposed) return -Infinity;
    const gx = WATERFRONT_PARK.gazebo.e - this.village[0];
    const gz = this.village[1] - WATERFRONT_PARK.gazebo.n;
    if (Math.abs(x - gx) > 2.3 || Math.abs(z - gz) > 2.3) return -Infinity;
    const base = this.gazeboBaseY ?? this.terrain.constructionHeightAt(gx, gz);
    return base === null ? -Infinity : base + 3.9;
  }

  update(view: THREE.Vector3): void {
    if (this.built) return;
    if (Math.abs(view.x - this.centre.x) > WATERFRONT_PARK.cullRadius || Math.abs(view.z - this.centre.z) > WATERFRONT_PARK.cullRadius) return;
    const gx = WATERFRONT_PARK.gazebo.e - this.village[0];
    const gz = this.village[1] - WATERFRONT_PARK.gazebo.n;
    if (this.terrain.levelAt(this.centre.x, this.centre.z) < 8 || this.terrain.levelAt(gx, gz) < 8) return;
    const fallback = this.terrain.constructionHeightAt(this.centre.x, this.centre.z);
    if (fallback === null) return;
    this.disposed = false;
    if (!this.solids.length) this.solids.push(...waterfrontParkSolids(this.village));
    if (!this.group.parent) this.scene.add(this.group);

    const groundAt = (x: number, z: number) => this.terrain.constructionHeightAt(x, z) ?? fallback;
    const cover = this.terrain.uniforms?.winterCover;
    const kit = new Kit(this.low, this.village, groundAt, !!cover);
    const decals = new GroundDecals(this.village, groundAt);

    // ---- 1. Sculpture concrete slab, pedestal, uplights, bench and 3D metal scrolled ribbons ----
    const sc = WATERFRONT_PARK.sculpture;
    kit.point(sc.e, sc.n, sc.az);
    kit.grounded(-1.95, 3.45, -1.52, 1.52, 0.07, C.slab);
    kit.withSnow('none', () => {
      kit.grounded(-1.22, 0.92, -0.78, 0.78, 0.74, C.plinth);
      for (const lx of [-0.38, 0.32]) {
        kit.box(0.08, 0.22, 0.08, lx, 0.18, 0.9, C.benchMetal, { rx: -0.25 });
      }
    });
    addParkBench(kit, WATERFRONT_PARK.benchOffset.x, WATERFRONT_PARK.benchOffset.z);

    const sculpGeo = buildSculptureGeometry(this.low);
    const scX = sc.e - this.village[0], scZ = this.village[1] - sc.n;
    const scBase = groundAt(scX, scZ);
    const scMat = new THREE.Matrix4().compose(
      v(scX, scBase, scZ),
      new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), Math.PI / 2 - (sc.az * Math.PI) / 180),
      v(1, 1, 1),
    );
    sculpGeo.applyMatrix4(scMat);
    sculpGeo.computeBoundingSphere();
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xc2c6ca,
      emissive: 0x202428,
      metalness: this.low ? 0.16 : 0.22,
      roughness: this.low ? 0.42 : 0.32,
      side: THREE.DoubleSide,
    });
    const sculpMesh = new THREE.Mesh(sculpGeo, metalMat);
    sculpMesh.name = 'waterfront-park-sculpture';
    sculpMesh.castShadow = sculpMesh.receiveShadow = true;
    this.group.add(sculpMesh);
    this.disposables.push(sculpGeo, metalMat);
    this.triangles += sculpGeo.attributes.position.count / 3;

    // ---- 2. Gazebo at the south corner (with hip roof, finial, knee braces, X-railings, picnic table) ----
    const gzSite = WATERFRONT_PARK.gazebo;
    kit.point(gzSite.e, gzSite.n, gzSite.az);
    this.gazeboBaseY = kit.base;
    kit.grounded(-1.95, 1.95, -1.95, 1.95, 0.1, C.slab);
    for (const px of [-1.62, 1.62]) {
      for (const pz of [-1.62, 1.62]) {
        kit.box(0.16, 2.42, 0.16, px, 1.31, pz, C.gazeboTimber);
        const sx = Math.sign(px), sz = Math.sign(pz);
        kit.box(0.58, 0.1, 0.1, px - sx * 0.26, 2.24, pz, C.gazeboTimber, { rz: sx * 0.78 });
        kit.box(0.1, 0.1, 0.58, px, 2.24, pz - sz * 0.26, C.gazeboTimber, { rx: -sz * 0.78 });
      }
    }
    for (const s of [-1.62, 1.62]) {
      kit.box(3.4, 0.14, 0.14, 0, 2.48, s, C.gazeboTimber);
      kit.box(0.14, 0.14, 3.4, s, 2.48, 0, C.gazeboTimber);
    }
    for (const sz of [-1.62, 1.62]) {
      kit.box(3.16, 0.08, 0.08, 0, 0.88, sz, C.gazeboTimber);
      kit.box(3.16, 0.08, 0.08, 0, 0.2, sz, C.gazeboTimber);
      for (const mx of [-0.78, 0.78]) {
        kit.box(1.5, 0.07, 0.05, mx, 0.54, sz, C.gazeboTimber, { rz: 0.42 });
        kit.box(1.5, 0.07, 0.05, mx, 0.54, sz, C.gazeboTimber, { rz: -0.42 });
      }
    }
    kit.box(0.08, 0.08, 3.16, 1.62, 0.88, 0, C.gazeboTimber);
    kit.box(0.08, 0.08, 3.16, 1.62, 0.2, 0, C.gazeboTimber);
    for (const mz of [-0.78, 0.78]) {
      kit.box(0.05, 0.07, 1.5, 1.62, 0.54, mz, C.gazeboTimber, { rx: 0.42 });
      kit.box(0.05, 0.07, 1.5, 1.62, 0.54, mz, C.gazeboTimber, { rx: -0.42 });
    }
    kit.roof({
      a0: -1.83, a1: 1.83, w: 1.82, eave: 2.52, rise: 1.32, over: 0.36,
      alongX: true, hip0: true, hip1: true, color: C.shingle, tex: null, fascia: C.fascia,
    });
    kit.withSnow('none', () => {
      kit.cylinder(0.06, 0.02, 0.22, 0, 3.82, 0, C.finial, 8);
    });
    // Picnic table centred under the gazebo
    kit.box(1.78, 0.09, 0.76, 0, 0.86, 0, C.picnicWood);
    for (const sign of [-1, 1]) {
      kit.box(1.78, 0.08, 0.26, 0, 0.52, sign * 0.62, C.picnicWood);
      for (const tx of [-0.6, 0.6]) {
        kit.box(0.09, 0.82, 0.1, tx, 0.46, sign * 0.38, C.picnicWood, { rx: -sign * 0.44 });
      }
    }

    // ---- 3. Planter box in front of the south fence & gazebo (near utility pole) ----
    const pl = WATERFRONT_PARK.planter;
    kit.point(pl.e, pl.n, pl.az);
    kit.grounded(-1.24, 1.24, -0.56, 0.56, 0.05, C.slab);
    kit.withSnow('none', () => {
      kit.span(-1.05, 1.05, 0.05, 0.58, -0.35, 0.35, C.planterPanel);
      for (const cx of [-1.04, 1.04]) for (const cz of [-0.34, 0.34]) {
        kit.box(0.05, 0.56, 0.05, cx, 0.33, cz, C.planterTrim);
      }
      for (const cy of [0.08, 0.58]) {
        kit.box(2.14, 0.045, 0.74, 0, cy, 0, C.planterTrim);
      }
      kit.box(1.98, 0.04, 0.62, 0, 0.59, 0, C.soil);
      for (const [sx, sz, sr, sh, col] of [
        [-0.42, 0.04, 0.22, 0.24, C.spruceB],
        [0.08, -0.02, 0.28, 0.3, C.brush],
        [0.52, 0.04, 0.2, 0.22, C.shrub],
      ] as const) {
        kit.cylinder(sr, sr * 0.55, sh, sx, 0.58, sz, col, 6);
      }
    });

    // ---- 4. Split-rail pale timber fence in two runs (blank sign panels, no invented text) ----
    addSplitRailFence(kit, WATERFRONT_PARK.southFence[0], WATERFRONT_PARK.southFence[1], 5, false, [
      { bay: 1, w: 0.56, h: 0.68, color: C.whiteSign, side: -1 },
      { bay: 0, w: 0.26, h: 0.42, color: C.greenSign, side: -1 },
    ]);
    addSplitRailFence(kit, WATERFRONT_PARK.northFenceA[0], WATERFRONT_PARK.northFenceA[1], 4, false, [
      { bay: 0, w: 0.26, h: 0.42, color: C.greenSign, side: 1 },
      { bay: 1, w: 0.58, h: 0.72, color: C.whiteSign, side: 1 },
    ]);
    addSplitRailFence(kit, WATERFRONT_PARK.northFenceB[0], WATERFRONT_PARK.northFenceB[1], 3, true);

    // ---- 5. Gravel parking lot, paved accessible bays, wheel stops, asphalt path and signs ----
    const gNu = this.low ? 6 : 12, gNv = this.low ? 8 : 18;
    const aNu = this.low ? 3 : 6, aNv = this.low ? 5 : 10;
    decals.quad(627209.6, 5053175.6, 627227.2, 5053173.4, 627227.8, 5053209.5, 627209.6, 5053205.5, C.gravel, 0.055, gNu, gNv);
    decals.quad(627224.2, 5053174.0, 627231.2, 5053175.5, 627234.6, 5053194.5, 627226.4, 5053204.5, C.gravel, 0.055, aNu, aNv);

    const ap = WATERFRONT_PARK.accessiblePad;
    decals.rect(ap.e0, ap.e1, ap.n0, ap.n1, C.asphalt, 0.08, 1.5);
    const aisleN0 = ap.n0 + 2.7;
    const aisleN1 = ap.n1 - 2.7;
    decals.stripe([ap.e0 + 0.15, ap.n0 + 0.12], [ap.e1 - 0.12, ap.n0 + 0.12], 0.12, C.yellow, 0.098);
    decals.stripe([ap.e0 + 0.15, ap.n1 - 0.12], [ap.e1 - 0.12, ap.n1 - 0.12], 0.12, C.yellow, 0.098);
    decals.stripe([ap.e0 + 0.15, aisleN0], [ap.e1 - 0.12, aisleN0], 0.12, C.yellow, 0.098);
    decals.stripe([ap.e0 + 0.15, aisleN1], [ap.e1 - 0.12, aisleN1], 0.12, C.yellow, 0.098);
    decals.stripe([ap.e1 - 0.12, aisleN0], [ap.e1 - 0.12, aisleN1], 0.12, C.yellow, 0.098);
    for (let k = 0; k < 5; k++) {
      const eA = ap.e0 + 0.55 + k * 1.02;
      decals.stripe([eA, aisleN0 + 0.08], [eA + 0.72, aisleN1 - 0.08], 0.11, C.yellow, 0.098);
    }

    decals.ribbon(WATERFRONT_PARK.path, 1.85, C.path, 0.07);

    // Concrete wheel stops aligned N-S parallel to the asphalt path (local +x = north at az=0)
    kit.withSnow('none', () => {
      for (const n of [ap.n0 + 1.35, ap.n1 - 1.35]) {
        kit.point(ap.e0 + 0.50, n, 0);
        kit.box(1.9, 0.17, 0.23, 0, 0.11, 0, C.wheelStop);
      }
      for (const n of WATERFRONT_PARK.wheelStops) {
        kit.point(WATERFRONT_PARK.wheelStopE, n, 0);
        kit.box(1.9, 0.17, 0.23, 0, 0.09, 0, C.wheelStop);
      }
      for (const n of [aisleN0, aisleN1]) {
        kit.point(ap.e0 + 0.18, n, 0);
        kit.cylinder(0.03, 0.03, 1.15, 0, 0, 0, C.yellow, 6);
      }
      for (const n of [ap.n0 + 1.35, ap.n1 - 1.35]) {
        kit.point(627206.4, n, 90);
        kit.cylinder(0.026, 0.026, 1.9, 0, -0.05, 0, C.metalPost, 6);
        kit.box(0.04, 0.56, 0.42, 0.02, 1.66, 0, C.blueSign);
      }
      // Slender dark green shore post with lower drum and small top fixture
      const sp = WATERFRONT_PARK.shorePost;
      kit.point(sp.e, sp.n, sp.az);
      kit.cylinder(0.032, 0.028, 2.25, 0, -0.05, 0, C.postGreen, 8);
      kit.cylinder(0.11, 0.105, 0.56, 0, 0.48, 0, C.postGreen, 8);
      kit.box(0.11, 0.18, 0.16, 0.04, 1.48, 0, C.yellow);
      kit.box(0.14, 0.24, 0.18, 0, 2.04, 0, C.whiteSign);
      kit.cylinder(0.11, 0.03, 0.09, 0, 2.24, 0, C.postGreen, 8);
    });

    // Textured standard accessible symbol (terrain-conforming ground squares + sign faces, zero text)
    const accTex = makeAccessibleTexture();
    const accParts: THREE.BufferGeometry[] = [];
    for (const n of [ap.n0 + 1.35, ap.n1 - 1.35]) {
      const me = ap.e0 + (ap.e1 - ap.e0) * 0.52;
      accParts.push(groundTexturedSquare(this.village, groundAt, me - 0.72, me + 0.72, n - 0.72, n + 0.72, 0.105));
      const sx = 627206.46 - this.village[0];
      const sz = this.village[1] - n;
      const sy = groundAt(sx, sz) + 1.66;
      const rawSg = new THREE.PlaneGeometry(0.38, 0.48);
      rawSg.rotateY(Math.PI / 2);
      rawSg.translate(sx, sy, sz);
      const sg = rawSg.toNonIndexed();
      rawSg.dispose();
      accParts.push(sg);
    }
    const accGeo = mergeGeometries(accParts);
    for (const p of accParts) p.dispose();
    if (accGeo) {
      accGeo.computeBoundingSphere();
      const accMat = new THREE.MeshLambertMaterial({
        map: accTex,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
      });
      const accMesh = new THREE.Mesh(accGeo, accMat);
      accMesh.name = 'waterfront-park-accessible';
      this.group.add(accMesh);
      this.disposables.push(accTex, accGeo, accMat);
      this.triangles += accGeo.attributes.position.count / 3;
    }

    // ---- 6. Adirondack chairs by the shore (3 blue on pad, yellow + teal pair, 3 blue on north bank) ----
    const cp = WATERFRONT_PARK.chairPad;
    kit.point(cp.e, cp.n, cp.az);
    const padSlabTop = kit.base + 0.06;
    kit.grounded(-1.15, 1.15, -2.1, 2.1, 0.06, C.slab);
    for (const ch of WATERFRONT_PARK.blueChairs) {
      const chGround = groundAt(ch.e - this.village[0], this.village[1] - ch.n);
      addAdirondackChair(kit, ch.e, ch.n, ch.az, ch.color, padSlabTop - chGround);
    }
    for (const ch of WATERFRONT_PARK.brightChairs) addAdirondackChair(kit, ch.e, ch.n, ch.az, ch.color);
    for (const ch of WATERFRONT_PARK.northChairs) addAdirondackChair(kit, ch.e, ch.n, ch.az, ch.color);

    // ---- 7. Irregular coastal evergreen clumps and brush along the sloping west bank ----
    kit.withSnow('none', () => {
      const bankClumps: readonly [number, number, number, number, number][] = [
        // South clump by gazebo
        [627201.4, 5053166.5, 2.3, 0.68, C.spruceA],
        [627200.2, 5053167.8, 3.0, 0.82, C.spruceB],
        [627202.2, 5053168.4, 1.6, 0.58, C.spruceC],
        // Mid-south clump behind accessible bays (tight overlap)
        [627199.4, 5053178.0, 3.4, 0.90, C.spruceA],
        [627200.7, 5053179.1, 2.6, 0.74, C.spruceB],
        [627198.6, 5053179.9, 2.1, 0.66, C.spruceC],
        [627201.8, 5053177.2, 1.4, 0.62, C.brush],
        // Mid-north clump near shore post
        [627199.2, 5053187.4, 3.1, 0.84, C.spruceA],
        [627200.5, 5053188.6, 2.4, 0.72, C.spruceB],
        [627198.4, 5053189.6, 2.8, 0.78, C.spruceC],
        [627201.2, 5053190.4, 1.5, 0.64, C.brush],
        [627199.6, 5053192.6, 2.5, 0.72, C.spruceA],
        [627198.8, 5053194.2, 2.0, 0.64, C.spruceB],
        // Coastal autumn brush south of gazebo
        [627203.8, 5053161.5, 1.0, 0.72, C.shrub],
        [627206.5, 5053159.8, 0.85, 0.65, C.shrub],
        [627202.4, 5053163.2, 1.15, 0.76, C.brush],
      ];
      // The brush stays in a look without trees.
      const trees: readonly number[] = [C.spruceA, C.spruceB, C.spruceC];
      for (const [e, n, h, r, col] of bankClumps) if (!artTags.treeless || !trees.includes(col)) addEvergreen(kit, e, n, h, r, col);
    });

    const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (cover) snowRoof(paintMat, cover);
    const merged = mergeKit(kit, 'waterfront-park', () => paintMat);
    merged.traverse(o => {
      if (o instanceof THREE.Mesh) {
        this.disposables.push(o.geometry);
        this.triangles += o.geometry.attributes.position.count / 3;
      }
    });
    this.disposables.push(paintMat);
    this.group.add(merged);

    const decalGeo = decals.geometry();
    if (decalGeo) {
      decalGeo.computeBoundingSphere();
      const gravelTex = this.low ? null : makeGravelTexture();
      const decalMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        map: gravelTex,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      });
      const decalMesh = new THREE.Mesh(decalGeo, decalMat);
      decalMesh.name = 'waterfront-park-ground';
      decalMesh.receiveShadow = true;
      this.group.add(decalMesh);
      if (gravelTex) this.disposables.push(gravelTex);
      this.disposables.push(decalGeo, decalMat);
      this.triangles += decalGeo.attributes.position.count / 3;
    }

    this.built = true;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.solids.length = 0;
    this.group.clear();
    this.group.removeFromParent();
    this.built = false;
    this.disposed = true;
    this.gazeboBaseY = null;
    this.triangles = 0;
  }
}

export function waterfrontPark(
  scene: THREE.Scene,
  village: readonly [number, number],
  terrain: Terrain,
  low: boolean,
): WaterfrontPark {
  return new WaterfrontPark(scene, village, terrain, low);
}
