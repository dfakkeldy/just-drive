import * as THREE from 'three';
import { frameToMap, Kit, mergeKit, v } from './site-kit';
import type { Terrain } from './terrain';
import { snowRoof } from './weather-surfaces';

// The long side follows the roadside fence. Positive z points towards the road.
const site = { e: 627216, n: 5053218, az: 75 };
const timber = 0x998665;

export function waterfrontPark(scene: THREE.Scene, village: readonly [number, number], terrain: Terrain, low: boolean) {
  let built = false;
  const cx = site.e - village[0], cz = village[1] - site.n;
  return (view: THREE.Vector3) => {
    if (built || Math.abs(view.x - cx) > 280 || Math.abs(view.z - cz) > 280) return;
    if (terrain.levelAt(cx, cz) < 8) return;
    const base = terrain.constructionHeightAt(cx, cz);
    if (base === null) return;
    const cover = terrain.uniforms?.winterCover;
    const kit = new Kit(low, village, (x, z) => terrain.constructionHeightAt(x, z) ?? base, !!cover);
    function place(x: number, z: number) {
      const [e, n] = frameToMap(site, x, z);
      kit.point(e, n, site.az);
    }

    kit.withSnow('none', () => {
      place(0, 0);
      kit.grounded(-1, 1, -0.85, 0.85, 0.7, 0x999487);
      // Tapered upright with a turned lip visible above the pedestal.
      const profile = new THREE.Shape();
      profile.moveTo(-0.7, 0.7);
      profile.quadraticCurveTo(-0.2, 1.7, -0.15, 3.05);
      profile.quadraticCurveTo(-0.45, 3.25, -0.62, 2.82);
      profile.quadraticCurveTo(-0.65, 3.66, 0.08, 3.65);
      profile.lineTo(0.45, 3.65);
      profile.lineTo(0.48, 0.7);
      profile.closePath();
      kit.add(new THREE.ExtrudeGeometry(profile, { depth: 0.38, bevelEnabled: false, curveSegments: 6 }), 0x999b94);
    });

    place(9, -1);
    kit.grounded(-2.5, 2.5, -2, 2, 0.14, timber);
    for (const x of [-2.25, 2.25]) for (const z of [-1.75, 1.75])
      kit.box(0.15, 2.55, 0.15, x, 1.4, z, timber);
    kit.roof({ a0: -2.5, a1: 2.5, w: 2, eave: 2.7, rise: 1.05, alongX: true, hip0: true, hip1: true, color: 0x645e54, tex: null });

    for (const [i, colour] of [0x3575ae, 0xe7bb41, 0x388e88].entries()) {
      place(-5 + i * 1.45, -2);
      kit.box(0.63, 0.12, 0.66, 0, 0.37, 0, colour);
      for (const x of [-0.24, 0, 0.24]) kit.box(0.21, 0.78, 0.07, x, 0.72, 0.35, colour, { rx: 0.26 });
      for (const x of [-0.36, 0.36]) {
        kit.box(0.13, 0.08, 0.68, x, 0.55, 0, colour);
        kit.box(0.09, 0.52, 0.1, x, 0.26, -0.22, colour);
        kit.box(0.1, 0.41, 0.11, x, 0.2, 0.22, colour);
      }
    }
    place(4, 2);
    kit.box(1.8, 0.1, 0.78, 0, 0.76, 0, timber);
    for (const sign of [-1, 1]) {
      kit.box(1.8, 0.08, 0.25, 0, 0.43, sign * 0.61, timber);
      for (const x of [-0.62, 0.62]) kit.box(0.1, 0.85, 0.11, x, 0.37, sign * 0.39, timber, { rx: -sign * 0.44 });
    }
    place(-6, 3);
    kit.grounded(-0.8, 0.8, -0.4, 0.4, 0.45, timber);
    kit.box(1.44, 0.05, 0.65, 0, 0.46, 0, 0x514737);
    place(0, 0);
    for (let x = -10; x <= 14; x += 3) {
      const z = 6, y = kit.ground(x, z);
      kit.box(0.16, 1.13, 0.16, x, y + 0.53, z, timber);
      if (x === 14) break;
      const dy = kit.ground(x + 3, z) - y;
      for (const h of [0.43, 0.91]) kit.box(Math.hypot(3, dy), 0.13, 0.09, x + 1.5, y + dy / 2 + h, z, timber, { rz: Math.atan2(dy, 3) });
    }
    for (let x = -16; x < -10; x += 2) for (let z = 2; z < 10; z += 2) {
      kit.facet([[x,z],[x,z+2],[x+2,z+2],[x+2,z]].map(([a,b]) => v(a, kit.ground(a,b) + 0.06, b)), 0x999185);
    }
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (cover) snowRoof(material, cover);
    scene.add(mergeKit(kit, 'waterfront-park', () => material));
    built = true;
  };
}
