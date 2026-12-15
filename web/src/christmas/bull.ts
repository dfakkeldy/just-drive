/**
 * Christmas decorations for the Highland bull on Mabou Mines Road:
 *  - A low-poly Santa hat (reusing buildSantaHatGeometry from car.ts: 1 merged draw, 0 textures)
 *    seated squarely between the bull's horns on rig.head so it follows head tracking.
 *  - A low-poly knitted red scarf around the bull's neck on rig.body (with a front-right knot and
 *    short hanging end), merged directly into rig.torso whenever the model allows it (+0 draw calls,
 *    0 textures) with a separate body mesh as fallback, so the head turns freely without clipping.
 *  - A string of coloured bulbs draped along the nearby steel guardrail posts & beam, emitted into
 *    the shared ChristmasDisplays batch (0 extra draw calls, 0 textures) using the planned rail
 *    spans, shared W-beam top-edge geometry, and chunk visibility from Guardrails, plus dusk/night glow pools.
 */
import * as THREE from 'three';
import type { Rig } from '../animals';
import { HIGHLAND_BULL_POSITION } from '../animals';
import { damageShape, surveyedRailDamage } from '../guardrail-damage';
import { LOOK, beamTopEdgePoint } from '../guardrail-look';
import { RAIL, railPoint, railStation, roadLength } from '../guardrail-rules';
import type { Road, Roads } from '../roads';
import { buildSantaHatGeometry } from './car';
import type { DisplayAccumulator } from './display-builder';
import { resolvePalette } from './display-schema';

/** Name of the bull's Santa hat mesh (distinct from the mail car's 'Christmas Santa hat'). */
export const BULL_HAT_NAME = 'Christmas bull Santa hat';

/** Name of the bull's red scarf fallback mesh when it cannot be merged into rig.torso. */
export const BULL_SCARF_NAME = 'Christmas bull red scarf';

export interface BullScarfAnchor {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly tiltX: number;
  readonly rx: number;
  readonly rTop: number;
  readonly rBot: number;
  readonly topTaper: number;
  readonly botTaper: number;
  readonly bandHalfW: number;
  readonly thick: number;
  readonly knotAngle: number;
  readonly tailLength: number;
  readonly tailWidth: number;
}

/**
 * Placement of the red scarf in rig.body local space for the desktop Blender Highland bull
 * (highland-bull.glb; head pivot [0, 1.06, -0.68], front legs z=-0.48). Tilted along the anatomical
 * nape-to-brisket collar so the head, ears, horns and beard clear the scarf at every turn.
 */
export const BULL_SCARF_ANCHOR: BullScarfAnchor = Object.freeze({
  x: 0,
  y: 0.81,
  z: -0.40,
  tiltX: 0.58,
  rx: 0.364,
  rTop: 0.310,
  rBot: 0.385,
  topTaper: 0.08,
  botTaper: 0.12,
  bandHalfW: 0.056,
  thick: 0.072,
  knotAngle: -0.88,
  tailLength: 0.20,
  tailWidth: 0.115,
});

/** Placement in rig.body local space for highland-bull-low.glb (whose back skin stands 5.5 cm higher and 3 cm wider). */
export const BULL_SCARF_LOW_ANCHOR: BullScarfAnchor = Object.freeze({
  x: 0,
  y: 0.83,
  z: -0.38,
  tiltX: 0.58,
  rx: 0.378,
  rTop: 0.346,
  rBot: 0.385,
  topTaper: 0.08,
  botTaper: 0.12,
  bandHalfW: 0.056,
  thick: 0.074,
  knotAngle: -0.88,
  tailLength: 0.20,
  tailWidth: 0.115,
});

/** Fallback placement in rig.body local space for the built-in code Highland bull (createHighlandBull). */
export const BULL_FALLBACK_SCARF_ANCHOR: BullScarfAnchor = Object.freeze({
  x: 0,
  y: 1.04,
  z: -0.65,
  tiltX: 0.56,
  rx: 0.420,
  rTop: 0.345,
  rBot: 0.370,
  topTaper: 0.08,
  botTaper: 0.10,
  bandHalfW: 0.068,
  thick: 0.092,
  knotAngle: -0.90,
  tailLength: 0.24,
  tailWidth: 0.135,
});

/**
 * Placement of the Santa hat in rig.head local space for the Blender Highland bull GLB
 * (highland-bull.glb & highland-bull-low.glb; head pivot [0, 1.06, -0.68], crown y=0.167..0.201,
 * horn roots at x=±0.07, y=0.058, z=-0.079 sweeping outward before rising to y=0.269 at |x|=0.45).
 */
export const BULL_HAT_ANCHOR = Object.freeze({
  x: 0,
  y: 0.145,
  z: -0.095,
  scale: 0.50,
  tiltX: -0.12,
});

/** Fallback placement in rig.head local space for the built-in code Highland bull (createHighlandBull). */
export const BULL_FALLBACK_HAT_ANCHOR = Object.freeze({
  x: 0,
  y: 0.205,
  z: -0.105,
  scale: 0.62,
  tiltX: -0.10,
});

