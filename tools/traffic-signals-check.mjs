import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(resolve('web/package.json'));
const { build } = require('esbuild');
const temp = mkdtempSync(join(tmpdir(), 'mmm-signals-'));

// Exact origin/main pins for SIGNAL_JUNCTIONS, stops and old-junction heads ("What must not change").
const PINNED_JUNCTIONS = [
  { id: 'reeves-pitt', area: 'pointtupper', east: 628146.721, north: 5052750.914, offset: 0, approaches: [
    { road: 'Pitt Street', heading: -0.739683, phase: 1 },
    { road: 'Reeves Street', heading: -2.420960, phase: 0 },
    { road: 'Reeves Street', heading: 1.007178, phase: 0 },
  ] },
  { id: 'reeves-reynolds', area: 'pointtupper', east: 628504.317, north: 5052576.835, offset: 17, approaches: [
    { road: 'Reynolds Street', heading: -0.423356, phase: 1 },
    { road: 'Reynolds Street', heading: 2.705787, phase: 1 },
    { road: 'Reeves Street', heading: 1.131514, phase: 0 },
    { road: 'Reeves Street', heading: -2.028142, phase: 0 },
  ] },
  { id: 'reeves-trunk4', area: 'pointtupper', east: 629039.100, north: 5052260.809, offset: 34, approaches: [
    { road: 'Industrial Park Road', heading: -0.712247, phase: 1 },
    { road: 'Reeves Street', heading: -2.303050, phase: 0 },
    { road: 'Highway 4', heading: 2.406170, phase: 1 },
  ] },
  { id: 'paint-tamarac-trunk4', area: 'pointtupper', east: 629795.243, north: 5052985.769, offset: 11, approaches: [
    { road: 'Paint Street', heading: 1.218240, phase: 1 },
    { road: 'Tamarac Drive', heading: -1.611906, phase: 1 },
    { road: 'Highway 4', heading: 2.772951, phase: 0 },
    { road: 'Highway 4', heading: -0.365006, phase: 0 },
  ] },
];

const PINNED_STOPS = [
  { j: 'reeves-pitt', phase: 1, x: -20.766200071090708, z: 17.048173845979022, dx: -0.6740537832196898, dz: 0.7386822708900109, hw: 3 },
  { j: 'reeves-pitt', phase: 0, x: -18.660710743377933, z: -19.72342978151593, dx: -0.6598601725735733, dz: -0.751388416633617, hw: 3.6 },
  { j: 'reeves-pitt', phase: 0, x: 17.0473751265368, z: 10.729650263735687, dx: 0.845327563706058, dz: 0.5342483598840342, hw: 3.6 },
  { j: 'reeves-reynolds', phase: 1, x: 342.8274269974626, z: 195.2595998672245, dx: -0.410822477544133, dz: 0.9117153568655627, hw: 3 },
  { j: 'reeves-reynolds', phase: 1, x: 363.1742915918979, z: 151.78530635571528, dx: 0.4221408876286229, dz: -0.9065302372188797, hw: 3 },
  { j: 'reeves-reynolds', phase: 0, x: 375.1269947097716, z: 183.64917350375467, dx: 0.9050571155364497, dz: 0.42529003940468835, hw: 3.6 },
  { j: 'reeves-reynolds', phase: 0, x: 331.8576470766879, z: 162.88355601534172, dx: -0.8972277229526711, dz: -0.4415681296981984, hw: 3.6 },
  { j: 'reeves-trunk4', phase: 1, x: 869.8669672171186, z: 505.6439974454244, dx: -0.6535361631663403, dz: 0.7568952922523818, hw: 3 },
  { j: 'reeves-trunk4', phase: 0, x: 869.3219240763341, z: 474.70075026402463, dx: -0.7436696050038026, dz: -0.6685473196367541, hw: 3.6 },
  { j: 'reeves-trunk4', phase: 1, x: 901.7792999809932, z: 469.72251059002673, dx: 0.6709006331639917, dz: -0.7415472610833075, hw: 3.6 },
  { j: 'paint-tamarac-trunk4', phase: 1, x: 1667.0184190067143, z: -227.7216410147125, dx: 0.9384930856410902, dz: 0.34529802809148097, hw: 3 },
  { j: 'paint-tamarac-trunk4', phase: 1, x: 1621.99527989583, z: -241.56928245276143, dx: -0.9991551163826844, dz: -0.041098094923054176, hw: 3 },
  { j: 'paint-tamarac-trunk4', phase: 0, x: 1652.4913116599894, z: -257.7965599216981, dx: 0.3603486752422037, dz: -0.9328176843580898, hw: 3.6 },
  { j: 'paint-tamarac-trunk4', phase: 0, x: 1635.6877834573997, z: -212.83971176079203, dx: -0.35695489921305323, dz: 0.934121619452092, hw: 3.6 },
];

// The surveyed land moves the middle line of Reeves Street and widens it to 15.1 m. Only the four stops on the wide stretch, at Pitt and Reynolds, change.
const SURVEYED_STOPS = {
  1: { x: -17.643363167613582, z: -20.667452249937675 },
  2: { x: 17.86690840907881, z: 9.483575854629484 },
  5: { x: 376.08800734661264, z: 181.5730951029742 },
  6: { x: 332.80421656249916, z: 160.94083788558103 },
};

const PINNED_OLD_HEADS_REPLACED = [
  { j: 'reeves-pitt', x: -13.619411834034524, z: 15.447106110161654 },
  { j: 'reeves-pitt', x: -18.308214107777854, z: -12.047770453361075 },
  { j: 'reeves-pitt', x: 14.539801871743817, z: 3.4665877986424043 },
  { j: 'reeves-reynolds', x: 349.12156636156277, z: 191.51476213171648 },
  { j: 'reeves-reynolds', x: 356.83401926980684, z: 155.45149605098834 },
  { j: 'reeves-reynolds', x: 371.7380442056955, z: 176.7531591127516 },
  { j: 'reeves-reynolds', x: 335.1214863918526, z: 169.83965786370374 },
];

const PINNED_OLD_HEADS_KEPT = [
  { j: 'reeves-trunk4', phase: 1, offset: 34, x: 876.9671444235767, z: 503.8474775772088, heading: -0.712247, stopIdx: 7 },
  { j: 'reeves-trunk4', phase: 0, offset: 34, x: 870.5749145721005, z: 482.2816482858634, heading: -2.30305, stopIdx: 8 },
  { j: 'reeves-trunk4', phase: 1, offset: 34, x: 894.1944693288094, z: 470.9514711173394, heading: 2.40617, stopIdx: 9 },
  { j: 'paint-tamarac-trunk4', phase: 1, offset: 11, x: 1662.837712210852, z: -233.73510014295397, heading: 1.21824, stopIdx: 10 },
  { j: 'paint-tamarac-trunk4', phase: 1, offset: 11, x: 1627.8175985954492, z: -237.12624239441584, heading: -1.611906, stopIdx: 11 },
  { j: 'paint-tamarac-trunk4', phase: 0, offset: 11, x: 1645.8516947236171, z: -253.92932745671212, heading: 2.772951, stopIdx: 12 },
  { j: 'paint-tamarac-trunk4', phase: 0, offset: 11, x: 1642.3132966260482, z: -216.73105796128192, heading: -0.365006, stopIdx: 13 },
];

const TEXTURE_KEYS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap'];

