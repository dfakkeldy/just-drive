import { DamageGroups, joined, startParts } from './areas/destructible';
/**
 * Creignish Community Centre in the Canso Causeway area (replacing baked building 387 and lidar box 910).
 * Hand-built two-part hall: pale grey horizontal siding, white trim, low curved roof, small gabled entrance porch
 * on white posts with blue double doors and evergreen pots, high front windows, tall inland windows with a wide
 * blue double door and concrete ramp slab, sea-side smaller gabled wing with two white doors and a tall brown-red
 * brick chimney, and a brown timber-rail wheelchair ramp. Surrounded by the gravel yard, yellow parking curbs,
 * fenced playground (green & orange-yellow peaked play towers, bridge, slides, swings, climbers), small red shed,
 * pale storage trailer, utility containers, tall poles, and the framed "CREIGNISH" highway entrance sign board.
 *
 * Builds lazily once the camera comes within 380 m and the finest land under the site is loaded, so distant
 * Canso Causeway starts pay zero GPU cost.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pushOut, type Pushable, type Solid } from './parked';
import {
  CREIGNISH_HALL,
  creignishHallRoofAt,
  creignishHallSolids,
  hallToMap,
} from './creignish-hall-data';
import { Face, Kit as SiteKit, canvas, grey, v } from './site-kit';
import type { Terrain } from './terrain';
import { snowRoof } from './weather-surfaces';

type Tex = 'siding';
type Kit = SiteKit<Tex>;

const C = {
  siding: 0xd2d4d6,
  wingSiding: 0xdcdddb,
  trim: 0xf2f3ee,
  roof: 0x6e6861,
  wingRoof: 0x706158,
  porchRoof: 0x6e5f56,
  blueDoor: 0x3b76b2,
  inlandBlue: 0x2a66a8,
  whiteDoor: 0xf2f3ee,
  glass: 0x3a4d5c,
  glassLight: 0x5c7280,
  chimney: 0x8c6354,
  chimneyCap: 0x5d6064,
  enclosure: 0xb0aba0,
  rampWood: 0xa66a3a,
  rampDeck: 0xc2b8a8,
  concrete: 0xc8c4ba,
  curbYellow: 0xe6c83e,
  hvac: 0xdadbd8,
  utilityGrey: 0x9c9fa0,
  evergreenA: 0x2d5030,
  evergreenB: 0x3b6338,
  potDark: 0x25282b,
  fenceDark: 0x35393e,
  playGreen: 0x2c7a48,
  playOrange: 0xe8a42c,
  playRed: 0xc83834,
  playBlue: 0x2f6cb2,
  playYellow: 0xe8c838,
  playMetal: 0x4b5158,
  trailer: 0xd4cab8,
  shedBlueGrey: 0x46525e,
  whiteBin: 0xeaece8,
  containerGreen: 0x2e5840,
  redShed: 0xa83b32,
  redShedRoof: 0x4e4c49,
  signPost: 0x6b2f2d,
  signPanel: 0xeeece4,
  poleDark: 0x54504a,
  propaneWhite: 0xeceee9,
};

function makeSidingTexture(): THREE.CanvasTexture {
  const t = canvas(64, 64, g => {
    g.fillStyle = grey(0.95);
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      g.fillStyle = grey(0.8);
      g.fillRect(0, y, 64, 2);
      g.fillStyle = grey(0.98);
      g.fillRect(0, y + 2, 64, 2);
    }
  }, true);
  t.repeat.set(1 / 1.2, 1 / 1.2);
  return t;
}

/** Fine repeating crushed-gravel texture for crisp close-up detail on the Creignish yard. */
function makeGravelTile(): THREE.CanvasTexture {
  return canvas(128, 128, g => {
    g.fillStyle = '#c8c3b8';
    g.fillRect(0, 0, 128, 128);
    let seed = 4242;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1600; i++) {
      const l = Math.round((0.68 + rand() * 0.28) * 255);
      g.fillStyle = `rgb(${l + 2},${l},${l - 4})`;
      const s = rand() < 0.72 ? 2 : 3;
      g.fillRect(Math.floor(rand() * 128), Math.floor(rand() * 128), s, s);
    }
  }, true);
}

/** Soft feathered irregular grayscale alphaMap (white = gravel, black = transparent) spanning yardBounds. */
function makeYardAlphaMap(low: boolean): THREE.CanvasTexture {
  const size = low ? 256 : 512;
  const b = CREIGNISH_HALL.yardBounds;
  const spanE = b.e1 - b.e0, spanN = b.n1 - b.n0;
  const px = (e: number) => ((e - b.e0) / spanE) * size;
  const py = (n: number) => (1 - (n - b.n0) / spanN) * size;
  const pxPerM = size / Math.max(spanE, spanN);

  const tex = canvas(size, size, mg => {
    mg.fillStyle = '#000000';
    mg.fillRect(0, 0, size, size);
    mg.fillStyle = '#ffffff';
    mg.strokeStyle = '#ffffff';
    mg.lineCap = 'round';
    mg.lineJoin = 'round';

    const poly = CREIGNISH_HALL.yardPoly;
    const drawMask = (blurPx: number, alpha: number) => {
      mg.save();
      mg.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
      mg.globalAlpha = alpha;
      mg.beginPath();
      const last = poly[poly.length - 1], first = poly[0];
      mg.moveTo((px(last[0]) + px(first[0])) / 2, (py(last[1]) + py(first[1])) / 2);
      for (let i = 0; i < poly.length; i++) {
        const cur = poly[i], nxt = poly[(i + 1) % poly.length];
        mg.quadraticCurveTo(px(cur[0]), py(cur[1]), (px(cur[0]) + px(nxt[0])) / 2, (py(cur[1]) + py(nxt[1])) / 2);
      }
      mg.closePath();
      mg.fill();

      mg.lineWidth = 4.6 * pxPerM;
      mg.beginPath();
      CREIGNISH_HALL.yardLane.forEach(([e, n], i) => (i === 0 ? mg.moveTo(px(e), py(n)) : mg.lineTo(px(e), py(n))));
      mg.stroke();

      mg.lineWidth = 4.0 * pxPerM;
      mg.beginPath();
      CREIGNISH_HALL.yardSpur.forEach(([e, n], i) => (i === 0 ? mg.moveTo(px(e), py(n)) : mg.lineTo(px(e), py(n))));
      mg.stroke();
      mg.restore();
    };
    drawMask(Math.round(2.4 * pxPerM), 0.72);
    drawMask(Math.round(1.1 * pxPerM), 0.96);

    // Organic edge breakup so the perimeter blends irregularly into grass
    let seed = 7331;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const mData = mg.getImageData(0, 0, size, size);
    const d = mData.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const v0 = d[idx];
        if (v0 > 6 && v0 < 248) {
          const wave = Math.sin(x * 0.19 + y * 0.13) * 26 + Math.cos(x * 0.37 - y * 0.29) * 18;
          const v1 = Math.max(0, Math.min(255, Math.round(v0 + wave + (rand() - 0.5) * 40)));
          d[idx] = d[idx + 1] = d[idx + 2] = v1;
        }
      }
    }
    mg.putImageData(mData, 0, 0);
  }, false);
  tex.colorSpace = THREE.NoColorSpace;
  tex.channel = 1;
  return tex;
}