/** Number of 3.8 m post-to-post guardrail spans decorated beside the Highland bull (12 × 3.8 m = 45.6 m). */
export const BULL_RAIL_SPANS = 12;
/** Metres south of the bull's road projection to begin the guardrail light string (clears the south turn-down terminal). */
export const BULL_RAIL_LEAD_METRES = 14;
/** Height of the post-top light attachment above the top edge of the steel W-beam (postProud + 1 cm). */
export const BULL_RAIL_POST_OFFSET = LOOK.postProud + 0.01;
/** Nominal post-top height above road-edge profile (LOOK.top + BULL_RAIL_POST_OFFSET). */
export const BULL_RAIL_LIGHT_Y = LOOK.top + BULL_RAIL_POST_OFFSET;
/** Maximum mid-span catenary droop between adjacent guardrail posts (metres). */
export const BULL_RAIL_DROOP = 0.13;
/** Number of night light pools placed along the bull's guardrail (<= HOUSE_BUDGET.maxLightPools). */
export const BULL_RAIL_POOLS = 2;

const PROFILE_WEIGHTS = (() => {
  let row = [1];
  for (let n = 0; n < LOOK.smooth * 2; n++) row = [1, ...row.slice(1).map((v, i) => v + row[i]), 1];
  return row;
})();

const _c = new THREE.Color();
function hexToLinear(hex: string): [number, number, number] {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
}

const IDENTITY_MATRIX = new THREE.Matrix4();