function bearingDir(deg) {
  const rad = deg * Math.PI / 180;
  return { x: Math.sin(rad), z: -Math.cos(rad) };
}
function rightOf(f) { return { x: -f.z, z: f.x }; }
function phaseOfDir(d) { return d === 'W' || d === 'E' ? 0 : 1; }
function close(a, b, tol, msg) { assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} (±${tol})`); }
function inRange(v, lo, hi, msg) { assert.ok(v >= lo && v <= hi, `${msg}: got ${v}, want [${lo}, ${hi}]`); }
function dist2(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }

function obbOverlap2D(c1, f1, hw1, hd1, c2, f2, hw2, hd2) {
  const r1 = rightOf(f1), r2 = rightOf(f2);
  const dx = c2.x - c1.x, dz = c2.z - c1.z;
  let minPen = Infinity;
  for (const a of [f1, r1, f2, r2]) {
    const dist = Math.abs(dx * a.x + dz * a.z);
    const p1 = Math.abs(f1.x * a.x + f1.z * a.z) * hd1 + Math.abs(r1.x * a.x + r1.z * a.z) * hw1;
    const p2 = Math.abs(f2.x * a.x + f2.z * a.z) * hd2 + Math.abs(r2.x * a.x + r2.z * a.z) * hw2;
    minPen = Math.min(minPen, p1 + p2 - dist);
  }
  return minPen;
}

function obbDistToPoint2D(c, f, hw, hd, px, pz) {
  const r = rightOf(f);
  const dx = px - c.x, dz = pz - c.z;
  const lf = dx * f.x + dz * f.z, lr = dx * r.x + dz * r.z;
  const cf = Math.max(-hd, Math.min(hd, lf)), cr = Math.max(-hw, Math.min(hw, lr));
  return Math.hypot(lf - cf, lr - cr);
}

function rayTri(O, D, tMin, tMax, tri) {
  const [v0, v1, v2] = tri;
  const e1x = v1.x - v0.x, e1y = v1.y - v0.y, e1z = v1.z - v0.z;
  const e2x = v2.x - v0.x, e2y = v2.y - v0.y, e2z = v2.z - v0.z;
  const px = D.y * e2z - D.z * e2y, py = D.z * e2x - D.x * e2z, pz = D.x * e2y - D.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-9) return null;
  const inv = 1 / det;
  const tx = O.x - v0.x, ty = O.y - v0.y, tz = O.z - v0.z;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -1e-5 || u > 1 + 1e-5) return null;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (D.x * qx + D.y * qy + D.z * qz) * inv;
  if (v < -1e-5 || u + v > 1 + 1e-5) return null;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t >= tMin && t <= tMax ? t : null;
}

function rayHitsAny(O, D, tMin, tMax, tris) {
  for (const tri of tris) {
    const t = rayTri(O, D, tMin, tMax, tri);
    if (t !== null) return t;
  }
  return null;
}

function srgbOf(color, THREE) {
  const out = { r: 0, g: 0, b: 0 };
  color.getRGB(out, THREE.SRGBColorSpace);
  return out;
}

function isSignalYellow(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  // 0xe0a010 in sRGB is (0.878, 0.627, 0.063). Reject old dark grey (0.14, 0.15, 0.13) and non-yellows.
  return r >= 0.65 && r <= 1.0 && g >= 0.40 && g <= 0.85 && b <= 0.25 && r > g && g > b * 2;
}

function isDarkColor(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return Math.max(r, g, b) <= 0.35;
}

function isDarkOffLamp(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return Math.max(r, g, b) <= 0.12;
}

function isLitRed(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return r >= 0.70 && g <= 0.40 && b <= 0.30;
}

function isLitAmber(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return r >= 0.70 && g >= 0.45 && g <= 0.88 && b <= 0.30;
}

function isLitGreen(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return g >= 0.70 && r <= 0.45;
}

function isPedWhite(color, THREE) {
  const { r, g, b } = srgbOf(color, THREE);
  return r >= 0.85 && g >= 0.85 && b >= 0.85 && Math.max(r, g, b) - Math.min(r, g, b) <= 0.15;
}

function isPedOrange(color, THREE) {
  // 0xff7a20 in sRGB is (1.0, 0.478, 0.125)
  const { r, g, b } = srgbOf(color, THREE);
  return Math.abs(r - 1.0) <= 0.08 && Math.abs(g - 0x7a / 255) <= 0.08 && Math.abs(b - 0x20 / 255) <= 0.08;
}

function headPhase(h) { return h.stop ? h.stop.phase : h.phase; }
function headJunction(h) { return h.stop ? h.stop.junction : h.junction; }

function meshTrianglesCount(mesh) {
  const g = mesh.geometry;
  const per = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  return mesh.isInstancedMesh ? per * mesh.count : per;
}

function extractInstance(mesh, idx, THREE) {
  const mat = new THREE.Matrix4();
  mesh.getMatrixAt(idx, mat);
  const pos = mesh.geometry.attributes.position;
  const verts = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mat);
    const p = { x: v.x, y: v.y, z: v.z };
    verts.push(p);
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }
  const extentX = maxX - minX, extentY = maxY - minY, extentZ = maxZ - minZ;
  if (Math.max(extentX, extentY, extentZ) < 1e-5) return null;
  const index = mesh.geometry.index;
  const tris = [];
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      tris.push([verts[index.getX(i)], verts[index.getX(i + 1)], verts[index.getX(i + 2)]]);
    }
  } else {
    for (let i = 0; i < verts.length; i += 3) {
      tris.push([verts[i], verts[i + 1], verts[i + 2]]);
    }
  }
  return {
    mesh, idx, mat, verts, tris,
    minX, minY, minZ, maxX, maxY, maxZ,
    extentX, extentY, extentZ,
    cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, cz: (minZ + maxZ) / 2,
  };
}

function extentsAlongFrame(verts, f) {
  const r = rightOf(f);
  let minR = Infinity, maxR = -Infinity, minY = Infinity, maxY = -Infinity, minF = Infinity, maxF = -Infinity;
  for (const v of verts) {
    const pr = v.x * r.x + v.z * r.z;
    const pf = v.x * f.x + v.z * f.z;
    if (pr < minR) minR = pr; if (pr > maxR) maxR = pr;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
    if (pf < minF) minF = pf; if (pf > maxF) maxF = pf;
  }
  return { minR, maxR, width: maxR - minR, minY, maxY, height: maxY - minY, minF, maxF, depth: maxF - minF };
}

function avgFaceNormal(tris) {
  let nx = 0, ny = 0, nz = 0;
  for (const [v0, v1, v2] of tris) {
    const e1x = v1.x - v0.x, e1y = v1.y - v0.y, e1z = v1.z - v0.z;
    const e2x = v2.x - v0.x, e2y = v2.y - v0.y, e2z = v2.z - v0.z;
    nx += e1y * e2z - e1z * e2y;
    ny += e1z * e2x - e1x * e2z;
    nz += e1x * e2y - e1y * e2x;
  }
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-12 ? { x: nx / len, y: ny / len, z: nz / len } : { x: 0, y: 0, z: 0 };
}

function poleRadiusAt(y, yGround, height) {
  const t = Math.max(0, Math.min(1, (y - yGround) / height));
  return 0.11 + (0.075 - 0.11) * t;
}

function rayHitsPoleCylinder(origin, dir2, poleX, poleZ, radius) {
  // Check if 2D ray origin + t * dir2 (t > 0) passes within `radius` of (poleX, poleZ).
  const ox = origin.x - poleX, oz = origin.z - poleZ;
  const t = -(ox * dir2.x + oz * dir2.z);
  if (t <= 0) return false;
  const cx = ox + t * dir2.x, cz = oz + t * dir2.z;
  return Math.hypot(cx, cz) < radius;
}

function measureArmThickness(inst, start, end) {
  const ax = end.x - start.x, ay = end.y - start.y, az = end.z - start.z;
  const alen = Math.hypot(ax, ay, az);
  assert.ok(alen > 0.5, 'arm length positive');
  const A = { x: ax / alen, y: ay / alen, z: az / alen };
  // U1 horizontal perpendicular to arm axis; U2 perpendicular to both.
  let u1x = -A.z, u1y = 0, u1z = A.x;
  const u1len = Math.hypot(u1x, u1z);
  u1x /= u1len; u1z /= u1len;
  const U1 = { x: u1x, y: 0, z: u1z };
  const U2 = { x: U1.y * A.z - U1.z * A.y, y: U1.z * A.x - U1.x * A.z, z: U1.x * A.y - U1.y * A.x };
  const projs = inst.verts.map(v => {
    const rx = v.x - start.x, ry = v.y - start.y, rz = v.z - start.z;
    const pa = rx * A.x + ry * A.y + rz * A.z;
    const p1 = rx * U1.x + ry * U1.y + rz * U1.z;
    const p2 = rx * U2.x + ry * U2.y + rz * U2.z;
    return { pa, p1, p2, rad: Math.hypot(p1, p2) };
  });
  const minA = Math.min(...projs.map(p => p.pa));
  const maxA = Math.max(...projs.map(p => p.pa));
  const thicknesses = [];
  for (const ring of [projs.filter(p => p.pa <= minA + 0.05), projs.filter(p => p.pa >= maxA - 0.05)]) {
    assert.ok(ring.length >= 4, 'arm end has cross-section vertices');
    const s1 = Math.max(...ring.map(p => p.p1)) - Math.min(...ring.map(p => p.p1));
    const s2 = Math.max(...ring.map(p => p.p2)) - Math.min(...ring.map(p => p.p2));
    const diam = 2 * Math.max(...ring.map(p => p.rad));
    // Box cross-section has diam ≈ sqrt(2) * side; polygon/cylinder has diam ≈ max(s1, s2).
    if (Math.max(s1, s2) > 1e-6 && diam / Math.max(s1, s2) > 1.32) {
      thicknesses.push(s1, s2);
    } else {
      thicknesses.push(diam);
    }
  }
  return { min: Math.min(...thicknesses), max: Math.max(...thicknesses) };
}

function checkLampVisor(lampPos, housing, f, yGround, localVisorTris, localBlockers, label) {
  assert.ok(localVisorTris.length > 0, `${label}: missing dark visor`);
  const r = rightOf(f);
  const frontF = housing.centerF + housing.depth / 2;
  let minF = Infinity, maxF = -Infinity;
  for (const tri of localVisorTris) {
    for (const v of tri) {
      const pf = v.x * f.x + v.z * f.z;
      if (pf < minF) minF = pf;
      if (pf > maxF) maxF = pf;
    }
  }
  const depth = maxF - minF;
  inRange(depth, 0.14, 0.26, `${label}: visor depth (0.15..0.25 m)`);
  inRange(minF - frontF, -0.08, 0.035, `${label}: visor starts at housing front`);
  assert.ok(maxF > lampPos.x * f.x + lampPos.z * f.z + 0.10, `${label}: visor projects forward of lamp`);

  // Probe inside the visor cavity (0.08 m in front of lamp centre).
  const P = { x: lampPos.x + f.x * 0.08, y: lampPos.y, z: lampPos.z + f.z * 0.08 };
  assert.ok(rayHitsAny(P, { x: 0, y: 1, z: 0 }, 0.01, 0.30, localVisorTris) !== null, `${label}: visor must cover over the lamp`);
  const urLen = Math.hypot(0.9, 0.4);
  const upRight = { x: r.x * 0.9 / urLen, y: 0.4 / urLen, z: r.z * 0.9 / urLen };
  const upLeft = { x: -r.x * 0.9 / urLen, y: 0.4 / urLen, z: -r.z * 0.9 / urLen };
  assert.ok(rayHitsAny(P, upRight, 0.01, 0.30, localVisorTris) !== null, `${label}: visor must cover right side`);
  assert.ok(rayHitsAny(P, upLeft, 0.01, 0.30, localVisorTris) !== null, `${label}: visor must cover left side`);
  assert.equal(rayHitsAny(P, { x: 0, y: -1, z: 0 }, 0.005, 0.30, localVisorTris), null, `${label}: visor must be open below`);
  assert.equal(rayHitsAny(lampPos, { x: f.x, y: 0, z: f.z }, 0.005, 0.50, localVisorTris), null, `${label}: visor must be open at the front`);

  // Line of sight from 30 m (and 15 m) in front at driver height (1.3 m above ground).
  for (const dist of [30, 15]) {
    const eye = { x: lampPos.x + f.x * dist, y: yGround + 1.3, z: lampPos.z + f.z * dist };
    const dx = lampPos.x - eye.x, dy = lampPos.y - eye.y, dz = lampPos.z - eye.z;
    const len = Math.hypot(dx, dy, dz);
    const D = { x: dx / len, y: dy / len, z: dz / len };
    assert.equal(rayHitsAny(eye, D, 0.01, len - 0.002, localVisorTris), null,
      `${label}: visor hides lamp from ${dist} m in front at driver height`);
    if (dist === 30) {
      assert.equal(rayHitsAny(eye, D, 0.01, len - 0.002, localBlockers), null,
        `${label}: housing/pole/backplate/arm blocks lamp from 30 m in front at driver height`);
    }
  }
}

try {
  const file = join(temp, 'signals.mjs');
  await build({
    stdin: {
      contents: `export { YardProps } from './yard-props';
        export { HarbourLights } from './harbour-lights';
        export { PointTupperIndustry } from './pt-industry';
        export * from './traffic-signal-rules'; export * from './traffic-signals'; export { Roads } from './roads'; export { FINISH } from './finish-choice'; export * as THREE from 'three';`,
      resolveDir: resolve('web/src'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: file,
    logLevel: 'silent',
  });
  const {
    SIGNAL_JUNCTIONS, SIGNAL_PERIOD, signalLamp, signalStopDistance, signalGap,
    TrafficSignals, GROUND_RANGE, DRAW_RANGE, Roads, FINISH, THREE, YardProps, HarbourLights, PointTupperIndustry,
  } = await import(file);

  // =========================================================================
  // PART A: "What must not change" (must pass on origin/main too)
  // =========================================================================

  // 1. SIGNAL_JUNCTIONS pinned.
  assert.equal(SIGNAL_JUNCTIONS.length, PINNED_JUNCTIONS.length, 'SIGNAL_JUNCTIONS count');
  PINNED_JUNCTIONS.forEach((want, i) => {
    const got = SIGNAL_JUNCTIONS[i];
    assert.equal(got.id, want.id);
    assert.equal(got.area, want.area);
    close(got.east, want.east, 1e-6, `junction ${want.id} east`);
    close(got.north, want.north, 1e-6, `junction ${want.id} north`);
    assert.equal(got.offset, want.offset);
    assert.equal(got.approaches.length, want.approaches.length);
    want.approaches.forEach((wa, ai) => {
      const ga = got.approaches[ai];
      assert.equal(ga.road, wa.road);
      close(ga.heading, wa.heading, 1e-6, `junction ${want.id} approach ${ai} heading`);
      assert.equal(ga.phase, wa.phase);
    });
  });

  // 2. signalLamp & SIGNAL_PERIOD.
  assert.equal(SIGNAL_PERIOD, 54);
  for (let t = 0; t < 108; t += 0.1) {
    const a = signalLamp(t, 0, 0), b = signalLamp(t, 0, 1);
    assert.ok(a === 'red' || b === 'red', `conflicting traffic at ${t}`);
    assert.equal(signalLamp(t + 54, 0, 0), a);
    assert.equal(signalLamp(t, 17, 0), signalLamp(t + 17, 0, 0));
  }
  assert.equal(signalLamp(-1, 0, 0), signalLamp(53, 0, 0));
  for (const [t, a, b] of [[0, 'green', 'red'], [24, 'amber', 'red'], [27, 'red', 'red'], [29, 'red', 'green'], [49, 'red', 'amber'], [52, 'red', 'red']]) {
    assert.equal(signalLamp(t, 0, 0), a);
    assert.equal(signalLamp(t, 0, 1), b);
  }

  // 3. signalStopDistance & signalGap.
  const j0 = SIGNAL_JUNCTIONS[0];
  const testStop = { x: 0, z: 24, dx: 0, dz: 1, halfWidth: 3, phase: 0, junction: j0 };
  assert.equal(signalStopDistance([testStop], 28, 0, 34, 0, -1), 10);
  assert.equal(signalStopDistance([testStop], 28, 0, 24, 0, -1), 0);
  for (const args of [[0, 23, 0, -1], [10, 34, 0, -1], [0, 34, 0, 1], [0, 110, 0, -1]]) {
    assert.equal(signalStopDistance([testStop], 28, ...args), Infinity);
  }
  assert.equal(signalStopDistance([testStop], 0, 0, 34, 0, -1), Infinity);
  assert.equal(signalStopDistance([testStop], 24, 0, 34, 0, -1), 10);

  // signalGap: heading 0 -> forward (sin 0, -cos 0) = (0, -1). Braking at 8 m/s² -> d = v²/16.
  const hookAt = sec => ({ stopDistance: (x, z, fx, fz) => signalStopDistance([testStop], sec, x, z, fx, fz) });
  assert.equal(signalGap(null, 0, 34, 0, 10), Infinity);
  assert.equal(signalGap(hookAt(0), 0, 34, 0, 10), Infinity); // green
  assert.equal(signalGap(hookAt(28), 0, 34, 0, 12), 10);      // 12²/16 = 9 <= 10
  assert.equal(signalGap(hookAt(28), 0, 34, 0, 13), Infinity); // 13²/16 = 10.5625 > 10 (too close)

  // 4. Constants.
  assert.equal(GROUND_RANGE, 800);
  assert.equal(DRAW_RANGE, 1000);

  // 5. Load baked Point Tupper land.
  const root = 'data/baked/areas/pointtupper/';
  const manifest = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'));
  const roadData = JSON.parse(readFileSync(root + 'roads.json', 'utf8'));
  const v = manifest.village;
  const near = j => new THREE.Vector3(j.east - v[0], 10, v[1] - j.north);

  let queries = 0;
  const terrain = { cartRoads: false, heightAt: () => { queries++; return 10; } };
  // Live land can have the old, narrow street or the surveyed one. Test both, whatever land is installed.
  const withStreet = measured => new Roads({ ...roadData, roads: roadData.roads.map(({ correction, ...r }) =>
    r.name === 'Reeves Street' && measured ? { ...r, correction: 'width:Reeves Street' } : r) }, v, terrain);
  const narrow = !roadData.roads.some(r => r.correction === 'width:Reeves Street');
  // On the surveyed land use the roads as they are, so that a piece without its tag fails.
  const roads = narrow ? withStreet(true) : new Roads(roadData, v, terrain);
  {
    const old = new TrafficSignals('pointtupper', v, withStreet(false), terrain, false);
    assert.equal(old.heads.length, 14, 'a street without its surveyed width keeps one head for each approach');
    assert.equal(old.stops.length, 14, 'the stops do not depend on the poles');
    // On the surveyed land the four heads of the wide stretch stand elsewhere. The other ten keep their places.
    for (const want of [...PINNED_OLD_HEADS_REPLACED, ...PINNED_OLD_HEADS_KEPT].filter((_, i) => narrow || !SURVEYED_STOPS[i])) {
      assert.ok(old.heads.some(h => h.junction.id === want.j && dist2(h.x, h.z, want.x, want.z) < 0.05), `old head kept at ${want.j}`);
    }
    const drawn = old.group.children.filter(m => m.visible);
    assert.ok(drawn.length === 3 && drawn.every(m => m.count > 0), `the old layout draws 3 meshes, got ${drawn.length}`);
  }
  const signals = new TrafficSignals('pointtupper', v, roads, terrain, false);

  // 6. Exact 14 stops pinned in order and values.
  assert.equal(signals.stops.length, 14, 'all fourteen approaches must match the baked roads');
  PINNED_STOPS.forEach((pin, i) => {
    const moved = narrow ? undefined : SURVEYED_STOPS[i], want = { ...pin, ...moved, hw: moved ? 7.55 : pin.hw };
    if (moved) {
      const dx = moved.x - pin.x, dz = moved.z - pin.z;
      close(dx * pin.dx + dz * pin.dz, 0, 0.15, `stop ${i} moves across the street, not along it`);
      assert.ok(Math.hypot(dx, dz) < 2.5, `stop ${i} stays near the old one`);
    }
    const got = signals.stops[i];
    assert.equal(got.junction.id, want.j, `stop ${i} junction`);
    assert.equal(got.phase, want.phase, `stop ${i} phase`);
    close(got.x, want.x, 1e-9, `stop ${i} x`);
    close(got.z, want.z, 1e-9, `stop ${i} z`);
    close(got.dx, want.dx, 1e-9, `stop ${i} dx`);
    close(got.dz, want.dz, 1e-9, `stop ${i} dz`);
    close(got.halfWidth, want.hw, 1e-9, `stop ${i} halfWidth`);
  });

  // 7. Era and area gates + forArea.
  const historical = new TrafficSignals('pointtupper', v, roads, terrain, true);
  const otherArea = new TrafficSignals('mabou', v, roads, terrain, false);
  assert.equal(historical.stops.length, 0);
  assert.equal(historical.heads.length, 0);
  assert.equal(historical.group.visible, false);
  assert.equal(otherArea.stops.length, 0);
  assert.equal(otherArea.heads.length, 0);
  assert.equal(otherArea.group.visible, false);
  assert.ok(TrafficSignals.forArea('pointtupper', v, roads, terrain, false));
  assert.equal(TrafficSignals.forArea('pointtupper', v, roads, terrain, true), null);
  assert.equal(TrafficSignals.forArea('mabou', v, roads, terrain, false), null);

  // 8. Before first update: every head's y is null and all drawn instances are hidden.
  assert.ok(signals.heads.length >= 14, 'heads list populated');
  assert.ok(signals.heads.every(h => h.y === null), 'head ground y is null until sampled');
  for (const child of signals.group.children) {
    if (!child.isInstancedMesh) continue;
    for (let i = 0; i < child.count; i++) {
      assert.equal(extractInstance(child, i, THREE), null, 'ungrounded instances start hidden');
    }
  }

  // 9. Half-second ground tick, GROUND_RANGE, clock freeze on dt=0, stopDistance clock match.
  const junctions = SIGNAL_JUNCTIONS.filter(j => j.area === 'pointtupper');
  const pittCam = near(junctions[0]);
  queries = 0;
  signals.update(0.01, pittCam);
  // Near reeves-pitt, only reeves-pitt + reeves-reynolds are within 800 m (<= 8 poles).
  assert.ok(queries > 0 && queries <= 8, `near reeves-pitt ground queries ${queries} must be in 1..8 (<= 1 per pole in GROUND_RANGE)`);
  for (const h of signals.heads) {
    const jid = headJunction(h).id;
    if (jid === 'reeves-trunk4' || jid === 'paint-tamarac-trunk4') {
      assert.equal(h.y, null, `${jid} beyond GROUND_RANGE must stay ungrounded`);
    }
  }
  const beforeNoSample = queries;
  for (let i = 0; i < 20; i++) signals.update(0.01, pittCam);
  assert.equal(queries, beforeNoSample, 'no ground samples between half-second ticks');
  // Clock check via stopDistance on stop 0 (phase 1, offset 0 -> red at t < 29, green at t = 30).
  const s0 = signals.stops[0];
  const carX = s0.x + s0.dx * 10, carZ = s0.z + s0.dz * 10;
  close(signals.stopDistance(carX, carZ, -s0.dx, -s0.dz), 10, 1e-6, 'stopDistance red at start');
  // Ground retries while game clock is paused (dt = 0, realDt = 0.6); clock stays frozen.
  signals.update(0, pittCam, 0.6);
  assert.ok(queries > beforeNoSample, 'ground retries while game clock is paused');
  close(signals.stopDistance(carX, carZ, -s0.dx, -s0.dz), 10, 1e-6, 'clock frozen when dt=0');
  // Negative dt does not rewind.
  signals.update(-5, pittCam, 0);
  close(signals.stopDistance(carX, carZ, -s0.dx, -s0.dz), 10, 1e-6, 'negative dt ignored');

  // Visit all 4 junctions so every pole/head takes its ground height (10).
  for (const j of junctions) {
    signals.update(0, near(j), 0.6);
    assert.equal(signals.group.visible, true, `${j.id}: drawn near the junction`);
  }
  assert.ok(signals.heads.every(h => h.y === 10), 'every head grounded after visiting all junctions');

  // 10. DRAW_RANGE cull (including clean boundary west of westernmost head/pole).
  const far = near(junctions[0]).add(new THREE.Vector3(DRAW_RANGE + 2000, 0, 0));
  signals.update(0, far, 0.6);
  assert.equal(signals.group.visible, false, 'no signal draws far from every junction');
  signals.update(0, pittCam, 0.6);
  assert.equal(signals.group.visible, true, 'signals return near a junction');
  const westMost = signals.heads.reduce((best, h) => h.x < best.x ? h : best, signals.heads[0]);
  for (const [extra, wantVisible, label] of [[-50, true, 'inside'], [50, false, 'outside']]) {
    const spot = new THREE.Vector3(westMost.x - (DRAW_RANGE + extra), 10, westMost.z);
    signals.update(0, spot, 0.6);
    assert.equal(signals.group.visible, wantVisible, `DRAW_RANGE cull ${label} boundary (west of westernmost head)`);
  }
  signals.update(0, pittCam, 0.6);

  // 11. Old two junctions (reeves-trunk4, paint-tamarac-trunk4) keep exact places, heights, sizes and poles.
  const housingsMesh = signals.group.children[1];
  assert.ok(housingsMesh && housingsMesh.isInstancedMesh, 'Rule 10: group.children[1] is housings InstancedMesh');
  assert.ok(signals.lamps.isInstancedMesh, 'Rule 10: lamps is one InstancedMesh');
  // A single GPU vertex buffer serves all the unit boxes. No shared poses
  // or paint, particularly when a fence breaks next to a traffic light.
  const cube = housingsMesh.geometry;
  const batches = [
    new YardProps([], terrain, true).group.getObjectByName('Yard props: boxes'),
    new HarbourLights('pointtupper', v, 1.5, false, -.2).group.getObjectByName('harbour box'),
    new PointTupperIndustry(v, 1.5, -.2, true, false, true).group.getObjectByName('pt-industry-boxes'),
  ];
  for (const batch of batches) {
    assert.ok(batch?.isInstancedMesh && batch.geometry === cube, 'all four systems share one unit box');
    assert.notEqual(batch.instanceMatrix, housingsMesh.instanceMatrix);
    assert.ok(batch.instanceColor && batch.material.vertexColors);
  }
  assert.equal(new Set(batches.map(b => b.instanceColor)).size, batches.length);
  assert.equal(new Set(batches.map(b => b.instanceMatrix)).size, batches.length);
  assert.ok(cube.getAttribute('color').array.every(channel => channel === 1), 'white vertices preserve instance colours');
  assert.equal(housingsMesh.material.vertexColors, false, 'the signal housing keeps its own paint');

  const oldKeptIndices = [];
  for (const want of PINNED_OLD_HEADS_KEPT) {
    const idx = signals.heads.findIndex(h => headJunction(h).id === want.j && dist2(h.x, h.z, want.x, want.z) < 0.05);
    assert.ok(idx >= 0, `old junction head kept at ${want.j} (${want.x.toFixed(2)}, ${want.z.toFixed(2)})`);
    oldKeptIndices.push({ idx, want });
    const h = signals.heads[idx];
    assert.equal(headPhase(h), want.phase, `old head ${want.j} phase unchanged`);
    const inst = extractInstance(housingsMesh, idx, THREE);
    assert.ok(inst, `old head ${idx} housing visible`);
    const f = { x: Math.sin(want.heading), z: Math.cos(want.heading) };
    close(inst.cx, want.x, 0.02, `old head ${idx} x`);
    close(inst.cz, want.z, 0.02, `old head ${idx} z`);
    close(inst.cy, 10 + 4.15, 0.02, `old head ${idx} centre height 4.15 m`);
    const ext = extentsAlongFrame(inst.verts, f);
    close(ext.width, 0.46, 0.01, `old head ${idx} housing width 0.46 m`);
    close(ext.height, 1.15, 0.01, `old head ${idx} housing height 1.15 m`);
    close(ext.depth, 0.24, 0.01, `old head ${idx} housing depth 0.24 m`);
    const stop = signals.stops[want.stopIdx];
    assert.ok((stop.x - inst.cx) * stop.dx + (stop.z - inst.cz) * stop.dz > 5, `old head ${idx}: stop line before head`);
  }

  console.log('PASS old behaviour (junctions, cycles, stopDistance, signalGap, 14 pinned stops, era/area gates, ground tick, DRAW_RANGE, old two junctions geometry)');

  // =========================================================================
  // PART B: New observed-signals feature (Rules 1 through 10)
  // =========================================================================

  const observed = JSON.parse(readFileSync('web/src/observed-signals.json', 'utf8'));

  // Build expected layout directly from web/src/observed-signals.json and bearings.
  const expectedPoles = [];
  const expectedArms = [];
  const expectedArmHeads = [];
  const expectedPoleHeads = [];
  const expectedPeds = [];
  const armsWithoutHead = [];

  for (const [jid, jdata] of Object.entries(observed.junctions)) {
    const jmeta = PINNED_JUNCTIONS.find(j => j.id === jid);
    assert.ok(jmeta, `observed junction ${jid} exists in SIGNAL_JUNCTIONS`);
    jdata.poles.forEach((p, poleIdx) => {
      const px = p.east - v[0], pz = v[1] - p.north;
      const poleRec = { jid, offset: jmeta.offset, poleIdx, x: px, z: pz, height: p.height, facing: jdata.facing, raw: p };
      expectedPoles.push(poleRec);
      if (p.arm) {
        const td = bearingDir(jdata.facing[p.arm.toward]);
        const endX = px + td.x * p.arm.length, endZ = pz + td.z * p.arm.length;
        expectedArms.push({ ...poleRec, toward: p.arm.toward, towardDir: td, length: p.arm.length, endX, endZ, head: p.arm.head ?? null });
        if (p.arm.head) {
          expectedArmHeads.push({
            jid, offset: jmeta.offset, poleIdx, poleX: px, poleZ: pz, poleHeight: p.height,
            dirName: p.arm.head, f: bearingDir(jdata.facing[p.arm.head]), phase: phaseOfDir(p.arm.head),
            endX, endZ,
          });
        } else {
          armsWithoutHead.push({ jid, poleIdx, endX, endZ });
        }
      }
      for (const dirName of p.heads) {
        expectedPoleHeads.push({
          jid, offset: jmeta.offset, poleIdx, poleX: px, poleZ: pz, poleHeight: p.height,
          dirName, f: bearingDir(jdata.facing[dirName]), phase: phaseOfDir(dirName),
        });
      }
      for (const dirName of p.pedestrians) {
        expectedPeds.push({
          jid, offset: jmeta.offset, poleIdx, poleX: px, poleZ: pz, poleHeight: p.height,
          dirName, f: bearingDir(jdata.facing[dirName]), phase: phaseOfDir(dirName),
        });
      }
    });
  }
  for (const old of PINNED_OLD_HEADS_KEPT) {
    expectedPoles.push({ jid: old.j, offset: old.offset, poleIdx: -1, x: old.x, z: old.z, height: 4.7, old: true });
  }

  // Sanity check counts derived from observed-signals.json + old two junctions.
  const TOTAL_VEHICLE_HEADS = expectedArmHeads.length + expectedPoleHeads.length + PINNED_OLD_HEADS_KEPT.length; // 5 + 20 + 7 = 32
  assert.equal(TOTAL_VEHICLE_HEADS, 32);
  assert.equal(expectedPoles.length, 15);
  assert.equal(expectedArms.length, 6);
  assert.equal(expectedArmHeads.length, 5);
  assert.equal(expectedPoleHeads.length, 20);
  assert.equal(expectedPeds.length, 16);
  assert.equal(armsWithoutHead.length, 1);

  // --- Rule 9: Budget, materials, shaders, lights, shadows, textures ---
  const meshes = [];
  signals.group.traverse(obj => {
    assert.ok(!obj.isLight, `Rule 9: no lights allowed in signal group (${obj.type})`);
    if (obj.isMesh) meshes.push(obj);
  });
  assert.ok(meshes.length === 5, `Rule 9: draw count ${meshes.length} must be 5, as before the real layout`);
  const totalTriangles = meshes.reduce((sum, m) => sum + meshTrianglesCount(m), 0);
  assert.ok(totalTriangles > 0 && totalTriangles <= 4500, `Rule 9: triangle count ${totalTriangles} must be <= 4500`);

  for (const m of meshes) {
    assert.ok(m.isInstancedMesh, `Rule 9: every mesh must be InstancedMesh`);
    assert.equal(m.castShadow, false, 'Rule 9: castShadow must be false');
    assert.equal(m.receiveShadow, false, 'Rule 9: receiveShadow must be false');
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      for (const key of TEXTURE_KEYS) {
        assert.ok(!mat[key], `Rule 9: no textures allowed (${key})`);
      }
      assert.equal(mat.side, THREE.FrontSide, 'Rule 9: a double-sided material adds a shader program');
      if (mat.isMeshLambertMaterial) {
        assert.equal(m.instanceColor, null, 'Rule 9: MeshLambertMaterial must not use instanceColor');
        assert.equal(mat.onBeforeCompile, THREE.Material.prototype.onBeforeCompile, 'Rule 9: no custom shader on MeshLambertMaterial');
      } else if (mat.isMeshBasicMaterial) {
        assert.equal(mat.toneMapped, false, 'Rule 9: MeshBasicMaterial must set toneMapped: false');
        assert.ok(m.instanceColor !== null, 'Rule 9: MeshBasicMaterial must use instanceColor');
      } else {
        assert.fail(`Rule 9: disallowed material type ${mat.type}`);
      }
    }
  }

  // Verify untoned() is actually applied to MeshBasicMaterial meshes when FINISH.mode is active.
  const prevFinishMode = FINISH.mode;
  try {
    FINISH.mode = 'on';
    const finishSignals = new TrafficSignals('pointtupper', v, roads, terrain, false);
    const finishMeshes = [];
    finishSignals.group.traverse(o => { if (o.isMesh) finishMeshes.push(o); });
    for (const m of finishMeshes) {
      const mat = m.material;
      if (mat.isMeshBasicMaterial) {
        assert.ok(mat.customProgramCacheKey().startsWith('untoned:'), 'Rule 9: MeshBasicMaterial must be wrapped with untoned()');
      } else if (mat.isMeshLambertMaterial) {
        assert.equal(mat.onBeforeCompile, THREE.Material.prototype.onBeforeCompile, 'Rule 9: MeshLambertMaterial must not have custom shader');
      }
    }
  } finally {
    FINISH.mode = prevFinishMode;
  }

  // --- Rule 9: Zero allocations / zero uploads on unchanged frames & per-pole ground query bound ---
  signals.update(0, pittCam, 0.6); // ensure settled at pitt
  {
    const versions = meshes.map(m => ({
      matV: m.instanceMatrix.version,
      colV: m.instanceColor ? m.instanceColor.version : null,
      geo: m.geometry,
      material: m.material,
    }));
    let matrixWrites = 0, colorWrites = 0;
    const origSetMatrix = meshes.map(m => m.setMatrixAt);
    const origSetColor = meshes.map(m => m.setColorAt);
    meshes.forEach((m, i) => {
      m.setMatrixAt = function (...args) { matrixWrites++; return origSetMatrix[i].apply(this, args); };
      m.setColorAt = function (...args) { colorWrites++; return origSetColor[i].apply(this, args); };
    });
    try {
      queries = 0;
      for (let i = 0; i < 30; i++) signals.update(0.001, pittCam, 0.001);
      assert.equal(queries, 0, 'Rule 9: no ground queries between ticks');
      assert.equal(matrixWrites, 0, 'Rule 9: no setMatrixAt when nothing changes');
      assert.equal(colorWrites, 0, 'Rule 9: no setColorAt when nothing changes');
      meshes.forEach((m, i) => {
        assert.equal(m.instanceMatrix.version, versions[i].matV, 'Rule 9: no matrix upload when nothing changes');
        assert.equal(m.instanceColor ? m.instanceColor.version : null, versions[i].colV, 'Rule 9: no color upload when nothing changes');
        assert.equal(m.geometry, versions[i].geo, 'Rule 9: geometry reference unchanged');
        assert.equal(m.material, versions[i].material, 'Rule 9: material reference unchanged');
      });
      // Ground tick fires with unchanged terrain height -> still no matrix uploads!
      signals.update(0, pittCam, 0.6);
      assert.equal(matrixWrites, 0, 'Rule 9: no matrix writes when ground height is unchanged');
      meshes.forEach((m, i) => assert.equal(m.instanceMatrix.version, versions[i].matV, 'Rule 9: no matrix upload when ground height is unchanged'));
    } finally {
      meshes.forEach((m, i) => { m.setMatrixAt = origSetMatrix[i]; m.setColorAt = origSetColor[i]; });
    }
  }
  // When a lamp changes colour, the change must reach the graphics card.
  {
    const colour = signals.lamps.instanceColor, before = Array.from(colour.array);
    let changes = 0;
    for (let i = 0; i < 90; i++) {
      const version = colour.version;
      signals.update(1, pittCam, 1);
      const changed = colour.array.some((v, n) => v !== before[n]);
      if (changed) { changes++; assert.ok(colour.version > version, 'Rule 9: a changed lamp colour must be uploaded'); }
      colour.array.forEach((v, n) => { before[n] = v; });
    }
    assert.ok(changes > 3, `Rule 9: lamps must change colour in 90 s (${changes})`);
  }
  // Single-sided parts must face the way their normals say, or the inside of a hood is not drawn.
  for (const { geometry: { attributes: { position, normal }, index }, material } of meshes) {
    if (!normal || material.side === THREE.DoubleSide) continue;
    const corner = (attribute, i) => new THREE.Vector3().fromBufferAttribute(attribute, index ? index.getX(i) : i);
    for (let i = 0; i < (index ?? position).count; i += 3) {
      const a = corner(position, i), face = corner(position, i + 1).sub(a).cross(corner(position, i + 2).sub(a));
      assert.ok(face.lengthSq() < 1e-14 || face.dot(corner(normal, i)) > 0, 'Rule 9: a triangle faces away from its normal');
    }
  }
  // Per-pole ground query bound at each junction.
  for (const [jIdx, maxPolesInRange] of [[0, 8], [1, 11], [2, 7], [3, 4]]) {
    queries = 0;
    signals.update(0, near(junctions[jIdx]), 0.6);
    assert.ok(queries > 0 && queries <= maxPolesInRange,
      `Rule 9: ground queries near ${junctions[jIdx].id} = ${queries}, must be <= ${maxPolesInRange} (1 per pole in 800 m)`);
  }

  // --- Rule 10: heads, lamps, group.children[1] contract ---
  assert.equal(signals.heads.length, TOTAL_VEHICLE_HEADS, `Rule 10: heads.length must be ${TOTAL_VEHICLE_HEADS}`);
  assert.ok(housingsMesh.count >= TOTAL_VEHICLE_HEADS, `Rule 10: group.children[1].count >= ${TOTAL_VEHICLE_HEADS}`);
  assert.equal(signals.lamps.count, TOTAL_VEHICLE_HEADS * 3, 'Rule 10: three lamps for each head');
  assert.ok(meshes.includes(signals.lamps), 'Rule 10: lamps is in group');
  assert.ok(isSignalYellow(housingsMesh.material.color, THREE),
    `Rule 7: housings material must be traffic signal yellow (got 0x${housingsMesh.material.color.getHex().toString(16)})`);

  // Verify no old heads remain at reeves-pitt or reeves-reynolds (Rule 1).
  for (const replaced of PINNED_OLD_HEADS_REPLACED) {
    for (let i = 0; i < signals.heads.length; i++) {
      const h = signals.heads[i];
      assert.ok(dist2(h.x, h.z, replaced.x, replaced.z) > 1.0,
        `Rule 1: old head at ${replaced.j} (${replaced.x.toFixed(1)}, ${replaced.z.toFixed(1)}) must be replaced`);
    }
  }

  // --- Extract EVERY active instance across all meshes in signals.group ---
  const vehicleHeadInstances = [];
  for (let i = 0; i < TOTAL_VEHICLE_HEADS; i++) {
    const h = signals.heads[i];
    assert.equal(typeof h.x, 'number', `Rule 10: heads[${i}].x number`);
    assert.equal(typeof h.z, 'number', `Rule 10: heads[${i}].z number`);
    assert.equal(typeof h.heading, 'number', `Rule 10: heads[${i}].heading number`);
    assert.ok(Number.isFinite(h.heading), `Rule 10: heads[${i}].heading finite`);
    assert.equal(h.y, 10, `Rule 10: heads[${i}].y grounded`);
    const j = headJunction(h), p = headPhase(h);
    assert.ok(j && typeof j.id === 'string' && typeof j.offset === 'number', `Rule 10: heads[${i}] has junction`);
    assert.ok(p === 0 || p === 1, `Rule 10: heads[${i}] has phase 0 or 1`);
    const inst = extractInstance(housingsMesh, i, THREE);
    assert.ok(inst, `Rule 10: group.children[1] instance ${i} visible`);
    assert.ok(dist2(inst.cx, inst.cz, h.x, h.z) < 0.05, `Rule 10: housing[${i}] aligns with heads[${i}] (x, z)`);
    const lampInsts = [0, 1, 2].map(l => {
      const li = extractInstance(signals.lamps, i * 3 + l, THREE);
      assert.ok(li, `Rule 10: lamps[${l}] instance ${i} visible`);
      return li;
    });
    vehicleHeadInstances.push({ i, h, j, p, inst, lampInsts });
  }

  const lampMeshSet = new Set([signals.lamps]);
  const poleInsts = [];
  const armInsts = [];
  const backPlateInsts = [];
  const pedHousingInsts = [];
  const pedSquareInsts = [];
  const visorInsts = [];

  for (const m of meshes) {
    if (lampMeshSet.has(m)) continue;
    const mat = m.material;
    const startIdx = m === housingsMesh ? TOTAL_VEHICLE_HEADS : 0;
    for (let idx = startIdx; idx < m.count; idx++) {
      const inst = extractInstance(m, idx, THREE);
      if (!inst) continue;
      if (mat.isMeshBasicMaterial) {
        pedSquareInsts.push(inst);
      } else if (isSignalYellow(mat.color, THREE)) {
        if (inst.extentY > 1.15 && inst.extentY < 1.55) {
          backPlateInsts.push(inst);
        } else if (inst.extentY > 0.30 && inst.extentY < 0.50) {
          pedHousingInsts.push(inst);
        } else {
          assert.fail(`unexpected yellow instance on mesh (extent ${inst.extentX.toFixed(2)}x${inst.extentY.toFixed(2)}x${inst.extentZ.toFixed(2)})`);
        }
      } else {
        const horizSpan = Math.hypot(inst.extentX, inst.extentZ);
        if (inst.extentY > 3.5 && horizSpan < 0.40) {
          poleInsts.push(inst);
        } else if (horizSpan > 2.0 && inst.extentY < 1.2) {
          armInsts.push(inst);
        } else {
          assert.ok(isDarkColor(mat.color, THREE), `Rule 8: visor material must be dark (got 0x${mat.color.getHex().toString(16)})`);
          visorInsts.push(inst);
        }
      }
    }
  }

  assert.equal(poleInsts.length, expectedPoles.length, `Rule 2: expected ${expectedPoles.length} poles, got ${poleInsts.length}`);
  assert.equal(armInsts.length, expectedArms.length, `Rule 3: expected ${expectedArms.length} arms, got ${armInsts.length}`);
  assert.equal(backPlateInsts.length, expectedArmHeads.length, `Rule 4: expected ${expectedArmHeads.length} back plates, got ${backPlateInsts.length}`);
  assert.equal(pedHousingInsts.length, expectedPeds.length, `Rule 6: expected ${expectedPeds.length} pedestrian housings, got ${pedHousingInsts.length}`);
  assert.equal(pedSquareInsts.length, expectedPeds.length, `Rule 6: expected ${expectedPeds.length} pedestrian lit squares, got ${pedSquareInsts.length}`);

  // --- Rule 2: Verify all 15 poles ---
  const usedPoles = new Set();
  const matchedPoleByKey = new Map();
  for (const ep of expectedPoles) {
    const matches = poleInsts.map((pi, k) => ({ pi, k, d: dist2(pi.cx, pi.cz, ep.x, ep.z) }))
      .filter(x => !usedPoles.has(x.k) && x.d < 0.15)
      .sort((a, b) => a.d - b.d);
    assert.ok(matches.length >= 1, `Rule 2: missing pole for ${ep.jid} #${ep.poleIdx} at (${ep.x.toFixed(2)}, ${ep.z.toFixed(2)})`);
    const { pi, k } = matches[0];
    usedPoles.add(k);
    if (!ep.old) matchedPoleByKey.set(`${ep.jid}:${ep.poleIdx}`, pi);
    close(pi.minY, 10, 0.03, `Rule 2: pole ${ep.jid}#${ep.poleIdx} foot on ground`);
    close(pi.maxY, 10 + ep.height, 0.03, `Rule 2: pole ${ep.jid}#${ep.poleIdx} top at ${ep.height} m`);
    const botVerts = pi.verts.filter(pt => pt.y <= pi.minY + 0.05);
    const topVerts = pi.verts.filter(pt => pt.y >= pi.maxY - 0.05);
    assert.ok(botVerts.length >= 4 && topVerts.length >= 4, 'pole has top and bottom rings');
    const botR = Math.max(...botVerts.map(pt => dist2(pt.x, pt.z, ep.x, ep.z)));
    const topR = Math.max(...topVerts.map(pt => dist2(pt.x, pt.z, ep.x, ep.z)));
    close(botR, 0.11, 0.012, `Rule 2: pole ${ep.jid}#${ep.poleIdx} foot radius 0.11 m`);
    close(topR, 0.075, 0.012, `Rule 2: pole ${ep.jid}#${ep.poleIdx} top radius 0.075 m`);
  }

  // --- Rule 3: Verify all 6 arms ---
  const usedArms = new Set();
  const matchedArmByKey = new Map();
  for (const ea of expectedArms) {
    const td = ea.towardDir, tr = rightOf(td);
    const midX = (ea.x + ea.endX) / 2, midZ = (ea.z + ea.endZ) / 2;
    const matches = armInsts.map((ai, k) => ({ ai, k, d: dist2(ai.cx, ai.cz, midX, midZ) }))
      .filter(x => !usedArms.has(x.k))
      .sort((a, b) => a.d - b.d);
    assert.ok(matches.length >= 1 && matches[0].d < 1.0,
      `Rule 3: missing arm for ${ea.jid}#${ea.poleIdx} toward ${ea.toward} (nearest arm dist ${matches[0]?.d.toFixed(2)} m — wrong direction?)`);
    const { ai, k } = matches[0];
    usedArms.add(k);
    matchedArmByKey.set(`${ea.jid}:${ea.poleIdx}`, ai);

    // Project arm vertices along expected horizontal direction `towardDir`.
    let minAlong = Infinity, maxAlong = -Infinity, maxPerp = 0;
    for (const pt of ai.verts) {
      const rx = pt.x - ea.x, rz = pt.z - ea.z;
      const along = rx * td.x + rz * td.z;
      const perp = Math.abs(rx * tr.x + rz * tr.z);
      if (along < minAlong) minAlong = along;
      if (along > maxAlong) maxAlong = along;
      if (perp > maxPerp) maxPerp = perp;
    }
    inRange(minAlong, -0.15, 0.15, `Rule 3: arm ${ea.jid}#${ea.poleIdx} starts at pole`);
    close(maxAlong, ea.length, 0.15, `Rule 3: arm ${ea.jid}#${ea.poleIdx} reaches ${ea.length} m along ${ea.toward}`);
    assert.ok(maxPerp <= 0.18, `Rule 3: arm ${ea.jid}#${ea.poleIdx} aligned with bearing ${ea.toward} (max perp ${maxPerp.toFixed(3)} m)`);

    const nearVerts = ai.verts.filter(pt => (pt.x - ea.x) * td.x + (pt.z - ea.z) * td.z <= minAlong + 0.10);
    const farVerts = ai.verts.filter(pt => (pt.x - ea.x) * td.x + (pt.z - ea.z) * td.z >= maxAlong - 0.10);
    const yStart = nearVerts.reduce((s, p) => s + p.y, 0) / nearVerts.length;
    const yEnd = farVerts.reduce((s, p) => s + p.y, 0) / farVerts.length;
    close(yStart, 10 + ea.height - 0.35, 0.08, `Rule 3: arm ${ea.jid}#${ea.poleIdx} starts 0.35 m below pole top`);
    inRange(yEnd - yStart, -0.02, 0.62, `Rule 3: arm ${ea.jid}#${ea.poleIdx} level or rising <= 0.6 m`);

    const startPt = { x: ea.x + td.x * minAlong, y: yStart, z: ea.z + td.z * minAlong };
    const endPt = { x: ea.x + td.x * maxAlong, y: yEnd, z: ea.z + td.z * maxAlong };
    const thick = measureArmThickness(ai, startPt, endPt);
    inRange(thick.min, 0.075, 0.145, `Rule 3: arm ${ea.jid}#${ea.poleIdx} min thickness (0.08..0.14 m)`);
    inRange(thick.max, 0.075, 0.145, `Rule 3: arm ${ea.jid}#${ea.poleIdx} max thickness (0.08..0.14 m)`);
  }

  // Verify no arm head / back plate on pole 1 of reeves-pitt (arm without head).
  for (const noHead of armsWithoutHead) {
    for (const vh of vehicleHeadInstances) {
      assert.ok(dist2(vh.inst.cx, vh.inst.cz, noHead.endX, noHead.endZ) > 0.5 || vh.inst.cy < 10 + 4.5,
        `Rule 4: ${noHead.jid}#${noHead.poleIdx} arm has no head in data, must not draw one`);
    }
    for (const bp of backPlateInsts) {
      assert.ok(dist2(bp.cx, bp.cz, noHead.endX, noHead.endZ) > 0.5,
        `Rule 4: ${noHead.jid}#${noHead.poleIdx} arm has no head, must not draw back plate`);
    }
  }

  // --- Match all 32 vehicle heads: 7 old + 5 arm + 20 pole ---
  const matchedVehicleHeadSet = new Set();
  const expectedByHeadIndex = new Array(TOTAL_VEHICLE_HEADS).fill(null);

  // Mark the 7 old kept heads.
  for (const { idx, want } of oldKeptIndices) {
    matchedVehicleHeadSet.add(idx);
    expectedByHeadIndex[idx] = {
      kind: 'old', jid: want.j, offset: want.offset, phase: want.phase,
      f: { x: Math.sin(want.heading), z: Math.cos(want.heading) },
      housingWidth: 0.46, housingHeight: 1.15, housingDepth: 0.24,
      poleKey: null,
    };
  }

  // Helper to check a vehicle head's housing, heading, and lamps (Rule 7).
  function verifyVehicleHeadLamps(vh, exp, label) {
    const f = exp.f, r = rightOf(f);
    assert.equal(vh.j.id, exp.jid, `${label}: junction id`);
    assert.equal(vh.p, exp.phase, `${label}: phase (W/E=0, N/S=1)`);
    // Rule 10 heading aligns with (fx, fz).
    const hDot = Math.sin(vh.h.heading) * f.x + Math.cos(vh.h.heading) * f.z;
    assert.ok(hDot > 0.998, `${label}: heads[${vh.i}].heading matches facing direction (dot=${hDot.toFixed(4)})`);

    const hExt = extentsAlongFrame(vh.inst.verts, f);
    close(hExt.width, exp.housingWidth, 0.015, `${label}: housing width`);
    close(hExt.height, exp.housingHeight, 0.015, `${label}: housing height`);
    close(hExt.depth, exp.housingDepth, 0.015, `${label}: housing depth`);

    const housingCenterF = vh.inst.cx * f.x + vh.inst.cz * f.z;
    const housingCenterR = vh.inst.cx * r.x + vh.inst.cz * r.z;
    const frontF = housingCenterF + exp.housingDepth / 2;

    const ys = [];
    for (let l = 0; l < 3; l++) {
      const li = vh.lampInsts[l];
      ys.push(li.cy);
      const lF = li.cx * f.x + li.cz * f.z;
      const lR = li.cx * r.x + li.cz * r.z;
      const offFront = lF - frontF;
      inRange(offFront, 0.004, 0.031, `${label}: lamp[${l}] sits 0.005..0.03 m off housing front (not inside or on back)`);
      assert.ok(Math.abs(lR - housingCenterR) <= 0.025, `${label}: lamp[${l}] laterally centred on housing`);
      assert.ok(li.cy > hExt.minY + 0.04 && li.cy < hExt.maxY - 0.04, `${label}: lamp[${l}] within housing height`);
      const lExt = extentsAlongFrame(li.verts, f);
      inRange(lExt.width, 0.12, 0.34, `${label}: lamp[${l}] diameter reasonable`);
      assert.ok(lExt.depth < 0.04, `${label}: lamp[${l}] faces flat toward bearing`);
      const n = avgFaceNormal(li.tris);
      const nDot = n.x * f.x + n.z * f.z;
      if (li.mesh.material.side === THREE.DoubleSide) {
        assert.ok(Math.abs(nDot) > 0.998, `${label}: lamp[${l}] normal aligned with bearing`);
      } else {
        assert.ok(nDot > 0.998, `${label}: lamp[${l}] front face points along bearing (dot=${nDot.toFixed(4)})`);
      }
      // Lamp not inside any pole!
      for (const ep of expectedPoles) {
        if (li.cy <= 10 + ep.height) {
          const rp = poleRadiusAt(li.cy, 10, ep.height);
          assert.ok(dist2(li.cx, li.cz, ep.x, ep.z) > rp + 0.01, `${label}: lamp[${l}] must not be inside a pole`);
        }
      }
    }
    // Red at top, amber middle, green bottom.
    assert.ok(ys[0] > ys[1] + 0.18 && ys[1] > ys[2] + 0.18,
      `${label}: lamps ordered red > amber > green (got ${ys.map(y => y.toFixed(2)).join(', ')})`);
    return { centerF: housingCenterF, depth: exp.housingDepth, width: exp.housingWidth, height: exp.housingHeight };
  }

  // --- Rule 4: Verify all 5 arm heads + back plates ---
  const usedBackPlates = new Set();
  const matchedBackPlateByHeadIdx = new Map();
  for (const eah of expectedArmHeads) {
    const label = `arm head ${eah.jid}#${eah.poleIdx}(${eah.dirName})`;
    const cands = vehicleHeadInstances
      .filter(vh => !matchedVehicleHeadSet.has(vh.i) && vh.j.id === eah.jid && dist2(vh.inst.cx, vh.inst.cz, eah.endX, eah.endZ) <= 0.12 && Math.abs(vh.inst.cy - (10 + 5.7)) <= 0.15)
      .sort((a, b) => dist2(a.inst.cx, a.inst.cz, eah.endX, eah.endZ) - dist2(b.inst.cx, b.inst.cz, eah.endX, eah.endZ));
    assert.ok(cands.length >= 1, `Rule 4: missing ${label} at arm end (${eah.endX.toFixed(2)}, ${eah.endZ.toFixed(2)}, y=15.7)`);
    const vh = cands[0];
    matchedVehicleHeadSet.add(vh.i);
    const exp = {
      kind: 'arm', jid: eah.jid, offset: eah.offset, phase: eah.phase, f: eah.f,
      housingWidth: 0.36, housingHeight: 1.05, housingDepth: 0.22,
      poleKey: `${eah.jid}:${eah.poleIdx}`,
    };
    expectedByHeadIndex[vh.i] = exp;
    assert.ok(dist2(vh.inst.cx, vh.inst.cz, eah.endX, eah.endZ) <= 0.105, `Rule 4: ${label} within 0.1 m of arm end in plan`);
    close(vh.inst.cy, 10 + 5.7, 0.03, `Rule 4: ${label} centre 5.7 m above pole ground`);
    const hInfo = verifyVehicleHeadLamps(vh, exp, label);

    // Match yellow back plate (0.70 wide, 1.35 high, <= 0.06 thick, behind lamps).
    const bpCands = backPlateInsts.map((bp, k) => ({ bp, k, d: dist2(bp.cx, bp.cz, vh.inst.cx, vh.inst.cz) }))
      .filter(x => !usedBackPlates.has(x.k) && x.d < 0.30)
      .sort((a, b) => a.d - b.d);
    assert.ok(bpCands.length >= 1, `Rule 4: missing yellow back plate on ${label}`);
    const { bp, k } = bpCands[0];
    usedBackPlates.add(k);
    matchedBackPlateByHeadIdx.set(vh.i, bp);
    const bpExt = extentsAlongFrame(bp.verts, eah.f);
    close(bpExt.width, 0.70, 0.02, `Rule 4: ${label} back plate width 0.70 m`);
    close(bpExt.height, 1.35, 0.02, `Rule 4: ${label} back plate height 1.35 m`);
    inRange(bpExt.depth, 0.0, 0.062, `Rule 4: ${label} back plate thickness <= 0.06 m`);
    close(bp.cy, vh.inst.cy, 0.05, `Rule 4: ${label} back plate vertically centred`);
    const r = rightOf(eah.f);
    close(bp.cx * r.x + bp.cz * r.z, vh.inst.cx * r.x + vh.inst.cz * r.z, 0.05, `Rule 4: ${label} back plate laterally centred`);
    const minLampF = Math.min(...vh.lampInsts.map(li => li.cx * eah.f.x + li.cz * eah.f.z));
    assert.ok(bpExt.maxF <= minLampF - 0.001, `Rule 4: ${label} back plate must sit behind lamps`);
    assert.ok(bpExt.minF >= hInfo.centerF - 0.20, `Rule 4: ${label} back plate attached to housing`);
  }

  // --- Rule 5: Verify all 20 pole heads & non-overlap / back-to-back / pole-clear ---
  const poleHeadsByPole = new Map();
  for (const eph of expectedPoleHeads) {
    const key = `${eph.jid}:${eph.poleIdx}`;
    const label = `pole head ${key}(${eph.dirName})`;
    const cands = vehicleHeadInstances.filter(vh => {
      if (matchedVehicleHeadSet.has(vh.i) || vh.j.id !== eph.jid) return false;
      if (dist2(vh.inst.cx, vh.inst.cz, eph.poleX, eph.poleZ) > 0.60) return false;
      // Match by actual lamp-from-housing facing direction so a swapped/reversed head is caught cleanly.
      const l = vh.lampInsts[1];
      const lx = l.cx - vh.inst.cx, lz = l.cz - vh.inst.cz;
      const llen = Math.hypot(lx, lz);
      if (llen < 1e-4) return false;
      return (lx * eph.f.x + lz * eph.f.z) / llen > 0.95;
    });
    assert.equal(cands.length, 1, `Rule 5: expected 1 ${label} looking along ${eph.dirName} near pole (${eph.poleX.toFixed(2)}, ${eph.poleZ.toFixed(2)}), found ${cands.length}`);
    const vh = cands[0];
    matchedVehicleHeadSet.add(vh.i);
    const exp = {
      kind: 'pole', jid: eph.jid, offset: eph.offset, phase: eph.phase, f: eph.f,
      dirName: eph.dirName, poleX: eph.poleX, poleZ: eph.poleZ, poleHeight: eph.poleHeight,
      housingWidth: 0.36, housingHeight: 1.05, housingDepth: 0.22,
      poleKey: key,
    };
    expectedByHeadIndex[vh.i] = exp;
    close(vh.inst.cy, 10 + 3.5, 0.03, `Rule 5: ${label} centre 3.5 m above ground`);
    verifyVehicleHeadLamps(vh, exp, label);

    // Clear of pole cylinder and lamps never look into pole.
    const rp = poleRadiusAt(10 + 3.5, 10, eph.poleHeight);
    const dPole = obbDistToPoint2D({ x: vh.inst.cx, z: vh.inst.cz }, eph.f, 0.18, 0.11, eph.poleX, eph.poleZ);
    assert.ok(dPole >= rp - 0.015, `Rule 5: ${label} housing overlaps pole (clearance ${dPole.toFixed(3)} m < ${rp.toFixed(3)} m)`);
    for (let l = 0; l < 3; l++) {
      const li = vh.lampInsts[l];
      assert.equal(rayHitsPoleCylinder({ x: li.cx, z: li.cz }, eph.f, eph.poleX, eph.poleZ, poleRadiusAt(li.cy, 10, eph.poleHeight)), false,
        `Rule 5: ${label} lamp[${l}] looks into the pole`);
    }

    const list = poleHeadsByPole.get(key) ?? [];
    list.push({ eph, vh });
    poleHeadsByPole.set(key, list);
  }
  assert.equal(matchedVehicleHeadSet.size, TOTAL_VEHICLE_HEADS, 'all 32 vehicle heads accounted for');

  // Check per-pole layout rules (Rule 5): side offsets, non-overlap, W/E back-to-back, N/S opposite sides.
  for (const [key, list] of poleHeadsByPole) {
    const byDir = new Map(list.map(x => [x.eph.dirName, x]));
    const { poleX, poleZ } = list[0].eph;
    const offsetOf = item => ({ x: item.vh.inst.cx - poleX, z: item.vh.inst.cz - poleZ });
    const unitOf = v => { const l = Math.hypot(v.x, v.z); return { x: v.x / l, z: v.z / l }; };

    const hasWE = byDir.has('W') && byDir.has('E');
    if (!hasWE) {
      // Only N and S heads: each 0.30 m from pole, to one side of looking direction, one on each side.
      const nItem = byDir.get('N'), sItem = byDir.get('S');
      assert.ok(nItem && sItem, `Rule 5: pole ${key} has N and S`);
      for (const item of [nItem, sItem]) {
        const off = offsetOf(item);
        const rDist = Math.hypot(off.x, off.z);
        inRange(rDist, 0.265, 0.335, `Rule 5: pole ${key} (${item.eph.dirName}) stands 0.30 m from pole`);
        const uOff = unitOf(off);
        assert.ok(Math.abs(uOff.x * item.eph.f.x + uOff.z * item.eph.f.z) < 0.25,
          `Rule 5: pole ${key} (${item.eph.dirName}) stands to one side of the direction it looks`);
      }
      const uN = unitOf(offsetOf(nItem)), uS = unitOf(offsetOf(sItem));
      assert.ok(uN.x * uS.x + uN.z * uS.z < -0.7, `Rule 5: pole ${key} N and S stand on opposite sides of the pole`);
      const ov = obbOverlap2D(
        { x: nItem.vh.inst.cx, z: nItem.vh.inst.cz }, nItem.eph.f, 0.18, 0.11,
        { x: sItem.vh.inst.cx, z: sItem.vh.inst.cz }, sItem.eph.f, 0.18, 0.11,
      );
      assert.ok(ov <= 0.002, `Rule 5: pole ${key} N and S housings overlap by ${ov.toFixed(3)} m`);
    } else {
      // Pole has W, E and one of N or S.
      const wItem = byDir.get('W'), eItem = byDir.get('E');
      const nsItem = byDir.get('N') ?? byDir.get('S');
      assert.ok(wItem && eItem && nsItem, `Rule 5: pole ${key} has W, E and N/S`);
      const offW = offsetOf(wItem), offE = offsetOf(eItem), offNS = offsetOf(nsItem);
      inRange(Math.hypot(offNS.x, offNS.z), 0.265, 0.335, `Rule 5: pole ${key} (${nsItem.eph.dirName}) 0.30 m from pole`);
      inRange(Math.hypot(offW.x, offW.z), 0.255, 0.38, `Rule 5: pole ${key} (W) near 0.30 m from pole`);
      inRange(Math.hypot(offE.x, offE.z), 0.255, 0.38, `Rule 5: pole ${key} (E) near 0.30 m from pole`);

      // W and E stand back to back with backs touching or at most 0.1 m apart.
      const cW = { x: wItem.vh.inst.cx, z: wItem.vh.inst.cz }, fW = wItem.eph.f;
      const cE = { x: eItem.vh.inst.cx, z: eItem.vh.inst.cz }, fE = eItem.eph.f;
      const bW = { x: cW.x - fW.x * 0.11, z: cW.z - fW.z * 0.11 };
      const bE = { x: cE.x - fE.x * 0.11, z: cE.z - fE.z * 0.11 };
      const dxCE = cE.x - cW.x, dzCE = cE.z - cW.z;
      assert.ok(dxCE * fE.x + dzCE * fE.z > 0.10 && (-dxCE) * fW.x + (-dzCE) * fW.z > 0.10,
        `Rule 5: pole ${key} W and E must stand back to back (not stacked or face to face)`);
      assert.ok(Math.hypot(dxCE, dzCE) >= 0.19, `Rule 5: pole ${key} W and E housings must not be stacked on top of each other`);
      const backDist = dist2(bW.x, bW.z, bE.x, bE.z);
      assert.ok(backDist <= 0.11, `Rule 5: pole ${key} W and E backs must touch or be <= 0.1 m apart (got ${backDist.toFixed(3)} m)`);
      const axisEW = unitOf({ x: fE.x - fW.x, z: fE.z - fW.z });
      const signedBackGap = (bE.x - bW.x) * axisEW.x + (bE.z - bW.z) * axisEW.z;
      assert.ok(signedBackGap >= -0.02 && signedBackGap <= 0.11,
        `Rule 5: pole ${key} W and E backs signed gap ${signedBackGap.toFixed(3)} m out of [0, 0.1]`);

      // N/S head on the opposite side of the pole from W/E, and zero overlap with W or E.
      const weMid = { x: (offW.x + offE.x) / 2, z: (offW.z + offE.z) / 2 };
      const uWE = unitOf(weMid), uNS = unitOf(offNS);
      assert.ok(uWE.x * uNS.x + uWE.z * uNS.z < -0.5,
        `Rule 5: pole ${key} N/S head and W/E heads must stand on opposite sides of the pole`);
      for (const other of [wItem, eItem]) {
        const ov = obbOverlap2D(
          { x: nsItem.vh.inst.cx, z: nsItem.vh.inst.cz }, nsItem.eph.f, 0.18, 0.11,
          { x: other.vh.inst.cx, z: other.vh.inst.cz }, other.eph.f, 0.18, 0.11,
        );
        assert.ok(ov <= 0.002, `Rule 5: pole ${key} ${nsItem.eph.dirName} overlaps ${other.eph.dirName} by ${ov.toFixed(3)} m`);
      }
    }
  }

  // --- Rule 6: Verify all 16 pedestrian heads + lit squares ---
  const pedRecords = [];
  const usedPedBoxes = new Set();
  const usedPedSquares = new Set();
  const pedsByPole = new Map();

  for (const ep of expectedPeds) {
    const key = `${ep.jid}:${ep.poleIdx}`;
    const label = `pedestrian ${key}(${ep.dirName})`;
    // Find the (pedBox, pedSquare) pair near this pole whose square sits on the +f side of the box.
    const matches = [];
    for (let bi = 0; bi < pedHousingInsts.length; bi++) {
      if (usedPedBoxes.has(bi)) continue;
      const box = pedHousingInsts[bi];
      if (dist2(box.cx, box.cz, ep.poleX, ep.poleZ) > 0.60) continue;
      for (let si = 0; si < pedSquareInsts.length; si++) {
        if (usedPedSquares.has(si)) continue;
        const sq = pedSquareInsts[si];
        if (dist2(sq.cx, sq.cz, box.cx, box.cz) > 0.25) continue;
        const lx = sq.cx - box.cx, lz = sq.cz - box.cz;
        const llen = Math.hypot(lx, lz);
        if (llen < 0.05) continue;
        const dot = (lx * ep.f.x + lz * ep.f.z) / llen;
        if (dot > 0.95) matches.push({ bi, si, box, sq, dot });
      }
    }
    assert.equal(matches.length, 1, `Rule 6: expected 1 ${label} looking along ${ep.dirName}, found ${matches.length}`);
    const { bi, si, box, sq } = matches[0];
    usedPedBoxes.add(bi);
    usedPedSquares.add(si);

    close(box.cy, 10 + 2.6, 0.03, `Rule 6: ${label} centre 2.6 m above ground`);
    inRange(dist2(box.cx, box.cz, ep.poleX, ep.poleZ), 0.265, 0.335, `Rule 6: ${label} 0.30 m from pole axis`);
    const bExt = extentsAlongFrame(box.verts, ep.f);
    close(bExt.width, 0.40, 0.015, `Rule 6: ${label} box width 0.40 m`);
    close(bExt.height, 0.40, 0.015, `Rule 6: ${label} box height 0.40 m`);
    close(bExt.depth, 0.20, 0.015, `Rule 6: ${label} box depth 0.20 m`);
    const rp = poleRadiusAt(10 + 2.6, 10, ep.poleHeight);
    assert.ok(obbDistToPoint2D({ x: box.cx, z: box.cz }, ep.f, 0.20, 0.10, ep.poleX, ep.poleZ) >= rp - 0.015,
      `Rule 6: ${label} box overlaps pole`);

    // Lit square checks.
    const r = rightOf(ep.f);
    const sqExt = extentsAlongFrame(sq.verts, ep.f);
    inRange(sqExt.width, 0.235, 0.305, `Rule 6: ${label} square width 0.24..0.30 m`);
    inRange(sqExt.height, 0.235, 0.305, `Rule 6: ${label} square height 0.24..0.30 m`);
    assert.ok(Math.abs(sqExt.width - sqExt.height) <= 0.012, `Rule 6: ${label} lit face must be square`);
    close(sq.cy, box.cy, 0.025, `Rule 6: ${label} square vertically centred`);
    close(sq.cx * r.x + sq.cz * r.z, box.cx * r.x + box.cz * r.z, 0.025, `Rule 6: ${label} square laterally centred`);
    const sqOffFront = (sq.cx - box.cx) * ep.f.x + (sq.cz - box.cz) * ep.f.z - 0.10;
    inRange(sqOffFront, 0.001, 0.035, `Rule 6: ${label} square sits on front of box`);
    const n = avgFaceNormal(sq.tris);
    const nDot = n.x * ep.f.x + n.z * ep.f.z;
    if (sq.mesh.material.side === THREE.DoubleSide) {
      assert.ok(Math.abs(nDot) > 0.998, `Rule 6: ${label} square normal aligned with bearing`);
    } else {
      assert.ok(nDot > 0.998, `Rule 6: ${label} square front face points along bearing`);
    }
    assert.equal(rayHitsPoleCylinder({ x: sq.cx, z: sq.cz }, ep.f, ep.poleX, ep.poleZ, rp), false,
      `Rule 6: ${label} square looks into the pole`);

    pedRecords.push({ ep, box, sq });
    const plist = pedsByPole.get(key) ?? [];
    plist.push({ ep, box });
    pedsByPole.set(key, plist);
  }

  // Pedestrian housings on the same pole must not overlap each other (Rule 6).
  for (const [key, plist] of pedsByPole) {
    for (let a = 0; a < plist.length; a++) {
      for (let b = a + 1; b < plist.length; b++) {
        const ov = obbOverlap2D(
          { x: plist[a].box.cx, z: plist[a].box.cz }, plist[a].ep.f, 0.20, 0.10,
          { x: plist[b].box.cx, z: plist[b].box.cz }, plist[b].ep.f, 0.20, 0.10,
        );
        assert.ok(ov <= 0.002, `Rule 6: pedestrian housings on pole ${key} overlap by ${ov.toFixed(3)} m`);
      }
    }
  }

  // --- Rule 8: Visors on all 75 new-junction lamps + 30 m driver-height visibility ---
  const allVisorTris = visorInsts.flatMap(vi => vi.tris);
  for (const vh of vehicleHeadInstances) {
    const exp = expectedByHeadIndex[vh.i];
    const f = exp.f;
    const hInfo = {
      centerF: vh.inst.cx * f.x + vh.inst.cz * f.z,
      depth: exp.housingDepth,
    };
    // Gather self-blockers for this head: its own housing, its back plate (if arm), its pole, its arm, and sibling heads on its pole.
    const localBlockers = [...vh.inst.tris];
    if (matchedBackPlateByHeadIdx.has(vh.i)) localBlockers.push(...matchedBackPlateByHeadIdx.get(vh.i).tris);
    if (exp.poleKey) {
      const pInst = matchedPoleByKey.get(exp.poleKey);
      if (pInst) localBlockers.push(...pInst.tris);
      const aInst = matchedArmByKey.get(exp.poleKey);
      if (aInst) localBlockers.push(...aInst.tris);
      const siblings = poleHeadsByPole.get(exp.poleKey) ?? [];
      for (const sib of siblings) {
        if (sib.vh.i !== vh.i) localBlockers.push(...sib.vh.inst.tris);
      }
    }
    for (let l = 0; l < 3; l++) {
      const li = vh.lampInsts[l];
      const lampPos = { x: li.cx, y: li.cy, z: li.cz };
      // Visor triangles around this specific lamp (adjacent lamps are ~0.30-0.35 m apart vertically).
      const localVisorTris = allVisorTris.filter(tri => {
        const tx = (tri[0].x + tri[1].x + tri[2].x) / 3;
        const ty = (tri[0].y + tri[1].y + tri[2].y) / 3;
        const tz = (tri[0].z + tri[1].z + tri[2].z) / 3;
        return dist2(tx, tz, lampPos.x, lampPos.z) <= 0.45 && Math.abs(ty - lampPos.y) <= 0.175;
      });
      const label = `${exp.jid} ${exp.kind} head[${vh.i}] lamp[${l}]`;
      if (exp.kind !== 'old') {
        checkLampVisor(lampPos, hInfo, f, 10, localVisorTris, localBlockers, label);
      } else if (localVisorTris.length > 0) {
        // Old junctions may have visors too; if present, they still must not hide the lamp.
        checkLampVisor(lampPos, hInfo, f, 10, localVisorTris, localBlockers, label);
      }
    }
  }

  // --- Rules 6 & 7: Full 54-second cycle phase & colour check for ALL 32 vehicle heads & ALL 16 pedestrians ---
  const cycleSignals = new TrafficSignals('pointtupper', v, roads, terrain, false);
  for (const j of junctions) cycleSignals.update(0, near(j), 0.6);
  // Match cycleSignals heads & ped squares using the same geometry rules.
  const cycleHousings = cycleSignals.group.children[1];
  const cycleVehiclePhases = [];
  for (let i = 0; i < TOTAL_VEHICLE_HEADS; i++) {
    const inst = extractInstance(cycleHousings, i, THREE);
    const match = vehicleHeadInstances.find(vh => dist2(vh.inst.cx, vh.inst.cz, inst.cx, inst.cz) < 0.05 && Math.abs(vh.inst.cy - inst.cy) < 0.05);
    assert.ok(match, `cycle check: head ${i} matched`);
    const exp = expectedByHeadIndex[match.i];
    cycleVehiclePhases.push({ i, offset: exp.offset, phase: exp.phase, jid: exp.jid, seen: new Set() });
  }
  const cyclePedMeshes = [];
  const cycleLampSet = new Set([cycleSignals.lamps]);
  cycleSignals.group.traverse(o => {
    if (o.isInstancedMesh && !cycleLampSet.has(o) && o.material.isMeshBasicMaterial) cyclePedMeshes.push(o);
  });
  const cyclePedInstances = [];
  for (const pm of cyclePedMeshes) {
    for (let idx = 0; idx < pm.count; idx++) {
      const inst = extractInstance(pm, idx, THREE);
      if (!inst) continue;
      const match = pedRecords.find(pr => dist2(pr.sq.cx, pr.sq.cz, inst.cx, inst.cz) < 0.05 && Math.abs(pr.sq.cy - inst.cy) < 0.05);
      assert.ok(match, `cycle check: pedestrian square ${idx} matched`);
      cyclePedInstances.push({ mesh: pm, idx, offset: match.ep.offset, phase: match.ep.phase, jid: match.ep.jid, dir: match.ep.dirName, seen: new Set() });
    }
  }
  assert.equal(cyclePedInstances.length, expectedPeds.length);

  const tmpColor = new THREE.Color();
  const lampChecks = [isLitRed, isLitAmber, isLitGreen];
  const lampNames = ['red', 'amber', 'green'];
  for (let step = 0; step < 54; step++) {
    if (step > 0) cycleSignals.update(1, pittCam, 0);
    const t = step;
    for (const cv of cycleVehiclePhases) {
      const want = signalLamp(t, cv.offset, cv.phase);
      cv.seen.add(want);
      for (let l = 0; l < 3; l++) {
        cycleSignals.lamps.getColorAt(cv.i * 3 + l, tmpColor);
        if (lampNames[l] === want) {
          assert.ok(lampChecks[l](tmpColor, THREE),
            `Rule 7: head ${cv.i} (${cv.jid} p${cv.phase}) at t=${t}s lamp ${lampNames[l]} should be lit (got 0x${tmpColor.getHex().toString(16)})`);
        } else {
          assert.ok(isDarkOffLamp(tmpColor, THREE),
            `Rule 7: head ${cv.i} (${cv.jid} p${cv.phase}) at t=${t}s lamp ${lampNames[l]} should be dark off (got 0x${tmpColor.getHex().toString(16)})`);
        }
      }
    }
    for (const cp of cyclePedInstances) {
      const vehWant = signalLamp(t, cp.offset, cp.phase);
      const wantWhite = vehWant === 'green';
      cp.mesh.getColorAt(cp.idx, tmpColor);
      if (wantWhite) {
        assert.ok(isPedWhite(tmpColor, THREE),
          `Rule 6: ped ${cp.jid}(${cp.dir} p${cp.phase}) at t=${t}s should be white while vehicle is green (got 0x${tmpColor.getHex().toString(16)})`);
        cp.seen.add('white');
      } else {
        assert.ok(isPedOrange(tmpColor, THREE),
          `Rule 6: ped ${cp.jid}(${cp.dir} p${cp.phase}) at t=${t}s should be orange 0xff7a20 while vehicle is ${vehWant} (got 0x${tmpColor.getHex().toString(16)})`);
        cp.seen.add('orange');
      }
    }
  }
  for (const cv of cycleVehiclePhases) assert.equal(cv.seen.size, 3, `head ${cv.i} showed red, amber and green`);
  for (const cp of cyclePedInstances) assert.equal(cp.seen.size, 2, `ped ${cp.jid}(${cp.dir}) showed white and orange`);

  // --- Rule 1: Road-match gating (drawn only when >= 1 approach matched a baked road) ---
  {
    const noPittRoads = {
      nearest(x, z, range, pred) {
        if (dist2(x, z, junctions[0].east - v[0], v[1] - junctions[0].north) < 60) return null;
        return roads.nearest(x, z, range, pred);
      },
    };
    const sNoPitt = new TrafficSignals('pointtupper', v, noPittRoads, terrain, false);
    assert.equal(sNoPitt.stops.length, 11, 'Rule 1: unmatched reeves-pitt has 0 stops');
    assert.equal(sNoPitt.heads.length, TOTAL_VEHICLE_HEADS - 13, 'Rule 1: unmatched reeves-pitt draws 0 vehicle heads');
    assert.ok(sNoPitt.heads.every(h => headJunction(h).id !== 'reeves-pitt'), 'Rule 1: no reeves-pitt heads when unmatched');

    const onePittOnlyRoads = {
      nearest(x, z, range, pred) {
        const hit = roads.nearest(x, z, range, pred);
        if (!hit) return null;
        if (dist2(x, z, junctions[1].east - v[0], v[1] - junctions[1].north) < 60) return null; // omit reeves-reynolds
        if (dist2(x, z, junctions[0].east - v[0], v[1] - junctions[0].north) < 60 && hit.road.name !== 'Reeves Street') return null; // keep only the street itself at reeves-pitt
        return hit;
      },
    };
    const sOnePitt = new TrafficSignals('pointtupper', v, onePittOnlyRoads, terrain, false);
    assert.equal(sOnePitt.heads.filter(h => headJunction(h).id === 'reeves-pitt').length, 13,
      'Rule 1: reeves-pitt draws all 13 observed heads when only the street itself matches');
    assert.equal(sOnePitt.heads.filter(h => headJunction(h).id === 'reeves-reynolds').length, 0,
      'Rule 1: reeves-reynolds draws 0 heads when 0 approaches match');

    const emptyRoads = { nearest: () => null };
    assert.equal(TrafficSignals.forArea('pointtupper', v, emptyRoads, terrain, false), null,
      'Rule 1: forArea returns null when no approaches match');
  }

  // --- Rule 4 & dynamic ground: sloped terrain (arm head 5.7 m above ground AT THE POLE) & ground refinement ---
  {
    let baseOffset = null;
    const slopeHeight = (x, z) => baseOffset === null ? null : baseOffset + 0.1 * x + 0.05 * z;
    const slopeTerrain = { cartRoads: false, heightAt: (x, z) => slopeHeight(x, z) };
    const slopeSignals = new TrafficSignals('pointtupper', v, roads, slopeTerrain, false);
    // While terrain returns null, heads stay ungrounded and hidden.
    slopeSignals.update(0, pittCam, 0.6);
    assert.ok(slopeSignals.heads.every(h => h.y === null), 'heads stay null while terrain returns null');
    // Ground loads at baseOffset = 10.
    baseOffset = 10;
    for (const j of junctions) slopeSignals.update(0, near(j), 0.6);
    const slopeHousings = slopeSignals.group.children[1];
    for (const eah of expectedArmHeads) {
      const wantY = slopeHeight(eah.poleX, eah.poleZ) + 5.7;
      const tipY = slopeHeight(eah.endX, eah.endZ) + 5.7;
      if (eah.jid === 'reeves-pitt') assert.ok(Math.abs(tipY - wantY) > 0.1, 'the slope must tell the pole from the arm tip');
      const idx = slopeSignals.heads.findIndex((h, i) => {
        if (headJunction(h).id !== eah.jid) return false;
        const inst = extractInstance(slopeHousings, i, THREE);
        return inst && dist2(inst.cx, inst.cz, eah.endX, eah.endZ) <= 0.12 && inst.cy > slopeHeight(eah.poleX, eah.poleZ) + 4.8;
      });
      assert.ok(idx >= 0, `slope check: arm head ${eah.jid}#${eah.poleIdx} found`);
      const inst = extractInstance(slopeHousings, idx, THREE);
      close(inst.cy, wantY, 0.03, `Rule 4: arm head ${eah.jid}#${eah.poleIdx} must use ground at pole (${wantY.toFixed(2)}), not arm tip (${tipY.toFixed(2)})`);
    }
    // Terrain refines (+2.5 m) -> heads move up by 2.5 m on next ground tick!
    baseOffset = 12.5;
    slopeSignals.update(0, pittCam, 0.6);
    const eah0 = expectedArmHeads[0];
    const idx0 = slopeSignals.heads.findIndex((h, i) => {
      if (headJunction(h).id !== eah0.jid) return false;
      const inst = extractInstance(slopeHousings, i, THREE);
      return inst && dist2(inst.cx, inst.cz, eah0.endX, eah0.endZ) <= 0.12 && inst.cy > slopeHeight(eah0.poleX, eah0.poleZ) + 4.8;
    });
    const inst0 = extractInstance(slopeHousings, idx0, THREE);
    close(inst0.cy, slopeHeight(eah0.poleX, eah0.poleZ) + 5.7, 0.03, 'terrain height refinement updates arm head height');
  }

  console.log(`PASS observed signals (Rules 1-10: ${meshes.length} draws, ${totalTriangles} triangles, 15 poles, 6 arms, 32 vehicle heads, 5 back plates, 16 pedestrian heads, 75 visors, 30 m driver-height LOS, full 54 s cycle, road-match gating, sloped ground)`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
