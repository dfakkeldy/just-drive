/**
 * Generic cartoonish Santa sleigh-car for Get Fired (Christmas season / ?santa=1).
 * A bright red open-top sleigh-roadster on wheels with curved golden runners, snowy white trim,
 * wooden reindeer antlers on the windscreen frame, a glowing red grille nose, a gift sack with
 * wrapped boxes in the rear bed, and an invented generic bearded Santa driver at the wheel.
 * Merged into 2 draws on LOW (phone) and 6 draws on HIGH (desktop). No external assets or trademarked art.
 */
import * as THREE from 'three';
import type { Rig } from './vehicle-spec';

export interface SantaCarRig extends Rig {
  /** Flash the glowing red nose like hazards when Santa is in the ditch. */
  flashNose(ditched: boolean, time: number): void;
  /** Free all geometry and materials made for this rig. */
  dispose(): void;
}

interface MeshAccumulator {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

function makeAcc(): MeshAccumulator {
  return { positions: [], normals: [], colors: [], indices: [] };
}

const tmpMat = new THREE.Matrix4();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpNormMat = new THREE.Matrix3();
const tmpVec = new THREE.Vector3();
const tmpCol = new THREE.Color();

function appendGeo(
  acc: MeshAccumulator,
  geo: THREE.BufferGeometry,
  hexColor: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  tmpPos.set(x, y, z);
  tmpEuler.set(rx, ry, rz, 'YXZ');
  tmpQuat.setFromEuler(tmpEuler);
  tmpScale.set(sx, sy, sz);
  tmpMat.compose(tmpPos, tmpQuat, tmpScale);
  tmpNormMat.getNormalMatrix(tmpMat);
  tmpCol.setHex(hexColor);

  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const base = acc.positions.length / 3;
  for (let i = 0; i < posAttr.count; i++) {
    tmpVec.fromBufferAttribute(posAttr, i).applyMatrix4(tmpMat);
    acc.positions.push(tmpVec.x, tmpVec.y, tmpVec.z);
    if (normAttr) {
      tmpVec.fromBufferAttribute(normAttr, i).applyMatrix3(tmpNormMat).normalize();
      acc.normals.push(tmpVec.x, tmpVec.y, tmpVec.z);
    } else {
      acc.normals.push(0, 1, 0);
    }
    acc.colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
  }
  const idx = geo.index;
  if (idx) {
    for (let i = 0; i < idx.count; i++) acc.indices.push(base + idx.getX(i));
  } else {
    for (let i = 0; i < posAttr.count; i++) acc.indices.push(base + i);
  }
  geo.dispose();
}

function finalizeGeo(acc: MeshAccumulator): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
  geo.setIndex(acc.indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const RED = 0xc81d25;
const DEEP_RED = 0x93131b;
const GOLD = 0xd6a637;
const WHITE = 0xf4f5f7;
const ANTLER = 0x7a4f2b;
const ANTLER_TIP = 0x996a3f;
const DARK = 0x1e2228;
const TYRE = 0x202327;
const GLASS = 0x6f8fa3;
const SKIN = 0xf0be9c;
const SACK = 0x9f7c52;
const GREEN = 0x1e7a3a;
const BLUE = 0x255ea8;
const RIBBON = 0xf0c948;

function addAntler(acc: MeshAccumulator, side: 1 | -1): void {
  // Main beam sweeping up and outward from the windscreen header
  appendGeo(acc, new THREE.CylinderGeometry(0.038, 0.052, 0.72, 6), ANTLER, side * 0.62, 1.72, -0.58, -0.18, 0, -side * 0.42);
  // Upper sweep
  appendGeo(acc, new THREE.CylinderGeometry(0.026, 0.038, 0.52, 6), ANTLER_TIP, side * 0.88, 2.08, -0.52, -0.1, 0, -side * 0.62);
  // Forward brow tine
  appendGeo(acc, new THREE.CylinderGeometry(0.02, 0.032, 0.34, 5), ANTLER_TIP, side * 0.70, 1.84, -0.74, -0.78, 0, -side * 0.25);
  // Inner crown tine
  appendGeo(acc, new THREE.CylinderGeometry(0.018, 0.028, 0.32, 5), ANTLER_TIP, side * 0.78, 2.12, -0.56, 0.05, 0, side * 0.18);
  // Outer back tine
  appendGeo(acc, new THREE.CylinderGeometry(0.018, 0.026, 0.28, 5), ANTLER_TIP, side * 1.02, 2.22, -0.44, 0.28, 0, -side * 0.35);
}

function addWheelParts(acc: MeshAccumulator, cx: number, cy: number, cz: number): void {
  appendGeo(acc, new THREE.CylinderGeometry(0.35, 0.35, 0.24, 12), TYRE, cx, cy, cz, 0, 0, Math.PI / 2);
  appendGeo(acc, new THREE.CylinderGeometry(0.20, 0.20, 0.26, 10), GOLD, cx, cy, cz, 0, 0, Math.PI / 2);
  appendGeo(acc, new THREE.CylinderGeometry(0.08, 0.08, 0.28, 8), RED, cx, cy, cz, 0, 0, Math.PI / 2);
}

export function buildSantaCar(low: boolean): SantaCarRig {
  const root = new THREE.Group();
  root.name = 'Santa sleigh car';
  const body = new THREE.Group();
  body.name = 'Santa body';
  root.add(body);

  const mainAcc = makeAcc();
  const glowAcc = makeAcc();

  // Chassis & holly-red sleigh-roadster hull
  appendGeo(mainAcc, new THREE.BoxGeometry(1.74, 0.30, 4.10), DARK, 0, 0.36, 0.02);
  // Front hood & sculpted sleigh prow
  appendGeo(mainAcc, new THREE.BoxGeometry(1.66, 0.44, 1.55), RED, 0, 0.72, -1.24);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.48, 0.34, 0.52), RED, 0, 0.80, -2.04, 0.38, 0, 0);
  // Curved sleigh nose curl tip
  appendGeo(mainAcc, new THREE.CylinderGeometry(0.14, 0.14, 1.46, 8), GOLD, 0, 0.96, -2.24, 0, 0, Math.PI / 2);
  // Front brass grille
  appendGeo(mainAcc, new THREE.BoxGeometry(0.96, 0.28, 0.08), GOLD, 0, 0.64, -2.06);