/** Build a single vertex-coloured low-poly red knitted scarf (collar wrap, knot and short fringed end; 0 textures). */
export function buildBullScarfGeometry(anchor: BullScarfAnchor = BULL_SCARF_ANCHOR): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const pushTri = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    rgb: readonly [number, number, number],
  ) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
  };
  const pushQuad = (
    p0: readonly [number, number, number],
    p1: readonly [number, number, number],
    p2: readonly [number, number, number],
    p3: readonly [number, number, number],
    rgb: readonly [number, number, number],
  ) => {
    pushTri(p0, p1, p2, rgb);
    pushTri(p0, p2, p3, rgb);
  };

  // Linear RGB winter-red wool tones matching the Santa hat's crimson palette.
  const redBright: readonly [number, number, number] = [0.76, 0.045, 0.052];
  const redMain: readonly [number, number, number] = [0.65, 0.030, 0.036];
  const redFold: readonly [number, number, number] = [0.43, 0.017, 0.022];
  const redRib: readonly [number, number, number] = [0.48, 0.019, 0.025];

  const ny = Math.sin(anchor.tiltX), nz = -Math.cos(anchor.tiltX);
  const wy = Math.cos(anchor.tiltX), wz = Math.sin(anchor.tiltX);
  const sp = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p);

  const collarCenter = (theta: number): { lx: number; lw: number } => {
    const c = Math.cos(theta), s = Math.sin(theta);
    const taper = s > 0 ? 1 - anchor.topTaper * s * s : 1 - anchor.botTaper * s * s;
    const rx = anchor.rx * taper;
    const ry = s >= 0 ? anchor.rTop : anchor.rBot;
    return { lx: rx * sp(c, 0.90), lw: ry * sp(s, 0.92) };
  };
  const toBody = (lx: number, lw: number, dp: number): [number, number, number] => [
    anchor.x + lx,
    anchor.y + lw * wy + dp * ny,
    anchor.z + lw * wz + dp * nz,
  ];

  // 1. Contoured wool collar wrap (18 segments around the neck, 6-facet pillowed folded cross-section).
  const segs = 18;
  const hw = anchor.bandHalfW;
  const th = anchor.thick;
  const profile: readonly (readonly [number, number, readonly [number, number, number]])[] = [
    [-th * 0.72, -hw, redFold],
    [th * 0.46, -hw * 0.86, redMain],
    [th * 0.62, -hw * 0.16, redBright],
    [th * 0.44, hw * 0.12, redFold],
    [th * 0.58, hw * 0.80, redMain],
    [-th * 0.72, hw, redFold],
  ];
  const rings: [number, number, number][][] = [];
  for (let i = 0; i < segs; i++) {
    const theta = (i / segs) * Math.PI * 2;
    const { lx, lw } = collarCenter(theta);
    const len = Math.hypot(lx, lw) || 1;
    const ux = lx / len, uw = lw / len;
    const wave = Math.sin(theta * 2 + 0.5) * hw * 0.08;
    const ring: [number, number, number][] = [];
    for (const [dr, dp] of profile) {
      ring.push(toBody(lx + ux * dr, lw + uw * dr, dp + wave));
    }
    rings.push(ring);
  }
  const pLen = profile.length;
  for (let i = 0; i < segs; i++) {
    const a = rings[i], b = rings[(i + 1) % segs];
    for (let j = 0; j < pLen; j++) {
      const nj = (j + 1) % pLen;
      // Wind outward: ring index increases CCW around collar normal (+dp is forward toward -Z),
      // and profile j increases from -dp (body side) to +dp (head side) along the outer face.
      pushQuad(a[j], a[nj], b[nj], b[j], profile[j][2]);
    }
  }

  // 2. Chunky knotted fold seated on the front-right chest side of the collar.
  const kTheta = anchor.knotAngle;
  const kc = collarCenter(kTheta);
  const kLen = Math.hypot(kc.lx, kc.lw) || 1;
  const kux = kc.lx / kLen, kuw = kc.lw / kLen;
  const knotBase = toBody(kc.lx + kux * (th * 0.68), kc.lw + kuw * (th * 0.68), hw * 0.52);
  const kScale = anchor.tailWidth * 1.15;
  const knotRings: [number, number, number][][] = [];
  const kSides = 8;
  const kStations: readonly { dx: number; dy: number; dz: number; rx: number; ry: number; rz: number; c: readonly [number, number, number] }[] = [
    { dx: -kScale * 0.55, dy: kScale * 0.08, dz: kScale * 0.14, rx: kScale * 0.18, ry: kScale * 0.28, rz: kScale * 0.22, c: redFold },
    { dx: -kScale * 0.28, dy: kScale * 0.04, dz: -kScale * 0.08, rx: kScale * 0.24, ry: kScale * 0.42, rz: kScale * 0.34, c: redMain },
    { dx: 0, dy: 0, dz: -kScale * 0.16, rx: kScale * 0.26, ry: kScale * 0.46, rz: kScale * 0.38, c: redBright },
    { dx: kScale * 0.28, dy: -kScale * 0.03, dz: -kScale * 0.08, rx: kScale * 0.24, ry: kScale * 0.42, rz: kScale * 0.34, c: redMain },
    { dx: kScale * 0.55, dy: -kScale * 0.06, dz: kScale * 0.14, rx: kScale * 0.18, ry: kScale * 0.28, rz: kScale * 0.22, c: redFold },
  ];
  for (const st of kStations) {
    const r: [number, number, number][] = [];
    for (let s = 0; s < kSides; s++) {
      const a = (s / kSides) * Math.PI * 2;
      r.push([
        knotBase[0] + st.dx,
        knotBase[1] + st.dy + Math.cos(a) * st.ry,
        knotBase[2] + st.dz + Math.sin(a) * st.rz,
      ]);
    }
    knotRings.push(r);
  }
  for (let i = 0; i < knotRings.length - 1; i++) {
    const a = knotRings[i], b = knotRings[i + 1];
    const rgb = kStations[i].c;
    for (let s = 0; s < kSides; s++) {
      const ns = (s + 1) % kSides;
      // Wind outward: +s runs around +X (from +Y toward +Z), +i runs along +X, so (a[ns]-a[s]) x (b[s]-a[s]) faces outward.
      pushQuad(a[s], a[ns], b[ns], b[s], rgb);
    }
  }
  // Cap both ends of the knot cleanly.
  const cap0: [number, number, number] = [knotBase[0] - kScale * 0.62, knotBase[1] + kScale * 0.08, knotBase[2] + kScale * 0.16];
  const cap1: [number, number, number] = [knotBase[0] + kScale * 0.62, knotBase[1] - kScale * 0.06, knotBase[2] + kScale * 0.16];
  for (let s = 0; s < kSides; s++) {
    const ns = (s + 1) % kSides;
    pushTri(cap0, knotRings[0][ns], knotRings[0][s], redFold);
    pushTri(cap1, knotRings[knotRings.length - 1][s], knotRings[knotRings.length - 1][ns], redFold);
  }

  // 3. Short hanging scarf end draping down-forward from the knot over the chest fur, with knit hem & 4 tassels.
  const tLen = anchor.tailLength;
  const tWid = anchor.tailWidth;
  const tThick = tWid * 0.26;
  // Slightly angled outward toward +X (bull's right / road & easel side) so it clears chest fur cleanly.
  const tailYaw = 0.36;
  const txX = Math.cos(tailYaw), txZ = Math.sin(tailYaw);
  const tnX = Math.sin(tailYaw), tnZ = -Math.cos(tailYaw);
  const tailStations: readonly { s: number; out: number; lat: number; w: number; c: readonly [number, number, number] }[] = [
    { s: 0.0, out: 0.0, lat: 0.0, w: tWid * 0.40, c: redFold },
    { s: 0.26, out: tLen * 0.16, lat: tWid * 0.06, w: tWid * 0.48, c: redBright },
    { s: 0.60, out: tLen * 0.22, lat: tWid * 0.10, w: tWid * 0.52, c: redMain },
    { s: 0.84, out: tLen * 0.20, lat: tWid * 0.12, w: tWid * 0.54, c: redRib },
    { s: 1.0, out: tLen * 0.22, lat: tWid * 0.13, w: tWid * 0.55, c: redBright },
  ];
  const tailStart: [number, number, number] = [knotBase[0] + tWid * 0.04, knotBase[1] - tWid * 0.24, knotBase[2] - tWid * 0.14];
  const tailRings: [number, number, number][][] = tailStations.map(st => {
    const cx = tailStart[0] + tnX * st.out + txX * st.lat;
    const cy = tailStart[1] - st.s * tLen;
    const cz = tailStart[2] + tnZ * st.out + txZ * st.lat;
    const ht = tThick * 0.5;
    // 4-corner rounded ribbon cross-section (front-left, front-right, back-right, back-left)
    return [
      [cx - txX * st.w + tnX * ht, cy, cz - txZ * st.w + tnZ * ht],
      [cx + txX * st.w + tnX * ht, cy, cz + txZ * st.w + tnZ * ht],
      [cx + txX * st.w - tnX * ht, cy, cz + txZ * st.w - tnZ * ht],
      [cx - txX * st.w - tnX * ht, cy, cz - txZ * st.w - tnZ * ht],
    ];
  });
  for (let i = 0; i < tailRings.length - 1; i++) {
    const a = tailRings[i], b = tailRings[i + 1];
    const rgb = tailStations[i].c;
    // Front (+tn), right (+tx), back (-tn), left (-tx) faces wound outward.
    pushQuad(a[0], a[1], b[1], b[0], rgb);
    pushQuad(a[1], a[2], b[2], b[1], redFold);
    pushQuad(a[2], a[3], b[3], b[2], redMain);
    pushQuad(a[3], a[0], b[0], b[3], redFold);
  }
  const endRing = tailRings[tailRings.length - 1];
  pushQuad(endRing[0], endRing[1], endRing[2], endRing[3], redFold);

  // 4 tiny low-poly wool fringe tassels along the bottom hem.
  const endSt = tailStations[tailStations.length - 1];
  const endCx = tailStart[0] + tnX * endSt.out + txX * endSt.lat;
  const endCy = tailStart[1] - tLen;
  const endCz = tailStart[2] + tnZ * endSt.out + txZ * endSt.lat;
  const fringeLen = tLen * 0.18;
  const fringeHalfW = tWid * 0.095;
  const fringeHalfT = tThick * 0.35;
  for (let f = 0; f < 4; f++) {
    const u = -0.78 + (f / 3) * 1.56;
    const fx = endCx + txX * (u * endSt.w);
    const fz = endCz + txZ * (u * endSt.w);
    const tip: [number, number, number] = [fx + tnX * (fringeLen * 0.15), endCy - fringeLen, fz + tnZ * (fringeLen * 0.15)];
    const fl: [number, number, number] = [fx - txX * fringeHalfW + tnX * fringeHalfT, endCy, fz - txZ * fringeHalfW + tnZ * fringeHalfT];
    const fr: [number, number, number] = [fx + txX * fringeHalfW + tnX * fringeHalfT, endCy, fz + txZ * fringeHalfW + tnZ * fringeHalfT];
    const br: [number, number, number] = [fx + txX * fringeHalfW - tnX * fringeHalfT, endCy, fz + txZ * fringeHalfW - tnZ * fringeHalfT];
    const bl: [number, number, number] = [fx - txX * fringeHalfW - tnX * fringeHalfT, endCy, fz - txZ * fringeHalfW - tnZ * fringeHalfT];
    pushTri(fl, fr, tip, redBright);
    pushTri(fr, br, tip, redFold);
    pushTri(br, bl, tip, redMain);
    pushTri(bl, fl, tip, redFold);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function mergeGeometryIntoMesh(
  targetMesh: THREE.Mesh,
  extraGeo: THREE.BufferGeometry,
  extraMatrix: THREE.Matrix4,
): { merged: THREE.BufferGeometry; localBounds: THREE.Box3 } | null {
  const mat = targetMesh.material;
  if (Array.isArray(mat) || !(mat as { vertexColors?: boolean }).vertexColors) return null;
  const base = targetMesh.geometry;
  const bp = base.getAttribute('position');
  const bn = base.getAttribute('normal');
  const bc = base.getAttribute('color');
  const hp = extraGeo.getAttribute('position');
  const hn = extraGeo.getAttribute('normal');
  const hc = extraGeo.getAttribute('color');
  if (!bp || !bn || !bc || !hp || !hn || !hc) return null;
  if (bc.itemSize !== 3 && bc.itemSize !== 4) return null;

  targetMesh.updateMatrix();
  const toMesh = targetMesh.matrix.clone().invert().multiply(extraMatrix);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(toMesh);

  const baseCount = bp.count;
  const hatCount = hp.count;
  const totalVerts = baseCount + hatCount;
  const colStride = bc.itemSize;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * colStride);

  for (let i = 0; i < baseCount; i++) {
    positions[i * 3] = bp.getX(i);
    positions[i * 3 + 1] = bp.getY(i);
    positions[i * 3 + 2] = bp.getZ(i);
    normals[i * 3] = bn.getX(i);
    normals[i * 3 + 1] = bn.getY(i);
    normals[i * 3 + 2] = bn.getZ(i);
    colors[i * colStride] = bc.getX(i);
    colors[i * colStride + 1] = bc.getY(i);
    colors[i * colStride + 2] = bc.getZ(i);
    if (colStride === 4) colors[i * colStride + 3] = bc.getW(i);
  }

  const v = new THREE.Vector3();
  const localV = new THREE.Vector3();
  const n = new THREE.Vector3();
  const localBounds = new THREE.Box3();
  for (let i = 0; i < hatCount; i++) {
    const out = baseCount + i;
    v.fromBufferAttribute(hp, i).applyMatrix4(toMesh);
    positions[out * 3] = v.x;
    positions[out * 3 + 1] = v.y;
    positions[out * 3 + 2] = v.z;
    localV.fromBufferAttribute(hp, i).applyMatrix4(extraMatrix);
    localBounds.expandByPoint(localV);
    n.fromBufferAttribute(hn, i).applyMatrix3(normalMatrix).normalize();
    normals[out * 3] = n.x;
    normals[out * 3 + 1] = n.y;
    normals[out * 3 + 2] = n.z;
    colors[out * colStride] = hc.getX(i);
    colors[out * colStride + 1] = hc.getY(i);
    colors[out * colStride + 2] = hc.getZ(i);
    if (colStride === 4) colors[out * colStride + 3] = 1;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, colStride));

  const baseIndex = base.getIndex();
  if (baseIndex) {
    const hatIndex = extraGeo.getIndex();
    const hatIndexCount = hatIndex ? hatIndex.count : hatCount;
    const IndexArray = totalVerts > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(baseIndex.count + hatIndexCount);
    for (let i = 0; i < baseIndex.count; i++) indices[i] = baseIndex.getX(i);
    if (hatIndex) {
      for (let i = 0; i < hatIndexCount; i++) indices[baseIndex.count + i] = baseCount + hatIndex.getX(i);
    } else {
      for (let i = 0; i < hatCount; i++) indices[baseIndex.count + i] = baseCount + i;
    }
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return { merged, localBounds };
}

