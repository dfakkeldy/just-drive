// The wave protection between the wooded turn and the gravel turnoff. The road runs
// beside tidal grass to the north. Only the beach side has a bank of heavy stone.
import * as THREE from 'three';
import { buildQuarryBoulderGeometry } from './causeway-riprap';
import { railPoint, roadLength } from './guardrail-rules';
import type { Solid } from './parked';
import type { Road } from './roads';
import type { Terrain } from './terrain';
import { seeded } from './yard-kit';

type Point = [number, number];
const start = 2168, end = 2357;
const close = (p: Point, e: number, n: number) => Math.hypot(p[0] - e, p[1] - n) < .1;

export function shoreArmour(roads: readonly Road[], village: readonly [number, number], low: boolean) {
  const road = roads.find(r => r.id === 104);
  if (!road || road.name !== 'Shore Road' || road.bridge || road.kind !== 2 || road.halfWidth !== 3
    || road.pts.length !== 970 || !close(road.pts[544], 616008.44, 5084983.61)
    || !close(road.pts[590], 616171.21, 5084900.55) || Math.abs(roadLength(road) - 3876.73) > .2) return;

  const at = (m: number, offset: number) => {
    const p = railPoint(road, m, -offset);
    return { x: p.x - village[0], z: village[1] - p.z };
  };
  // A single chain of overlapping short solids follows the inside of the bank.
  // Both detail settings keep the same shoulder and the same opening at the beach.
  const solids: Solid[] = [];
  for (let m = start; m < end; m += 7) {
    const a = at(m, 6.25), b = at(Math.min(m + 7, end), 6.25);
    const dx = b.x - a.x, dz = b.z - a.z;
    solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2,
      half: Math.hypot(dx, dz) / 2 + .05, halfWidth: .85, heading: Math.atan2(dx, -dz) });
  }

  const rocks: { x: number; z: number; scale: THREE.Vector3; turn: THREE.Quaternion; colour: THREE.Color }[] = [];
  for (let row = 0; row < (low ? 1 : 2); row++) {
    const random = seeded(2178 + row);
    for (let m = start + .7; m < end - .2; m += 1.03 + random() * .38) {
      const { x, z } = at(m, 5.94 + random() * .42 + row * 1.1);
      const scale = new THREE.Vector3(.72 + random() * .46, .87 + random() * .56, .82 + random() * .36);
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        .24 * (random() - .5), random() * 6.28, .2 * (random() - .5)));
      const grey = .148 + random() * .17;
      const colour = new THREE.Color(grey * (1 + .13 * random()), grey, grey * (.85 + .21 * random()));
      rocks.push({ x, z, scale, turn, colour });
    }
  }
  const mesh = new THREE.InstancedMesh(buildQuarryBoulderGeometry(), new THREE.MeshLambertMaterial(), rocks.length);
  mesh.name = 'Shore Road beach armour';
  mesh.visible = false;
  mesh.receiveShadow = true;
  mesh.userData.shadowSet = true;
  const xs = rocks.map(r => r.x), zs = rocks.map(r => r.z);
  const x0 = Math.min(...xs) - 2, z0 = Math.min(...zs) - 2, x1 = Math.max(...xs) + 2, z1 = Math.max(...zs) + 2;
  const matrix = new THREE.Matrix4(), centre = new THREE.Vector3();
  let revision = '';
  function update(terrain: Terrain, camera: THREE.Vector3) {
    const reach = low ? 330 : 600;
    mesh.visible = false;
    if (camera.x < x0 - reach || camera.x > x1 + reach || camera.z < z0 - reach || camera.z > z1 + reach) return;
    // Seat the blocks on the actual visible mesh. The slope changes when the fine land arrives.
    const stamp = terrain.drawnOver(x0, z0, x1, z1);
    if (!stamp) return;
    if (stamp !== revision) {
      revision = stamp;
      mesh.count = 0;
      for (const { x, z, scale, turn, colour } of rocks) {
        const h = terrain.meshHeightAt(x, z, true);
        if (h === null) continue;
        centre.set(x, h + scale.y * .23, z);
        mesh.setMatrixAt(mesh.count, matrix.compose(centre, turn, scale));
        mesh.setColorAt(mesh.count++, colour);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    mesh.visible = mesh.count > 0;
  }
  return { mesh, solids, update };
}
