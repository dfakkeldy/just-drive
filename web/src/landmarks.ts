import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { snowRoof } from './weather-surfaces';
import { artTag } from './art-tags';

interface Landmark {
  name: string; x: number; y: number; ground: number; footprint: [number, number][];
  axisDeg: number; eave: number; ridge: number;
  spire: { x: number; y: number; height: number };
}

function paintPart(raw: THREE.BufferGeometry, hex: number, winter: boolean, roofSnow = false): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  geo.deleteAttribute('uv');
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const c = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (winter) {
    const h = new Float32Array(count);
    if (roofSnow) {
      for (let i = 0; i < count; i++) h[i] = Math.max(0, pos.getY(i));
    }
    geo.setAttribute('snowHeight', new THREE.BufferAttribute(h, 1));
  }
  return geo;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Failed to merge landmark geometry');
  return merged;
}

/**
 * Landmarks are small models measured from the LiDAR. They stay visible at any distance,
 * because the terrain tiles lose thin, tall things when they are averaged.
 */
export class Landmarks {
  readonly group = new THREE.Group();
  private towers: { node: THREE.Object3D; at: THREE.Vector3 }[] = [];

  constructor(list: Landmark[], village: [number, number], exag: number, seaLevel: number, winter?: THREE.IUniform) {
    // Share the scene's double-sided vertex-coloured Lambert program (buildings, sidewalks, culverts).
    // Keep back-face shadow culling so closed boxes cast identical shadows without self-shadow acne.
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
    artTag(material, 'landmark');
    if (winter) snowRoof(material, winter);
    const hasWinter = Boolean(winter);
    for (const lm of list) {
      const base = seaLevel + (lm.ground - seaLevel) * exag;
      const node = new THREE.Group();
      node.name = lm.name;
      // Box of the footprint along the nave axis. Axis angle is from north, clockwise; north is -z.
      const a = THREE.MathUtils.degToRad(lm.axisDeg);
      const along = new THREE.Vector2(Math.sin(a), -Math.cos(a)), across = new THREE.Vector2(Math.cos(a), Math.sin(a));
      let lo = Infinity, hi = -Infinity, wl = Infinity, wh = -Infinity;
      const pts = lm.footprint.map(([e, n]) => new THREE.Vector2(e - lm.x, lm.y - n));
      for (const p of pts) {
        const u = p.dot(along), v = p.dot(across);
        lo = Math.min(lo, u); hi = Math.max(hi, u); wl = Math.min(wl, v); wh = Math.max(wh, v);
      }
      const len = hi - lo, wid = wh - wl;
      const mid = along.clone().multiplyScalar((lo + hi) / 2).add(across.clone().multiplyScalar((wl + wh) / 2));
      const wallsGeo = new THREE.BoxGeometry(wid, lm.eave, len);
      wallsGeo.translate(0, lm.eave / 2, 0);
      // Gable roof: a triangle across the nave, pushed along its length.
      const tri = new THREE.Shape([new THREE.Vector2(-wid / 2 - 0.4, 0), new THREE.Vector2(wid / 2 + 0.4, 0), new THREE.Vector2(0, lm.ridge - lm.eave)]);
      const gableGeo = new THREE.ExtrudeGeometry(tri, { depth: len + 0.6, bevelEnabled: false });
      gableGeo.translate(0, lm.eave, -len / 2 - 0.3);
      const bodyGeo = mergeParts([
        paintPart(wallsGeo, 0xe9e6dc, hasWinter),
        paintPart(gableGeo, 0x7d8790, hasWinter, true),
      ]);
      const body = new THREE.Mesh(bodyGeo, material);
      body.position.set(mid.x, 0, mid.y);
      body.rotation.y = -a;   // local +z runs along the nave
      node.add(body);

      // Tower and spire, at the highest LiDAR return.
      const shaftH = lm.spire.height * 0.58, side = 6.6;
      const shaftGeo = new THREE.BoxGeometry(side, shaftH, side);
      shaftGeo.translate(0, shaftH / 2, 0);
      const coneGeo = new THREE.ConeGeometry(side * 0.72, lm.spire.height - shaftH, 4, 1);
      coneGeo.rotateY(Math.PI / 4);
      coneGeo.translate(0, shaftH + (lm.spire.height - shaftH) / 2, 0);
      const towerGeo = mergeParts([
        paintPart(shaftGeo, 0xe9e6dc, hasWinter),
        paintPart(coneGeo, 0xcfd3d6, hasWinter),
      ]);
      const tower = new THREE.Mesh(towerGeo, material);
      const sx = lm.spire.x - lm.x, sz = lm.y - lm.spire.y;
      tower.position.set(sx, 0, sz);
      tower.rotation.y = -a;
      node.add(tower);

      node.position.set(lm.x - village[0], base, village[1] - lm.y);
      this.group.add(node);
      this.towers.push({ node: tower, at: new THREE.Vector3(lm.spire.x - village[0], base + lm.spire.height * 0.7, village[1] - lm.spire.y) });
    }
  }

  /** Far away, a spire is thinner than one pixel. Widen it a little so it does not flicker out of sight. */
  update(camera: THREE.Camera) {
    for (const t of this.towers) {
      const k = THREE.MathUtils.clamp(t.at.distanceTo(camera.position) / 1500, 1, 2.2);
      t.node.scale.set(k, 1, k);
    }
  }
}