function mergeHatIntoHeadGeometry(
  headMesh: THREE.Mesh,
  hatGeo: THREE.BufferGeometry,
  anchor: { readonly x: number; readonly y: number; readonly z: number; readonly scale: number; readonly tiltX: number },
): { merged: THREE.BufferGeometry; localBounds: THREE.Box3 } | null {
  const hatMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(anchor.x, anchor.y, anchor.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(anchor.tiltX, 0, 0)),
    new THREE.Vector3(anchor.scale, anchor.scale, anchor.scale),
  );
  return mergeGeometryIntoMesh(headMesh, hatGeo, hatMatrix);
}

export class ChristmasBullHat {
  private hatMesh: THREE.Mesh | null = null;
  private hatGeo: THREE.BufferGeometry | null = null;
  private hatMat: THREE.MeshLambertMaterial | null = null;
  private mergedHeadMesh: THREE.Mesh | null = null;
  private mergedHeadGroup: THREE.Group | null = null;
  private mergedOriginalGeo: THREE.BufferGeometry | null = null;
  private mergedGeo: THREE.BufferGeometry | null = null;
  private mergedLocalBounds: THREE.Box3 | null = null;
  private scarfMeshObj: THREE.Mesh | null = null;
  private scarfGeo: THREE.BufferGeometry | null = null;
  private scarfAnchorKey: BullScarfAnchor | null = null;
  private scarfMat: THREE.MeshLambertMaterial | null = null;
  private mergedTorsoMesh: THREE.Mesh | null = null;
  private mergedTorsoGroup: THREE.Group | null = null;
  private mergedTorsoOriginalGeo: THREE.BufferGeometry | null = null;
  private mergedTorsoGeo: THREE.BufferGeometry | null = null;
  private mergedScarfLocalBounds: THREE.Box3 | null = null;
  private readonly night: boolean;
  private readonly low: boolean;