  // Side sills & low roadster doors
  for (const side of [-1, 1] as const) {
    appendGeo(mainAcc, new THREE.BoxGeometry(0.20, 0.50, 1.38), RED, side * 0.82, 0.76, 0.06);
    // Snowy white trim along the door tops & hood edge
    appendGeo(mainAcc, new THREE.BoxGeometry(0.24, 0.10, 1.42), WHITE, side * 0.82, 1.03, 0.06);
    appendGeo(mainAcc, new THREE.BoxGeometry(0.10, 0.09, 1.58), WHITE, side * 0.81, 0.96, -1.24);
    // Wheel arches
    appendGeo(mainAcc, new THREE.BoxGeometry(0.18, 0.24, 0.86), DEEP_RED, side * 0.86, 0.68, -1.31);
    appendGeo(mainAcc, new THREE.BoxGeometry(0.18, 0.24, 0.86), DEEP_RED, side * 0.86, 0.68, 1.31);
    // Curved golden sleigh runners along the lower sills
    appendGeo(mainAcc, new THREE.BoxGeometry(0.08, 0.07, 3.80), GOLD, side * 0.92, 0.26, 0.04);
    appendGeo(mainAcc, new THREE.BoxGeometry(0.08, 0.07, 0.78), GOLD, side * 0.92, 0.50, -2.08, 0.68, 0, 0);
    appendGeo(mainAcc, new THREE.BoxGeometry(0.08, 0.07, 0.62), GOLD, side * 0.92, 0.44, 2.08, -0.58, 0, 0);
    // Runner struts
    for (const sz of [-1.0, 0.0, 1.0]) {
      appendGeo(mainAcc, new THREE.BoxGeometry(0.06, 0.24, 0.06), GOLD, side * 0.90, 0.39, sz);
    }
  }