/** Highway sign board texture: burgundy frame, pale header with "CREIGNISH" only, plain blank panels below. */
function makeHighwaySignTexture(): THREE.CanvasTexture {
  return canvas(256, 192, g => {
    g.fillStyle = '#6b2f2d';
    g.fillRect(0, 0, 256, 192);
    // Pale cream top header band with dark lettering
    g.fillStyle = '#f1efe7';
    g.fillRect(8, 8, 240, 38);
    g.fillStyle = '#4e2725';
    g.fillRect(8, 45, 240, 3);
    g.fillStyle = '#382a2a';
    g.font = 'bold 23px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(CREIGNISH_HALL.signHeader, 128, 27);
    // Plain blank cream panels below (no event or business text)
    g.fillStyle = '#efede5';
    g.fillRect(8, 54, 240, 74);
    g.fillStyle = '#e6e3da';
    g.fillRect(8, 134, 240, 50);
  }, false);
}

/** Build a terrain-conforming UV-mapped mesh spanning CREIGNISH_HALL.yardBounds for the feathered gravel yard. */
function buildYardMeshGeometry(
  village: readonly [number, number],
  groundAt: (x: number, z: number) => number,
  low: boolean,
): THREE.BufferGeometry {
  const b = CREIGNISH_HALL.yardBounds;
  const nu = low ? 30 : 44;
  const nv = low ? 34 : 50;
  const lift = 0.09;
  const pos: number[] = [];
  const uv: number[] = [];
  const uv1: number[] = [];
  const xs = new Float64Array(nu + 1);
  const zs = new Float64Array(nv + 1);
  const baseH: number[][] = [];
  const extraLift: number[][] = [];
  for (let i = 0; i <= nu; i++) xs[i] = b.e0 + ((b.e1 - b.e0) * i) / nu - village[0];
  for (let j = 0; j <= nv; j++) zs[j] = village[1] - (b.n0 + ((b.n1 - b.n0) * j) / nv);
  for (let i = 0; i <= nu; i++) {
    const row: number[] = [];
    const lrow: number[] = [];
    for (let j = 0; j <= nv; j++) {
      row.push(groundAt(xs[i], zs[j]));
      lrow.push(0);
    }
    baseH.push(row);
    extraLift.push(lrow);
  }
  // Lift only where a cell edge bridges a convex terrain crest (zero extra lift on flat or uniformly sloped ground).
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const sag = groundAt((xs[i] + xs[i + 1]) / 2, zs[j]) - (baseH[i][j] + baseH[i + 1][j]) / 2;
      if (sag > 0) {
        if (sag > extraLift[i][j]) extraLift[i][j] = sag;
        if (sag > extraLift[i + 1][j]) extraLift[i + 1][j] = sag;
      }
    }
  }
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j < nv; j++) {
      const sag = groundAt(xs[i], (zs[j] + zs[j + 1]) / 2) - (baseH[i][j] + baseH[i][j + 1]) / 2;
      if (sag > 0) {
        if (sag > extraLift[i][j]) extraLift[i][j] = sag;
        if (sag > extraLift[i][j + 1]) extraLift[i][j + 1] = sag;
      }
    }
  }
  type YardV = readonly [number, number, number, number, number];
  const grid: YardV[][] = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const row: YardV[] = [];
    for (let j = 0; j <= nv; j++) {
      row.push([xs[i], baseH[i][j] + lift + extraLift[i][j], zs[j], u, j / nv]);
    }
    grid.push(row);
  }
  const pushTri = (a: YardV, p: YardV, d: YardV) => {
    const up = (p[0] - a[0]) * (d[2] - a[2]) - (p[2] - a[2]) * (d[0] - a[0]) < 0;
    const pts = up ? [a, p, d] : [a, d, p];
    for (const q of pts) {
      pos.push(q[0], q[1], q[2]);
      uv.push(q[0] * 0.38, q[2] * 0.38);
      uv1.push(q[3], q[4]);
    }
  };
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = grid[i][j], p = grid[i + 1][j], d = grid[i + 1][j + 1], e = grid[i][j + 1];
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      const ch = groundAt(cx, cz);
      // Check quarter-cell offsets around the centre so narrow terrain ridges inside a cell stay covered.
      const qx = (xs[i + 1] - xs[i]) * 0.25, qz = (zs[j + 1] - zs[j]) * 0.25;
      const cSag = Math.max(
        0,
        groundAt(cx + qx, cz + qz) - (ch + baseH[i + 1][j + 1]) / 2,
        groundAt(cx - qx, cz + qz) - (ch + baseH[i][j + 1]) / 2,
        groundAt(cx + qx, cz - qz) - (ch + baseH[i + 1][j]) / 2,
        groundAt(cx - qx, cz - qz) - (ch + baseH[i][j]) / 2,
      );
      // Lifting only the centre gives the quarter-cell midpoint half the lift; apply 2x so midpoints stay above the ridge.
      const c: YardV = [cx, ch + lift + cSag * 2, cz, (i + 0.5) / nu, (j + 0.5) / nv];
      pushTri(c, a, p);
      pushTri(c, p, d);
      pushTri(c, d, e);
      pushTri(c, e, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nor = new Float32Array(pos.length);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  return g;
}