  constructor(night: boolean, low = false) {
    this.night = night;
    this.low = low;
  }

  get hatTriangles(): number {
    if (!this.hatGeo) return 0;
    const idx = this.hatGeo.getIndex();
    return (idx ? idx.count : this.hatGeo.getAttribute('position').count) / 3;
  }

  get scarfTriangles(): number {
    if (!this.scarfGeo) return 0;
    const idx = this.scarfGeo.getIndex();
    return (idx ? idx.count : this.scarfGeo.getAttribute('position').count) / 3;
  }

  get mesh(): THREE.Mesh | null {
    return this.hatMesh;
  }

  get scarfMesh(): THREE.Mesh | null {
    return this.scarfMeshObj;
  }

  get attached(): boolean {
    return !!this.hatMesh || !!this.mergedHeadMesh;
  }

  get scarfAttached(): boolean {
    return !!this.scarfMeshObj || !!this.mergedTorsoMesh;
  }

  get mergedIntoHead(): boolean {
    return !!this.mergedHeadMesh;
  }

  get mergedIntoTorso(): boolean {
    return !!this.mergedTorsoMesh;
  }

  get hatWorldBounds(): THREE.Box3 | null {
    if (this.hatMesh && this.hatMesh.visible) {
      this.hatMesh.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(this.hatMesh);
    }
    if (this.mergedHeadGroup && this.mergedHeadMesh?.visible && this.mergedLocalBounds) {
      this.mergedHeadGroup.updateMatrixWorld(true);
      return this.mergedLocalBounds.clone().applyMatrix4(this.mergedHeadGroup.matrixWorld);
    }
    return null;
  }

  get scarfWorldBounds(): THREE.Box3 | null {
    if (this.scarfMeshObj && this.scarfMeshObj.visible) {
      this.scarfMeshObj.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(this.scarfMeshObj);
    }
    if (this.mergedTorsoGroup && this.mergedTorsoMesh?.visible && this.mergedScarfLocalBounds) {
      this.mergedTorsoGroup.updateMatrixWorld(true);
      return this.mergedScarfLocalBounds.clone().applyMatrix4(this.mergedTorsoGroup.matrixWorld);
    }
    return null;
  }