  // Cabin floor, dashboard, steering wheel & bench seat
  appendGeo(mainAcc, new THREE.BoxGeometry(1.48, 0.14, 1.30), DEEP_RED, 0, 0.56, 0.05);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.56, 0.24, 0.34), DARK, 0, 0.92, -0.52);
  appendGeo(mainAcc, new THREE.TorusGeometry(0.18, 0.025, 6, 12), DARK, -0.36, 1.04, -0.34, 0.45, 0, 0);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.46, 0.24, 0.54), DEEP_RED, 0, 0.74, 0.34);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.46, 0.54, 0.18), DEEP_RED, 0, 1.08, 0.58, -0.12, 0, 0);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.52, 0.10, 0.22), WHITE, 0, 1.36, 0.61);

  // Flared sleigh rear deck & sweeping tailboard (low enough that gifts, Santa cap and antlers read cleanly from behind)
  appendGeo(mainAcc, new THREE.BoxGeometry(1.74, 0.46, 1.46), RED, 0, 0.74, 1.38);
  appendGeo(mainAcc, new THREE.BoxGeometry(1.78, 0.34, 0.20), RED, 0, 0.98, 2.12, -0.34, 0, 0);
  appendGeo(mainAcc, new THREE.CylinderGeometry(0.10, 0.10, 1.80, 8), GOLD, 0, 1.16, 2.20, 0, 0, Math.PI / 2);
  for (const side of [-1, 1] as const) {
    appendGeo(mainAcc, new THREE.BoxGeometry(0.14, 0.10, 1.52), WHITE, side * 0.86, 1.00, 1.40);
  }

  // Windscreen frame & tilted glass + proud reindeer antlers
  appendGeo(mainAcc, new THREE.BoxGeometry(1.58, 0.08, 0.08), GOLD, 0, 1.46, -0.60);
  for (const side of [-1, 1] as const) {
    appendGeo(mainAcc, new THREE.BoxGeometry(0.08, 0.54, 0.08), GOLD, side * 0.78, 1.22, -0.56, -0.25, 0, 0);
  }
  appendGeo(mainAcc, new THREE.BoxGeometry(1.46, 0.44, 0.04), GLASS, 0, 1.22, -0.56, -0.25, 0, 0);
  addAntler(mainAcc, -1);
  addAntler(mainAcc, 1);

  // Generic cartoonish Santa driver in the left seat (invented geometric figure, no trademarked art)
  // Plump red coat torso & black belt with brass buckle
  appendGeo(mainAcc, new THREE.SphereGeometry(0.29, 10, 8), RED, -0.36, 1.08, 0.26, 0, 0, 0, 1.05, 1.15, 0.95);
  appendGeo(mainAcc, new THREE.CylinderGeometry(0.28, 0.28, 0.09, 10), DARK, -0.36, 0.98, 0.26);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.12, 0.10, 0.06), GOLD, -0.36, 0.98, -0.02);
  // White coat collar & sleeves reaching toward the wheel
  appendGeo(mainAcc, new THREE.TorusGeometry(0.17, 0.055, 6, 10), WHITE, -0.36, 1.32, 0.24, Math.PI / 2, 0, 0);
  for (const arm of [-1, 1] as const) {
    appendGeo(mainAcc, new THREE.CylinderGeometry(0.075, 0.085, 0.44, 6), RED, -0.36 + arm * 0.24, 1.14, 0.02, 1.28, 0, arm * 0.22);
    appendGeo(mainAcc, new THREE.SphereGeometry(0.065, 6, 6), DARK, -0.36 + arm * 0.17, 1.06, -0.22);
  }
  // Round rosy head, fluffy white beard & moustache
  appendGeo(mainAcc, new THREE.SphereGeometry(0.17, 10, 8), SKIN, -0.36, 1.48, 0.22);
  appendGeo(mainAcc, new THREE.SphereGeometry(0.15, 8, 6), WHITE, -0.36, 1.36, 0.12, 0, 0, 0, 1.05, 1.15, 0.8);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.20, 0.06, 0.08), WHITE, -0.36, 1.43, 0.06);
  // Classic red stocking cap with white band and pom-pom
  appendGeo(mainAcc, new THREE.TorusGeometry(0.165, 0.05, 6, 10), WHITE, -0.36, 1.59, 0.23, Math.PI / 2 + 0.15, 0, 0);
  appendGeo(mainAcc, new THREE.ConeGeometry(0.16, 0.36, 8), RED, -0.36, 1.77, 0.28, 0.38, 0, 0.12);
  appendGeo(mainAcc, new THREE.SphereGeometry(0.06, 6, 6), WHITE, -0.32, 1.92, 0.39);

  // Bulging burlap gift sack and colourful wrapped presents in the rear sleigh bed
  appendGeo(mainAcc, new THREE.SphereGeometry(0.46, 10, 8), SACK, -0.22, 1.30, 1.46, 0, 0, 0, 1.05, 0.92, 1.0);
  appendGeo(mainAcc, new THREE.CylinderGeometry(0.16, 0.22, 0.18, 8), SACK, -0.22, 1.72, 1.44);
  appendGeo(mainAcc, new THREE.TorusGeometry(0.17, 0.035, 5, 8), RED, -0.22, 1.66, 1.44, Math.PI / 2, 0, 0);
  // Wrapped boxes with ribbon bands
  appendGeo(mainAcc, new THREE.BoxGeometry(0.46, 0.40, 0.44), GREEN, 0.40, 1.28, 1.24, 0, 0.18, 0.06);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.48, 0.42, 0.08), RIBBON, 0.40, 1.28, 1.24, 0, 0.18, 0.06);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.08, 0.42, 0.46), RIBBON, 0.40, 1.28, 1.24, 0, 0.18, 0.06);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.38, 0.34, 0.38), BLUE, 0.34, 1.26, 1.74, 0.08, -0.22, 0);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.40, 0.36, 0.07), WHITE, 0.34, 1.26, 1.74, 0.08, -0.22, 0);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.32, 0.28, 0.32), GOLD, 0.36, 1.58, 1.42, -0.05, 0.4, 0.08);
  appendGeo(mainAcc, new THREE.BoxGeometry(0.34, 0.30, 0.06), RED, 0.36, 1.58, 1.42, -0.05, 0.4, 0.08);

  // Glowing lamps: warm round vintage headlights + bright red tail lamps
  for (const side of [-1, 1] as const) {
    appendGeo(glowAcc, new THREE.SphereGeometry(0.13, 8, 6), 0xfff0b8, side * 0.64, 0.74, -2.14);
    appendGeo(glowAcc, new THREE.BoxGeometry(0.24, 0.14, 0.08), 0xff2b2b, side * 0.64, 0.92, 2.18);
  }
  // Glowing red Rudolph grille nose (own small mesh on HIGH so it blinks cleanly; folded into glowAcc on LOW)
  let noseMat: THREE.MeshBasicMaterial | null = null;
  if (low) {
    appendGeo(glowAcc, new THREE.SphereGeometry(0.13, 8, 6), 0xff1e1e, 0, 0.72, -2.28);
  }

  // Wheels: on LOW bake straight into mainAcc (2 draws total!); on HIGH keep 4 spinning/steering wheels
  const wheelCoords: [keyof Rig['wheels'], number, number, boolean][] = [
    ['fl', -0.785, -1.31, true],
    ['fr', 0.785, -1.31, true],
    ['rl', -0.785, 1.31, false],
    ['rr', 0.785, 1.31, false],
  ];
  const wheels = {} as Rig['wheels'];
  const steer = {} as Rig['steer'];
  const ownGeos: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];

  if (low) {
    for (const [key, wx, wz, isFront] of wheelCoords) {
      addWheelParts(mainAcc, wx, 0.35, wz);
      const stub = new THREE.Object3D();
      stub.position.set(wx, 0.35, wz);
      root.add(stub);
      wheels[key] = stub;
      if (isFront) steer[key as 'fl' | 'fr'] = stub;
    }
  } else {
    const wheelAcc = makeAcc();
    addWheelParts(wheelAcc, 0, 0, 0);
    const wheelGeo = finalizeGeo(wheelAcc);
    const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.12 });
    wheelMat.name = 'Santa wheel';
    ownGeos.push(wheelGeo);
    ownMats.push(wheelMat);
    for (const [key, wx, wz, isFront] of wheelCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.35, wz);
      const wheelMesh = new THREE.Mesh(wheelGeo, wheelMat);
      wheelMesh.name = `Santa wheel ${key}`;
      wheelMesh.castShadow = true;
      pivot.add(wheelMesh);
      root.add(pivot);
      wheels[key] = wheelMesh;
      if (isFront) steer[key as 'fl' | 'fr'] = pivot;
    }
  }

  const bodyGeo = finalizeGeo(mainAcc);
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 });
  bodyMat.name = 'Santa sleigh body';
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'Santa sleigh mesh';
  bodyMesh.castShadow = !low;
  bodyMesh.receiveShadow = !low;
  body.add(bodyMesh);
  ownGeos.push(bodyGeo);
  ownMats.push(bodyMat);

  const glowGeo = finalizeGeo(glowAcc);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  glowMat.name = 'Santa lamps';
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.name = 'Santa lamps mesh';
  body.add(glowMesh);
  ownGeos.push(glowGeo);
  ownMats.push(glowMat);

  if (!low) {
    const noseGeo = new THREE.SphereGeometry(0.13, 10, 8);
    noseMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    noseMat.name = 'Santa glowing nose';
    const noseMesh = new THREE.Mesh(noseGeo, noseMat);
    noseMesh.name = 'Santa red nose';
    noseMesh.position.set(0, 0.72, -2.28);
    body.add(noseMesh);
    ownGeos.push(noseGeo);
    ownMats.push(noseMat);
  }

  const driverEye = new THREE.Object3D();
  driverEye.position.set(-0.36, 1.48, 0.18);
  body.add(driverEye);

  return {
    root,
    body,
    wheels,
    steer,
    driverEye,
    brakeLights: [],
    flashNose(ditched: boolean, time: number): void {
      if (!noseMat) return;
      const bright = !ditched || (time * 3.2) % 1 < 0.5;
      noseMat.color.setHex(bright ? 0xff2222 : 0x6b1111);
    },
    dispose(): void {
      for (const g of ownGeos) g.dispose();
      for (const m of ownMats) m.dispose();
    },
  };
}