function framedWindow(k: Kit, f: Face, u: number, y0: number, w: number, h: number, cols = 2, rows = 1): void {
  k.onWall(f, u, y0 + h / 2, w + 0.18, h + 0.18, 0, 0.06, C.trim);
  k.onWall(f, u, y0 + h / 2, w, h, 0.06, 0.025, C.glass);
  for (let i = 1; i < cols; i++) {
    k.onWall(f, u - w / 2 + (w * i) / cols, y0 + h / 2, 0.045, h, 0.085, 0.015, C.trim);
  }
  for (let j = 1; j < rows; j++) {
    k.onWall(f, u, y0 + (h * j) / rows, w, 0.045, 0.085, 0.015, C.trim);
  }
}

function tallTransomWindow(k: Kit, f: Face, u: number, y0: number, w: number, h: number): void {
  k.onWall(f, u, y0 + h / 2, w + 0.18, h + 0.18, 0, 0.06, C.trim);
  k.onWall(f, u, y0 + h / 2, w, h, 0.06, 0.025, C.glass);
  // Transom bar dividing the top third (gridded lites) from the clear lower pane
  const barY = y0 + h * 0.66;
  k.onWall(f, u, barY, w, 0.07, 0.085, 0.018, C.trim);
  const topH = h * 0.34, topMid = barY + topH / 2;
  k.onWall(f, u, topMid, w, 0.04, 0.085, 0.015, C.trim);
  for (const frac of [0.25, 0.5, 0.75]) {
    k.onWall(f, u - w / 2 + w * frac, topMid, 0.04, topH, 0.085, 0.015, C.trim);
  }
}

/** Add a low curved bowstring/arched roof running along z over x in [x0, x1] with eave and rise. */
function addLowCurvedRoof(
  k: Kit,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  eave: number,
  rise: number,
  over: number,
  sidingTex: Tex | null,
): void {
  const segs = k.low ? 4 : 6;
  const xc = (x0 + x1) / 2, halfW = (x1 - x0) / 2;
  const rx0 = x0 - over, rx1 = x1 + over, rz0 = z0 - over, rz1 = z1 + over;
  const archY = (x: number) => {
    const t = Math.min(1, Math.abs(x - xc) / (halfW + over));
    return eave + rise * (1 - t * t);
  };
  // Curved roof slope panels
  for (let i = 0; i < segs; i++) {
    const xa = rx0 + ((rx1 - rx0) * i) / segs;
    const xb = rx0 + ((rx1 - rx0) * (i + 1)) / segs;
    const ya = archY(xa), yb = archY(xb);
    k.facet([v(xa, ya, rz1), v(xb, yb, rz1), v(xb, yb, rz0), v(xa, ya, rz0)], C.roof, null, v(0, 0, 1));
    // Front (+z) and back (-z) curved gable infill walls + white fascia trim
    const wa = Math.max(x0, Math.min(x1, xa)), wb = Math.max(x0, Math.min(x1, xb));
    if (wb - wa > 0.02) {
      const ywa = archY(wa), ywb = archY(wb);
      k.facet([v(wa, eave, z1), v(wb, eave, z1), v(wb, ywb, z1), v(wa, ywa, z1)], C.siding, sidingTex, v(1, 0, 0));
      k.facet([v(wb, eave, z0), v(wa, eave, z0), v(wa, ywa, z0), v(wb, ywb, z0)], C.siding, sidingTex, v(-1, 0, 0));
    }
    for (const zf of [rz1, rz0]) {
      k.facet([v(xa, ya, zf), v(xb, yb, zf), v(xb, yb - 0.16, zf), v(xa, ya - 0.16, zf)], C.trim);
    }
  }
  // Eave fascia along east and west edges
  for (const xf of [rx0, rx1]) {
    const ye = archY(xf);
    k.facet([v(xf, ye, rz0), v(xf, ye, rz1), v(xf, ye - 0.18, rz1), v(xf, ye - 0.18, rz0)], C.trim);
  }
}

function addTimberRailRun(k: Kit, a: readonly [number, number], b: readonly [number, number], yBase: number, posts: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ry = Math.atan2(-dz, dx);
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const x = a[0] + dx * t, z = a[1] + dz * t;
    k.box(0.11, 1.08, 0.11, x, yBase + 0.54, z, C.rampWood);
  }
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  for (const h of [0.3, 0.62, 0.96]) {
    k.box(len + 0.08, 0.11, 0.055, mx, yBase + h, mz, C.rampWood, { ry });
  }
}