  private attachScarf(rig: Rig, blender: boolean): void {
    const scarfAnchor = blender ? (this.low ? BULL_SCARF_LOW_ANCHOR : BULL_SCARF_ANCHOR) : BULL_FALLBACK_SCARF_ANCHOR;
    if (!this.scarfGeo || this.scarfAnchorKey !== scarfAnchor) {
      this.scarfGeo?.dispose();
      this.scarfGeo = buildBullScarfGeometry(scarfAnchor);
      this.scarfAnchorKey = scarfAnchor;
    }

    // Merge the scarf directly into rig.torso's vertex-coloured Lambert mesh whenever available (+0 draw calls).
    const torsoMesh = rig.torso ?? rig.body.children.find(
      (o): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true && o.name !== BULL_SCARF_NAME,
    );
    if (torsoMesh) {
      const res = mergeGeometryIntoMesh(torsoMesh, this.scarfGeo, IDENTITY_MATRIX);
      if (res) {
        this.mergedTorsoMesh = torsoMesh;
        this.mergedTorsoGroup = rig.body;
        this.mergedTorsoOriginalGeo = torsoMesh.geometry;
        this.mergedTorsoGeo = res.merged;
        this.mergedScarfLocalBounds = res.localBounds;
        torsoMesh.geometry = res.merged;
        return;
      }
    }

    if (!this.scarfMat) {
      this.scarfMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        emissive: this.night ? new THREE.Color(0x2a1412) : new THREE.Color(0x000000),
        emissiveIntensity: this.night ? 0.22 : 0,
      });
      this.scarfMat.name = BULL_SCARF_NAME;
    }
    const scarf = new THREE.Mesh(this.scarfGeo, this.scarfMat);
    scarf.name = BULL_SCARF_NAME;
    scarf.castShadow = true;
    rig.body.add(scarf);
    this.scarfMeshObj = scarf;
  }

  attach(rig: Rig, blender = true): void {
    this.detach();
    const anchor = blender ? BULL_HAT_ANCHOR : BULL_FALLBACK_HAT_ANCHOR;
    if (!this.hatGeo) this.hatGeo = buildSantaHatGeometry();

    this.attachScarf(rig, blender);

    // On phone LOW, merge the Santa hat directly into rig.head's existing vertex-coloured Lambert mesh
    // so the hat adds strictly 0 draw calls (both main and shadow passes) at every camera distance.
    if (this.low) {
      const headMesh = rig.head.children.find(
        (o): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true && o.name !== BULL_HAT_NAME,
      );
      if (headMesh) {
        const res = mergeHatIntoHeadGeometry(headMesh, this.hatGeo, anchor);
        if (res) {
          this.mergedHeadMesh = headMesh;
          this.mergedHeadGroup = rig.head;
          this.mergedOriginalGeo = headMesh.geometry;
          this.mergedGeo = res.merged;
          this.mergedLocalBounds = res.localBounds;
          headMesh.geometry = res.merged;
          return;
        }
      }
    }

    if (!this.hatMat) {
      this.hatMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        emissive: this.night ? new THREE.Color(0x2a1412) : new THREE.Color(0x000000),
        emissiveIntensity: this.night ? 0.22 : 0,
      });
      this.hatMat.name = BULL_HAT_NAME;
    }
    const hat = new THREE.Mesh(this.hatGeo, this.hatMat);
    hat.name = BULL_HAT_NAME;
    hat.castShadow = true;
    hat.position.set(anchor.x, anchor.y, anchor.z);
    hat.scale.setScalar(anchor.scale);
    hat.rotation.x = anchor.tiltX;
    rig.head.add(hat);
    this.hatMesh = hat;
  }

  detach(): void {
    if (this.hatMesh) {
      this.hatMesh.removeFromParent();
      this.hatMesh = null;
    }
    if (this.mergedHeadMesh && this.mergedOriginalGeo) {
      this.mergedHeadMesh.geometry = this.mergedOriginalGeo;
    }
    if (this.mergedGeo) {
      this.mergedGeo.dispose();
    }
    this.mergedHeadMesh = null;
    this.mergedHeadGroup = null;
    this.mergedOriginalGeo = null;
    this.mergedGeo = null;
    this.mergedLocalBounds = null;

    if (this.scarfMeshObj) {
      this.scarfMeshObj.removeFromParent();
      this.scarfMeshObj = null;
    }
    if (this.mergedTorsoMesh && this.mergedTorsoOriginalGeo) {
      this.mergedTorsoMesh.geometry = this.mergedTorsoOriginalGeo;
    }
    if (this.mergedTorsoGeo) {
      this.mergedTorsoGeo.dispose();
    }
    this.mergedTorsoMesh = null;
    this.mergedTorsoGroup = null;
    this.mergedTorsoOriginalGeo = null;
    this.mergedTorsoGeo = null;
    this.mergedScarfLocalBounds = null;
  }

  dispose(): void {
    this.detach();
    if (this.hatGeo) {
      this.hatGeo.dispose();
      this.hatGeo = null;
    }
    if (this.hatMat) {
      this.hatMat.dispose();
      this.hatMat = null;
    }
    if (this.scarfGeo) {
      this.scarfGeo.dispose();
      this.scarfGeo = null;
      this.scarfAnchorKey = null;
    }
    if (this.scarfMat) {
      this.scarfMat.dispose();
      this.scarfMat = null;
    }
  }
}

export interface BullRailTerrainLike {
  levelAt(x: number, z: number): number;
  heightAt(x: number, z: number): number | null;
}

export interface BullGuardrailsLike {
  railReady(road: Road, start: number, end: number): boolean;
  railStateKey(road: Road, start: number, end: number): string;
  railTopAt(road: Road, side: number, along: number, requireVisible?: boolean): { x: number; y: number; z: number } | null;
}

/** World-space origin of the Highland bull for ChristmasDisplays street-budget accounting. */
export function bullWorldOrigin(village: readonly [number, number]): { x: number; z: number } {
  return {
    x: HIGHLAND_BULL_POSITION.east - village[0],
    z: village[1] - HIGHLAND_BULL_POSITION.north,
  };
}

/**
 * Fallback smoothed road-edge profile matching Guardrails.makePlanning() and beamTopEdgePoint()
 * used only when a live Guardrails planner is not supplied.
 */