function addPlayground(k: Kit): void {
  const pg = CREIGNISH_HALL.playground;
  k.point(pg.e, pg.n, pg.az);
  const L = pg.halfLen, W = pg.halfWid;

  // Perimeter dark post-and-rail fence (low enough to see the colourful play tower clearly)
  k.withSnow('none', () => {
    const fenceRun = (x0: number, z0: number, x1: number, z1: number, bays: number) => {
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx);
      for (let i = 0; i <= bays; i++) {
        const px = x0 + (dx * i) / bays, pz = z0 + (dz * i) / bays;
        const gy = k.ground(px, pz);
        k.cylinder(0.035, 0.035, 1.25, px, gy - 0.05, pz, C.fenceDark, 6);
      }
      const my = (k.ground(x0, z0) + k.ground(x1, z1)) / 2;
      for (const h of [0.55, 1.15]) {
        k.box(len, 0.04, 0.04, (x0 + x1) / 2, my + h, (z0 + z1) / 2, C.fenceDark, { ry });
      }
    };
    fenceRun(-L, -W, L, -W, 7);
    fenceRun(-L, W, L, W, 7);
    fenceRun(-L, -W, -L, W, 5);
    fenceRun(L, -W, L, W, 5);

    // Two pale concrete block barriers outside the SE corner of the playground fence
    for (const bx of [-4.5, -1.6]) {
      const by = k.ground(bx, W + 1.1);
      k.box(1.55, 0.72, 0.68, bx, by + 0.34, W + 1.1, C.concrete);
    }

    // Play tower 1 (south/left): green peaked pyramid roof
    const t1x = -1.6, t1z = -0.5, g1 = k.ground(t1x, t1z);
    for (const px of [-0.72, 0.72]) for (const pz of [-0.72, 0.72]) {
      k.cylinder(0.055, 0.055, 2.75, t1x + px, g1 - 0.05, t1z + pz, C.playMetal, 6);
    }
    k.box(1.54, 0.14, 1.54, t1x, g1 + 1.45, t1z, C.playMetal);
    k.box(1.48, 0.85, 0.08, t1x, g1 + 1.92, t1z + 0.72, C.playBlue);
    k.box(0.08, 0.85, 1.48, t1x - 0.72, g1 + 1.92, t1z, C.playRed);
    k.box(1.48, 0.85, 0.08, t1x, g1 + 1.92, t1z - 0.72, C.playBlue);
    // Green peaked roof
    k.cylinder(1.16, 0.05, 0.92, t1x, g1 + 2.68, t1z, C.playGreen, 4, { ry: Math.PI / 4 });
    // Red/yellow slide off south side of tower 1
    k.box(1.9, 0.1, 0.56, t1x - 1.55, g1 + 0.75, t1z + 0.2, C.playYellow, { rz: 0.58 });
    k.box(1.9, 0.2, 0.06, t1x - 1.55, g1 + 0.82, t1z + 0.48, C.playRed, { rz: 0.58 });
    k.box(1.9, 0.2, 0.06, t1x - 1.55, g1 + 0.82, t1z - 0.08, C.playRed, { rz: 0.58 });

    // Elevated connecting bridge between tower 1 and tower 2
    k.box(2.1, 0.12, 1.0, 0.2, g1 + 1.5, -0.5, C.playMetal);
    for (const bz of [-0.96, -0.04]) {
      k.box(2.1, 0.72, 0.06, 0.2, g1 + 1.92, bz, C.playRed);
    }

    // Play tower 2 (north/right): orange-yellow peaked pyramid roof + green slide
    const t2x = 2.0, t2z = -0.5, g2 = k.ground(t2x, t2z);
    for (const px of [-0.72, 0.72]) for (const pz of [-0.72, 0.72]) {
      k.cylinder(0.055, 0.055, 2.95, t2x + px, g2 - 0.05, t2z + pz, C.playMetal, 6);
    }
    k.box(1.54, 0.14, 1.54, t2x, g2 + 1.62, t2z, C.playMetal);
    k.box(1.48, 0.88, 0.08, t2x, g2 + 2.1, t2z - 0.72, C.playRed);
    k.box(0.08, 0.88, 1.48, t2x + 0.72, g2 + 2.1, t2z, C.playBlue);
    // Orange-yellow peaked roof
    k.cylinder(1.16, 0.05, 0.96, t2x, g2 + 2.88, t2z, C.playOrange, 4, { ry: Math.PI / 4 });
    // Green slide descending toward the yard (+z)
    k.box(0.62, 0.12, 2.2, t2x, g2 + 0.85, t2z + 1.55, C.playGreen, { rx: 0.58 });

    // Swing set on the south-west side of the playground
    const sx = -6.8, sz = -0.6, gs = k.ground(sx, sz);
    k.box(3.4, 0.08, 0.08, sx, gs + 2.55, sz, C.playMetal);
    for (const ax of [-1.7, 0, 1.7]) {
      k.box(0.07, 2.75, 0.07, sx + ax, gs + 1.32, sz - 0.65, C.playMetal, { rx: 0.24 });
      k.box(0.07, 2.75, 0.07, sx + ax, gs + 1.32, sz + 0.65, C.playMetal, { rx: -0.24 });
    }
    for (const swx of [-0.85, 0.85]) {
      k.box(0.42, 0.06, 0.2, sx + swx, gs + 0.55, sz, C.fenceDark);
      for (const cx of [-0.18, 0.18]) k.cylinder(0.012, 0.012, 1.98, sx + swx + cx, gs + 0.55, sz, C.playMetal, 4);
    }

    // Climbing pieces on the north-east end (bright yellow slide/climber + red geometric climber)
    const cx = 6.2, cz = 0.2, gc = k.ground(cx, cz);
    k.box(1.7, 0.14, 0.55, cx - 0.4, gc + 0.7, cz, C.playYellow, { rz: 0.48 });
    k.box(0.14, 1.55, 0.9, cx + 0.75, gc + 0.78, cz, C.playRed, { rz: -0.25 });
    k.box(1.1, 0.14, 0.8, cx + 0.9, gc + 1.38, cz, C.playRed);
    k.cylinder(0.42, 0.42, 0.18, cx + 1.55, gc + 0.95, cz, C.playRed, 8, { rx: Math.PI / 2 });
  });
}

function buildCreignishModel(k: Kit, village: readonly [number, number], damage: DamageGroups): { signMatrix: THREE.Matrix4 } {
  let done=startParts(k,damage.get(CREIGNISH_HALL));
  const f = CREIGNISH_HALL.frame;
  const sidingTex: Tex | null = k.low ? null : 'siding';

  // ---- 1. Main hall block & sea-side gabled wing ----
  k.at(f, 0.05);
  const [mx0, mx1, mz0, mz1] = CREIGNISH_HALL.mainRect;
  const eave = 4.15, rise = 0.82;
  k.grounded(mx0, mx1, mz0, mz1, eave, C.siding, sidingTex);
  addLowCurvedRoof(k, mx0, mx1, mz0, mz1, eave, rise, 0.28, sidingTex);
  // White vertical corner trim boards on the main hall
  for (const cx of [mx0, mx1]) for (const cz of [mz0, mz1]) {
    k.box(0.16, eave + 0.1, 0.16, cx, eave / 2, cz, C.trim);
  }

  // South entrance wall (z = mz1, facing SSE 163 deg)
  const south = new Face('z+', mz1);
  // 4 small horizontal white-framed multi-pane windows high on the entrance wall
  for (const u of [-4.2, -1.5, 7.6, 9.8]) {
    framedWindow(k, south, u, 2.55, 1.45, 0.86, 3, 2);
  }
  // Small utility meter boxes and vertical conduits left of the entrance porch + blank accessible plaque squares
  k.onWall(south, 0.65, 1.55, 0.55, 0.72, 0, 0.14, C.utilityGrey);
  k.onWall(south, 1.2, 1.65, 0.42, 0.58, 0, 0.14, C.utilityGrey);
  k.onWall(south, 0.65, 2.75, 0.06, 2.2, 0.04, 0.05, C.utilityGrey);
  k.onWall(south, 1.2, 2.85, 0.05, 2.0, 0.04, 0.05, C.utilityGrey);
  for (const u of [-0.5, 6.0]) {
    k.onWall(south, u, 1.55, 0.28, 0.28, 0, 0.03, C.trim);
  }

  // Small gabled entrance porch on two white posts + blue double door + evergreen pots
  const [px0, px1, , pz1] = CREIGNISH_HALL.porchRect;
  const pcx = (px0 + px1) / 2;
  k.grounded(px0 - 0.1, px1 + 0.1, mz1, pz1 + 0.2, 0.08, C.concrete);
  // Blue double door with white trim and upper glass panes
  k.onWall(south, pcx, 1.15, 2.02, 2.25, 0, 0.06, C.trim);
  k.onWall(south, pcx, 1.15, 1.84, 2.12, 0.05, 0.03, C.blueDoor);
  k.onWall(south, pcx, 1.15, 0.05, 2.1, 0.08, 0.02, C.trim);
  for (const du of [-0.45, 0.45]) {
    k.onWall(south, pcx + du, 1.68, 0.48, 0.56, 0.08, 0.015, C.glass);
  }
  // White porch posts, gable pediment and roof (kept slightly lower so it sits cleanly below the hall arch)
  for (const px of [px0 + 0.14, px1 - 0.14]) {
    k.box(0.16, 2.45, 0.16, px, 1.28, pz1 - 0.14, C.trim);
  }
  k.box(px1 - px0, 0.2, 0.18, pcx, 2.46, pz1 - 0.14, C.trim);
  k.gable(new Face('z+', pz1 - 0.06), pcx, (px1 - px0) / 2, 2.5, 0.72, C.trim);
  k.roof({
    a0: mz1 - 0.1, a1: pz1 + 0.18, c: pcx, w: (px1 - px0) / 2, eave: 2.5, rise: 0.72,
    over: 0.24, endOver: 0.1, alongX: false, color: C.porchRoof, tex: null, fascia: C.trim, rake: true,
  });
  // Two evergreen pots flanking the porch posts
  k.withSnow('none', () => {
    for (const ex of [px0 - 0.18, px1 + 0.18]) {
      k.cylinder(0.18, 0.22, 0.38, ex, 0.06, pz1 - 0.05, C.potDark, 8);
      k.cylinder(0.32, 0.08, 0.62, ex, 0.4, pz1 - 0.05, C.evergreenA, 7);
      k.cylinder(0.24, 0.06, 0.48, ex, 0.65, pz1 - 0.05, C.evergreenB, 7);
    }
  });

  // East / inland wall (x = mx1, facing ENE 73 deg): 3 tall windows + wide blue double door + concrete ramp slab + heat pump
  // On Face('x+', mx1), u = -z.
  const east = new Face('x+', mx1);
  for (const z of [5.8, -0.5, -5.2]) {
    tallTransomWindow(k, east, -z, 1.35, 1.45, 2.05);
  }
  // Wide blue double door near NE corner + concrete ramp slab
  const doorZ = -8.4;
  k.onWall(east, -doorZ, 1.18, 2.24, 2.34, 0, 0.06, C.trim);
  k.onWall(east, -doorZ, 1.18, 2.04, 2.2, 0.05, 0.03, C.inlandBlue);
  k.onWall(east, -doorZ, 1.18, 0.04, 2.18, 0.08, 0.015, C.trim);
  for (const du of [-0.14, 0.14]) k.onWall(east, -doorZ + du, 1.05, 0.06, 0.36, 0.085, 0.02, C.trim);
  k.grounded(mx1, mx1 + 1.65, doorZ - 1.35, doorZ + 1.35, 0.09, C.concrete);
  // White mini-split heat pump on east wall
  k.box(0.42, 0.72, 0.92, mx1 + 0.24, 0.62, -2.9, C.hvac);

  // North wall (z = mz0, facing NNW 343 deg): round vent near apex, utility enclosure, heat pump
  const north = new Face('z-', mz0);
  k.withSnow('none', () => {
    k.cylinder(0.32, 0.32, 0.08, 2.3, 4.35, mz0 - 0.04, C.fenceDark, 10, { rx: Math.PI / 2 });
  });
  k.grounded(-6.4, -4.4, mz0 - 1.1, mz0, 2.1, C.rampDeck);
  k.onWall(north, -7.8, 0.68, 0.85, 0.68, 0.04, 0.36, C.hvac);

  // West / sea-side recessed wall (x = mx0, z in [1.0, 10.2]): triple-bay window + blue single door + brown timber rail ramp
  // On Face('x-', mx0), u = +z.
  const west = new Face('x-', mx0);
  framedWindow(k, west, 3.2, 1.45, 3.3, 1.85, 3, 2);
  k.onWall(west, 6.0, 1.12, 1.08, 2.18, 0, 0.06, C.trim);
  k.onWall(west, 6.0, 1.12, 0.92, 2.06, 0.05, 0.025, C.blueDoor);
  // Brown timber wheelchair ramp along west wall & SW corner
  const [rx0, rx1, rz0, rz1] = CREIGNISH_HALL.rampRect;
  k.grounded(rx0, rx1, rz0, rz1 - 1.6, 0.34, C.rampDeck);
  k.grounded(rx0, rx1, rz1 - 1.6, rz1, 0.14, C.concrete);
  k.withSnow('none', () => {
    addTimberRailRun(k, [rx0 + 0.08, rz0 + 0.15], [rx0 + 0.08, rz1 - 0.15], 0.32, 5);
    addTimberRailRun(k, [rx0 + 0.08, rz1 - 0.15], [rx1 - 0.12, rz1 - 0.15], 0.22, 2);
    addTimberRailRun(k, [rx0 + 0.08, rz0 + 0.15], [rx1 - 0.12, rz0 + 0.15], 0.32, 2);
  });

  // ---- 2. Smaller white gabled sea-side wing + weathered brick chimney & north utility enclosure ----
  const [wx0, wx1, wz0, wz1] = CREIGNISH_HALL.wingRect;
  const wEave = 3.05, wRise = 1.4, wMidZ = (wz0 + wz1) / 2, wHalf = (wz1 - wz0) / 2;
  k.grounded(wx0, wx1 + 0.2, wz0, wz1, wEave, C.wingSiding, sidingTex);
  k.gable(new Face('x-', wx0), wMidZ, wHalf, wEave, wRise, C.wingSiding, sidingTex);
  k.roof({
    a0: wx0, a1: wx1 + 0.3, c: wMidZ, w: wHalf, eave: wEave, rise: wRise,
    over: 0.28, endOver: 0.24, alongX: true, color: C.wingRoof, tex: null, fascia: C.trim, rake: true,
  });
  for (const wz of [wz0, wz1]) k.box(0.14, wEave + 0.08, 0.14, wx0, wEave / 2, wz, C.trim);
  // Two white doors + small window on west gable face of wing
  const wingWest = new Face('x-', wx0);
  for (const dz of [-5.8, -3.2]) {
    k.onWall(wingWest, dz, 1.12, 1.16, 2.2, 0, 0.05, C.trim);
    k.onWall(wingWest, dz, 1.12, 1.0, 2.08, 0.04, 0.025, C.whiteDoor);
  }
  framedWindow(k, wingWest, -7.8, 1.45, 0.85, 0.95, 2, 2);
  k.box(0.42, 0.72, 0.82, wx0 - 0.22, 0.58, -0.7, C.hvac);
  // Weathered brownish-brick chimney stack at NW junction of wing and main hall, rising modestly above the ridge
  k.withSnow('none', () => {
    k.grounded(-7.42, -6.82, mz0 - 0.44, mz0 + 0.12, 5.02, C.chimney);
    k.span(-7.48, -6.76, 5.02, 5.13, mz0 - 0.5, mz0 + 0.18, C.chimneyCap);
    // Pale weathered wooden utility enclosure beside the chimney on the north side of the sea wing
    k.grounded(-10.8, -7.45, wz0 - 1.05, wz0 - 0.02, 2.05, C.enclosure);
  });

  done();
  // ---- 3. Yellow parking curbs around the hall (grounded below any slope dip and rising cleanly above the gravel) ----
  k.withSnow('none', () => {
    const curb = (x0: number, x1: number, z0: number, z1: number) => {
      const top = Math.max(
        k.ground(x0, z0),
        k.ground(x1, z0),
        k.ground(x0, z1),
        k.ground(x1, z1),
        k.ground((x0 + x1) / 2, (z0 + z1) / 2),
      ) + 0.24;
      k.grounded(x0, x1, z0, z1, top, C.curbYellow);
    };
    for (const cx of [-6.0, -3.2, -0.4, 7.2, 9.9]) {
      curb(cx - 1.0, cx + 1.0, mz1 + 0.94, mz1 + 1.16);
    }
    for (const cz of [8.2, 5.2, 2.2, -0.8, -3.8]) {
      curb(mx1 + 0.99, mx1 + 1.21, cz - 1.0, cz + 1.0);
    }
    for (const cz of [2.5, 5.5, 8.5]) {
      curb(rx0 - 0.71, rx0 - 0.49, cz - 1.0, cz + 1.0);
    }
  });

  // ---- 4. Fenced playground toward the sea ----
  done=startParts(k,damage.get(CREIGNISH_HALL.playground,'fence'));
  addPlayground(k);

  // ---- 6. Outbuildings: pale storage trailer (replacing 910), blue-grey shed, white bin, green container, red shed ----
  const tr = CREIGNISH_HALL.trailer;
  done(); done=startParts(k,damage.get(tr,'trailer'));
  k.point(tr.e, tr.n, tr.az);
  k.grounded(-tr.len / 2, tr.len / 2, -tr.wid / 2, tr.wid / 2, 0.28, C.poleDark);
  k.span(-tr.len / 2, tr.len / 2, 0.28, 0.28 + tr.h, -tr.wid / 2, tr.wid / 2, C.trailer, sidingTex);
  k.span(-tr.len / 2 - 0.06, tr.len / 2 + 0.06, 0.24 + tr.h, 0.34 + tr.h, -tr.wid / 2 - 0.06, tr.wid / 2 + 0.06, C.trim);
  const trFront = new Face('z+', tr.wid / 2);
  k.onWall(trFront, -3.2, 1.38, 0.95, 2.05, 0, 0.04, C.trim);
  for (const wu of [0.2, 3.1]) framedWindow(k, trFront, wu, 1.45, 0.72, 0.86, 1, 1);

  const sh = CREIGNISH_HALL.smallShed;
  done(); done=startParts(k,damage.get(sh,'building'));
  k.point(sh.e, sh.n, sh.az);
  k.grounded(-sh.len / 2, sh.len / 2, -sh.wid / 2, sh.wid / 2, sh.h, C.shedBlueGrey);
  k.span(-sh.len / 2 - 0.08, sh.len / 2 + 0.08, sh.h, sh.h + 0.1, -sh.wid / 2 - 0.08, sh.wid / 2 + 0.08, C.trim);
  k.onWall(new Face('z+', sh.wid / 2), 0, 1.45, 0.7, 0.55, 0, 0.03, C.signPanel);

  const wb = CREIGNISH_HALL.whiteBin;
  done(); done=startParts(k,damage.get(wb,'bin'));
  k.point(wb.e, wb.n, wb.az);
  k.grounded(-wb.len / 2, wb.len / 2, -wb.wid / 2, wb.wid / 2, wb.h, C.whiteBin);

  const gc = CREIGNISH_HALL.greenContainer;
  done(); done=startParts(k,damage.get(gc,'container'));
  k.point(gc.e, gc.n, gc.az);
  k.grounded(-gc.len / 2, gc.len / 2, -gc.wid / 2, gc.wid / 2, gc.h, C.containerGreen);

  // Small red shed north of the entrance lane
  const rs = CREIGNISH_HALL.redShed;
  done(); done=startParts(k,damage.get(rs,'building'));
  k.point(rs.e, rs.n, rs.az);
  k.grounded(-rs.len / 2, rs.len / 2, -rs.wid / 2, rs.wid / 2, rs.eave, C.redShed);
  for (const s of [-1, 1]) {
    k.gable(new Face(s > 0 ? 'x+' : 'x-', s * (rs.len / 2)), 0, rs.wid / 2, rs.eave, rs.rise, C.redShed);
  }
  k.roof({
    a0: -rs.len / 2, a1: rs.len / 2, w: rs.wid / 2, eave: rs.eave, rise: rs.rise,
    over: 0.25, alongX: true, color: C.redShedRoof, tex: null, fascia: C.trim,
  });

  done();
  // ---- 7. Tall poles and propane tank cluster behind concrete barriers ----
  k.withSnow('none', () => {
    for (const [pe, pn] of [CREIGNISH_HALL.tallPoleW, CREIGNISH_HALL.yardPoleSW]) {
      k.point(pe, pn, 0);
      k.cylinder(0.11, 0.075, 8.4, 0, -0.2, 0, C.poleDark, 8);
    }
    const pt = CREIGNISH_HALL.propaneTanks;
    k.point(pt.e, pt.n, pt.az);
    for (const bx of [-1.45, 0, 1.45]) {
      k.grounded(bx - 0.62, bx + 0.62, 0.35, 0.92, 0.72, C.concrete);
    }
    for (const tx of [-1.2, -0.4, 0.4, 1.2]) {
      k.cylinder(0.28, 0.28, 1.35, tx, 0, -0.35, C.propaneWhite, 8);
      k.cylinder(0.28, 0.12, 0.24, tx, 1.35, -0.35, C.propaneWhite, 8);
    }
  });

  // ---- 8. Framed highway entrance sign board ("CREIGNISH" header, blank panels) ----
  const sg = CREIGNISH_HALL.hwySign;
  done=startParts(k,damage.get(sg,'sign'));
  k.point(sg.e, sg.n, sg.az);
  k.withSnow('none', () => {
    for (const sx of [-1.36, 1.36]) {
      k.box(0.14, 3.65, 0.14, sx, 1.75, 0, C.signPost);
    }
    k.box(2.84, 2.12, 0.14, 0, 2.38, 0, C.signPost);
  });
  const sgX = sg.e - village[0], sgZ = village[1] - sg.n;
  const sgMat = new THREE.Matrix4().compose(
    v(sgX, k.base, sgZ),
    new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), Math.PI / 2 - (sg.az * Math.PI) / 180),
    v(1, 1, 1),
  );
  const signMatrix = sgMat.clone().multiply(new Face('z-', 0).at(0, 2.38, 0.08));

  done();
  return { signMatrix };
}