function smoothedRailTop(
  road: Road,
  side: number,
  along: number,
  terrain: BullRailTerrainLike,
  damage: ReturnType<typeof surveyedRailDamage>,
  low: boolean,
): { x: number; y: number; z: number } | null {
  const totalLen = roadLength(road);
  const edgeSample = (idx: number): number | null => {
    const s = idx * RAIL.pitch;
    if (s < 0 || s > totalLen) return null;
    const e = railPoint(road, s, side * road.halfWidth);
    const p = railPoint(road, s, side * (road.halfWidth + RAIL.shoulder));
    const road0 = terrain.levelAt(e.x, e.z) >= 8 ? terrain.heightAt(e.x, e.z) : null;
    const post = terrain.levelAt(p.x, p.z) >= 8 ? terrain.heightAt(p.x, p.z) : null;
    if (road0 === null && post === null) return null;
    return road0 === null ? post : post === null ? road0 : Math.max(road0, post - LOOK.berm);
  };
  const profileAt = (idx: number): number | null => {
    let sum = 0, weight = 0;
    for (let k = -LOOK.smooth; k <= LOOK.smooth; k++) {
      const h = edgeSample(idx + k);
      if (h !== null) {
        const w = PROFILE_WEIGHTS[k + LOOK.smooth];
        sum += h * w;
        weight += w;
      }
    }
    return weight ? sum / weight : null;
  };
  const idx = Math.floor(along / RAIL.pitch);
  const sA = idx * RAIL.pitch, sB = Math.min(totalLen, (idx + 1) * RAIL.pitch);
  const ya = profileAt(idx), yb = profileAt(idx + 1);
  if (ya === null || yb === null) return null;
  const off = side * (road.halfWidth + RAIL.shoulder);
  const a = railPoint(road, sA, off), b = railPoint(road, sB, off);
  const t = sB > sA + 1e-6 ? Math.max(0, Math.min(1, (along - sA) / (sB - sA))) : 0;
  const alongAt = (u: number) => sA + (sB - sA) * u;
  const dent = damage?.road === road ? damage : null;
  return beamTopEdgePoint({
    ax: a.x, az: a.z, bx: b.x, bz: b.z, ya, yb, ua: 0, ub: 0, side,
    pieces: dent ? (low ? 2 : 4) : 1,
    shape: u => damageShape(alongAt(u), dent),
    drop: () => 0,
  }, t);
}

interface BulbStation {
  along: number;
  sag: number;
  ox: number;
  oz: number;
  phaseOffset: number;
  index: number;
}

/**
 * Emit a multicolour string of Christmas lights draped along the steel guardrail beside the Highland bull,
 * directly into the shared DisplayAccumulator (0 extra draw calls, zero duplicate interior post bulbs).
 * Continuously tracks Guardrails plan revisions and chunk visibility so staged tile loads reveal lights
 * as soon as the rail appears and LOW chunk culling hides lights whenever their supporting rail culls.
 */