export class CreignishHall {
  readonly group = new THREE.Group();
  readonly solids: Solid[];
  private damage=new DamageGroups();
  readonly centre: { x: number; z: number };
  built = false;
  triangles = 0;
  private disposed = false;
  private baseY: number | null = null;
  private nextCheck = 0;
  private readonly probes: { x: number; z: number }[];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(
    private readonly village: readonly [number, number],
    private readonly terrain: Terrain,
    private readonly low: boolean,
  ) {
    this.group.name = 'creignish-community-centre';
    this.solids = creignishHallSolids(village,(key,solids)=>{
      if(key!==CREIGNISH_HALL.propaneTanks && key!==CREIGNISH_HALL.tallPoleW && key!==CREIGNISH_HALL.yardPoleSW)
        this.damage.get(key,key===CREIGNISH_HALL.hwySign?'sign':key===CREIGNISH_HALL.playground?'fence':
          key===CREIGNISH_HALL.trailer?'trailer':key===CREIGNISH_HALL.greenContainer?'container':key===CREIGNISH_HALL.whiteBin?'bin':'building').bind(solids);
    });
    const f = CREIGNISH_HALL.frame;
    this.centre = { x: f.e - village[0], z: village[1] - f.n };
    const pt = (e: number, n: number) => ({ x: e - village[0], z: village[1] - n });
    const [e0, n0] = hallToMap(-12, -11);
    const [e1, n1] = hallToMap(12, 12);
    this.probes = [
      this.centre,
      pt(e0, n0),
      pt(e1, n1),
      pt(CREIGNISH_HALL.playground.e, CREIGNISH_HALL.playground.n),
      pt(CREIGNISH_HALL.hwySign.e, CREIGNISH_HALL.hwySign.n),
    ];
  }

  roofAt(x: number, z: number): number {
    if (this.disposed) return -Infinity;
    const dx = x - this.centre.x, dz = z - this.centre.z;
    if (dx * dx + dz * dz > 10000) return -Infinity;
    const groundAt = (wx: number, wz: number) =>
      this.terrain.constructionHeightAt(wx, wz) ?? this.terrain.heightAt(wx, wz);
    let base = this.baseY;
    if (base === null) {
      const g = groundAt(this.centre.x, this.centre.z);
      if (g === null) return -Infinity;
      base = g + 0.05;
    }
    return creignishHallRoofAt(x, z, this.village, base, groundAt);
  }

  resolveSolids(car: Pushable): void {
    if (this.disposed || !this.built) return;
    if (Math.hypot(car.x - this.centre.x, car.z - this.centre.z) < 110) {
      pushOut(car, this.solids);
    }
  }

  update(view: { x: number; z: number }, now: number): void {
    if (this.built || this.disposed || now < this.nextCheck) return;
    this.nextCheck = now + 200;
    if (Math.hypot(view.x - this.centre.x, view.z - this.centre.z) > CREIGNISH_HALL.cullRadius) return;
    if (this.probes.some(p => this.terrain.levelAt(p.x, p.z) < 8)) return;
    const fallback = this.terrain.constructionHeightAt(this.centre.x, this.centre.z);
    if (fallback === null) return;

    const groundAt = (x: number, z: number) => this.terrain.constructionHeightAt(x, z) ?? fallback;
    const yardGroundAt = (x: number, z: number) => {
      const c = groundAt(x, z);
      const m = this.terrain.meshHeightAt?.(x, z);
      return m !== null && m !== undefined ? Math.max(c, m) : c;
    };
    const cover = this.terrain.uniforms?.winterCover;
    const kit: Kit = new SiteKit(this.low, this.village, yardGroundAt, !!cover);
    const { signMatrix } = buildCreignishModel(kit, this.village, this.damage);
    this.baseY = groundAt(this.centre.x, this.centre.z) + 0.05;

    const sidingTex = this.low ? null : makeSidingTexture();
    if (sidingTex) this.disposables.push(sidingTex);
    for (const [tex, parts] of kit.parts) {
      if (!parts.length) continue;
      const geometry = mergeGeometries(parts);
      if (!geometry) throw new Error('creignish-hall: geometry could not be merged');
      joined(parts,geometry);
      for (const p of parts) p.dispose();
      geometry.computeBoundingSphere();
      const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        map: tex === 'siding' && sidingTex ? sidingTex : null,
      });
      if (cover) snowRoof(mat, cover);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.name = `creignish-hall-${tex ?? 'paint'}`;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.disposables.push(geometry, mat);
      this.triangles += geometry.attributes.position.count / 3;
    }

    const yardGeo = buildYardMeshGeometry(this.village, yardGroundAt, this.low);
    yardGeo.computeBoundingSphere();
    const gravelTile = this.low ? null : makeGravelTile();
    const yardAlpha = makeYardAlphaMap(this.low);
    const yardMat = new THREE.MeshLambertMaterial({
      color: gravelTile ? 0xffffff : 0xc6c1b6,
      map: gravelTile,
      alphaMap: yardAlpha,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const yardMesh = new THREE.Mesh(yardGeo, yardMat);
    yardMesh.name = 'creignish-hall-yard';
    yardMesh.receiveShadow = true;
    this.group.add(yardMesh);
    if (gravelTile) this.disposables.push(gravelTile);
    this.disposables.push(yardAlpha, yardGeo, yardMat);
    this.triangles += yardGeo.attributes.position.count / 3;

    // Highway entrance sign board face ("CREIGNISH" header, blank panels, double-sided for both approaches)
    const signTex = makeHighwaySignTexture();
    const frontFace = new THREE.PlaneGeometry(2.68, 1.98);
    frontFace.applyMatrix4(signMatrix);
    const backMatrix = signMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.16)).multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    const backFace = new THREE.PlaneGeometry(2.68, 1.98);
    backFace.applyMatrix4(backMatrix);
    const signGeo = mergeGeometries([frontFace, backFace]);
    frontFace.dispose();
    backFace.dispose();
    if (signGeo) {
      signGeo.computeBoundingSphere();
      const signMat = new THREE.MeshLambertMaterial({ map: signTex });
      const signMesh = new THREE.Mesh(signGeo, signMat);
      signMesh.name = 'creignish-hall-sign';
      this.group.add(signMesh);
      this.damage.get(CREIGNISH_HALL.hwySign).group(signMesh);
      this.disposables.push(signTex, signGeo, signMat);
      this.triangles += 4;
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
    this.baseY = null;
    this.triangles = 0;
  }
}