export function emitBullGuardrailChristmas(
  acc: DisplayAccumulator,
  roads: Pick<Roads, 'nearest'>,
  village: readonly [number, number],
  terrain?: BullRailTerrainLike | null,
  guardrails?: BullGuardrailsLike | null,
): { spans: number; bulbs: number; pools: number } {
  const bull = bullWorldOrigin(village);
  const hit = roads.nearest(bull.x, bull.z, 250, r => r.kind <= 3 && !r.bridge);
  if (!hit) return { spans: 0, bulbs: 0, pools: 0 };

  const road = hit.road;
  const totalLen = roadLength(road);
  const bullAlong = railStation(road, hit.seg, hit.t);
  const side = Math.sign((bull.x - hit.x) * Math.cos(hit.heading) + (bull.z - hit.z) * Math.sin(hit.heading)) || -1;
  const damage = surveyedRailDamage(roads as Roads, village);

  const firstPost = Math.max(
    RAIL.postPitch,
    Math.floor((bullAlong - BULL_RAIL_LEAD_METRES) / RAIL.postPitch) * RAIL.postPitch,
  );
  const maxSpans = Math.min(BULL_RAIL_SPANS, Math.floor((totalLen - RAIL.postPitch - firstPost) / RAIL.postPitch));
  if (maxSpans <= 0) return { spans: 0, bulbs: 0, pools: 0 };
  const lastPost = firstPost + maxSpans * RAIL.postPitch;

  const spacing = acc.low ? 0.68 : 0.48;
  const spanCount = Math.max(2, Math.floor(RAIL.postPitch / spacing) + 1);
  const colors = resolvePalette('multicolour').map(hexToLinear);
  const bulbSize = 1.15 * 0.24;
  const stations: BulbStation[] = [];

  for (let k = 0; k < maxSpans; k++) {
    const s0 = firstPost + k * RAIL.postPitch;
    const s1 = s0 + RAIL.postPitch;
    const endIdx = k === maxSpans - 1 ? spanCount : spanCount - 1;
    for (let i = 0; i < endIdx; i++) {
      const t = i / (spanCount - 1);
      const along = s0 + (s1 - s0) * t;
      const rp = railPoint(road, along, 0);
      const ox = Math.cos(rp.heading) * side;
      const oz = Math.sin(rp.heading) * side;
      stations.push({
        along,
        sag: Math.sin(t * Math.PI) * BULL_RAIL_DROOP,
        ox,
        oz,
        phaseOffset: k * 1.37 + t * 6.28,
        index: stations.length,
      });
    }
  }

  const edgeProbes = Array.from({ length: maxSpans + 1 }, (_, k) =>
    railPoint(road, firstPost + k * RAIL.postPitch, side * road.halfWidth),
  );
  const level8Ready = (t: BullRailTerrainLike | null | undefined): boolean => {
    if (!t) return false;
    for (const ep of edgeProbes) {
      if (t.levelAt(ep.x, ep.z) < 8) return false;
    }
    return true;
  };
  const topAt = (along: number, t: BullRailTerrainLike): { x: number; y: number; z: number } | null =>
    guardrails ? guardrails.railTopAt(road, side, along, true) : smoothedRailTop(road, side, along, t, damage, acc.low);

  const hiddenPositions = (): number[] => {
    const out: number[] = [];
    for (const st of stations) {
      const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
      out.push(rp.x, -500, rp.z);
    }
    return out;
  };

  const sampleBulbPositions = (t: BullRailTerrainLike): number[] | null => {
    if (!guardrails && !level8Ready(t)) return null;
    if (guardrails) {
      const key = guardrails.railStateKey(road, firstPost, lastPost);
      if (!key) return null;
      if (!level8Ready(t)) return hiddenPositions();
      // Query each station against its own visible built chunk so a terrain revision bump or a
      // culled stale neighbour chunk never hides bulbs on an already-visible built rail chunk.
      const out: number[] = [];
      for (const st of stations) {
        const top = guardrails.railTopAt(road, side, st.along, true);
        if (top) {
          out.push(top.x - st.ox * 0.03, top.y + BULL_RAIL_POST_OFFSET - st.sag, top.z - st.oz * 0.03);
        } else {
          const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
          out.push(rp.x, -500, rp.z);
        }
      }
      return out;
    }
    const out: number[] = [];
    for (const st of stations) {
      const top = topAt(st.along, t);
      if (top) {
        out.push(top.x - st.ox * 0.03, top.y + BULL_RAIL_POST_OFFSET - st.sag, top.z - st.oz * 0.03);
      } else {
        const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
        out.push(rp.x, -500, rp.z);
      }
    }
    return out;
  };

  const startBulbs = acc.totalBulbs;
  const startPools = acc.lightPools.length;
  const startSeats = acc.yardSeats.length;
  const initialPositions = terrain ? sampleBulbPositions(terrain) : null;
  let lastRailKey = initialPositions && guardrails
    ? `${level8Ready(terrain) ? 1 : 0}:${guardrails.railStateKey(road, firstPost, lastPost)}`
    : '';

  const emitBulbs = (positions: readonly number[] | null) => {
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      let x: number, y: number, z: number;
      if (positions) {
        x = positions[i * 3];
        y = positions[i * 3 + 1];
        z = positions[i * 3 + 2];
      } else {
        const rp = railPoint(road, st.along, side * (road.halfWidth + RAIL.shoulder));
        x = rp.x;
        y = -500;
        z = rp.z;
      }
      const col = colors[i % colors.length];
      if (!acc.addBulb(x, y, z, col, bulbSize, 'twinkle', 0.85, st.phaseOffset, st.index, false)) break;
    }
  };

  const midEdge = railPoint(road, (firstPost + lastPost) * 0.5, side * road.halfWidth);
  if (guardrails) {
    // Always keep watching Guardrails chunk revisions and visibility so staged loads reveal lights
    // as soon as each chunk builds and LOW culling hides only culled chunks with zero frame lag.
    acc.recordYardProp(
      midEdge.x,
      midEdge.z,
      -500,
      () => emitBulbs(initialPositions),
      {
        minLevel: 8,
        customSeat: t => {
          const rawKey = guardrails.railStateKey(road, firstPost, lastPost);
          if (!rawKey) return null;
          const nextKey = `${level8Ready(t) ? 1 : 0}:${rawKey}`;
          if (nextKey === lastRailKey) return null;
          const bulbPositions = sampleBulbPositions(t);
          if (!bulbPositions) return null;
          lastRailKey = nextKey;
          return { bulbPositions, keepWatching: true };
        },
      },
    );
  } else if (initialPositions) {
    emitBulbs(initialPositions);
  } else {
    acc.recordYardProp(
      midEdge.x,
      midEdge.z,
      -500,
      () => emitBulbs(null),
      {
        minLevel: 8,
        customSeat: t => {
          const bulbPositions = sampleBulbPositions(t);
          return bulbPositions ? { bulbPositions } : null;
        },
      },
    );
  }

  // Two warm festive night light pools flanking the bull so the guardrail, snow and bull glow softly
  // at dusk/night without placing a close point light directly in front of the bull's face/hat.
  const poolSpecs: readonly { along: number; hex: string; intensity: number }[] = [
    { along: Math.min(lastPost - 2, bullAlong + 4.5), hex: '#ffc878', intensity: 0.95 },
    { along: Math.max(firstPost + 2, bullAlong - 11), hex: '#ff9668', intensity: 0.90 },
  ];
  for (const ps of poolSpecs) {
    const pos = railPoint(road, ps.along, side * (road.halfWidth + RAIL.shoulder + 0.52));
    const initialTop = initialPositions && terrain ? topAt(ps.along, terrain) : null;
    if (initialTop) {
      acc.addLightPool(pos.x, initialTop.y + 0.95, pos.z, ps.hex, ps.intensity, false);
    } else {
      const edge = railPoint(road, ps.along, side * road.halfWidth);
      acc.recordYardProp(edge.x, edge.z, -500, () => {}, {
        minLevel: 8,
        latePool: { x: pos.x, yOffset: 0.95, z: pos.z, hex: ps.hex, intensity: ps.intensity },
        customSeat: t => {
          if (!level8Ready(t)) return null;
          const top = topAt(ps.along, t);
          // Stay unseated until a built visible rail actually appears here (handles staged tile loads).
          return top ? { poolY: top.y } : null;
        },
      });
    }
  }

  const latePools = acc.yardSeats.slice(startSeats).filter(s => !!s.latePool).length;
  return {
    spans: maxSpans,
    bulbs: acc.totalBulbs - startBulbs,
    pools: (acc.lightPools.length - startPools) + latePools,
  };
}
