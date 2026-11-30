/**
 * Christmas decorations for the Port Hood Mail Depot exterior, using the exact same frame math as depot.ts
 * (`frameToMap(DEPOT_FRAME, ...)`) and the shared Christmas DisplayAccumulator (zero real business names or logos).
 */
import * as THREE from 'three';
import { DEPOT_DOCK, DEPOT_FRAME, DEPOT_HALL, DEPOT_OFFICE, type DepotSite } from '../depot-site';
import { frameToMap } from '../site-kit';
import { DisplayAccumulator, type ExtraNightLamp } from './display-builder';
import type { Vec3 } from './placement';

/** Convert depot-local (lx, ly, lz) into world coordinates matching site-kit.ts Kit.at(DEPOT_FRAME, 0). */
export function depotLocalToWorld(
  village: readonly [number, number],
  baseY: number,
  lx: number,
  ly: number,
  lz: number,
): Vec3 {
  const [e, n] = frameToMap(DEPOT_FRAME, lx, lz);
  return { x: e - village[0], y: baseY + ly, z: village[1] - n };
}

/** Emit Port Hood Mail Depot's exterior Christmas lights, canopy garland, door wreaths, flanking trees and dock pool. */
export function emitDepotChristmas(
  acc: DisplayAccumulator,
  site: Pick<DepotSite, 'village' | 'centre'>,
  baseY: number,
  groundAt: (x: number, z: number) => number,
): void {
  const toWorld = (lx: number, ly: number, lz: number) => depotLocalToWorld(site.village, baseY, lx, ly, lz);
  const [, front, north, south] = DEPOT_HALL;
  const [, dx1, dz0, dz1] = DEPOT_DOCK;
  const [, ofr, on, os] = DEPOT_OFFICE;

  // Outward normal of the front (+x) wall in world space from frameToMap.
  const [e0, n0] = frameToMap(DEPOT_FRAME, 0, 0);
  const [e1, n1] = frameToMap(DEPOT_FRAME, 1, 0);
  const fn: Vec3 = { x: e1 - e0, y: 0, z: -(n1 - n0) };

  // 1. Hall front eave red & green chase lights (y = 4.32 along Highway 19 facade).
  acc.emitString(
    toWorld(front + 0.45, 4.32, north - 0.3),
    toWorld(front + 0.45, 4.32, south + 0.3),
    { palette: 'red-green', pattern: 'chase', speed: 0.9, spacing: 0.55, size: 1.15, droop: 0.04 },
    0.5, false, acc.low ? 1.25 : 1.0, true,
  );

  // 2. Loading dock canopy fascia warm-white lights + lit evergreen garland with red bows.
  const canA = toWorld(dx1 + 0.40, 2.80, dz0 - 0.15);
  const canB = toWorld(dx1 + 0.40, 2.80, dz1 + 0.15);
  acc.emitString(
    canA, canB,
    { palette: 'warm-white', pattern: 'twinkle', speed: 0.75, spacing: 0.48, size: 1.05, droop: 0.03 },
    1.7, false, acc.low ? 1.25 : 1.0, true,
  );
  acc.emitGarland(canA, canB, true, true, 'warm-white', 'steady', true);

  // 3. Supervisor's office wing front eave lights.
  acc.emitString(
    toWorld(ofr + 0.34, 3.12, on),
    toWorld(ofr + 0.34, 3.12, os + 0.25),
    { palette: 'gold-red', pattern: 'steady', spacing: 0.55, size: 1.0, droop: 0.03 },
    2.4, false, acc.low ? 1.25 : 1.0, true,
  );

  // 4. Festive lit wreaths on the personnel entrance door wall (z = 4.6) and office front.
  acc.emitWreath(toWorld(front + 0.18, 2.05, 4.6), fn, 0.42, '#c81d25', true, 'warm-white', true);
  acc.emitWreath(toWorld(ofr + 0.18, 2.15, 10.1), fn, 0.38, '#c81d25', true, 'warm-white', true);

  // 5. Two wrapped evergreen trees flanking the loading bay and personnel steps.
  for (const [lx, lz, h, seed] of [
    [front + 2.35, 6.25, 2.8, 3.1],
    [dx1 + 1.15, dz0 - 1.1, 2.6, 4.7],
  ] as const) {
    const p = toWorld(lx, 0, lz);
    const gy = groundAt(p.x, p.z);
    acc.emitYardTree(
      { x: p.x, y: Number.isFinite(gy) ? gy : baseY, z: p.z },
      h,
      { palette: 'multicolour', pattern: 'twinkle', speed: 0.85, size: 1.05 },
      true, seed, true,
    );
  }

  // 6. Warm festive light pool over the loading dock at night.
  const pool = toWorld(dx1 + 1.6, 3.1, (dz0 + dz1) * 0.5);
  acc.addLightPool(pool.x, pool.y, pool.z, '#ffd088', 1.15, true);
}

/** Build a standalone THREE.Group for Port Hood Mail Depot's exterior decorations (used when depot loads lazily). */
export function buildDepotChristmasMeshes(
  site: Pick<DepotSite, 'village' | 'centre'>,
  baseY: number,
  groundAt: (x: number, z: number) => number,
  low: boolean,
  nightLevel: number,
): { group: THREE.Group; lightPools: readonly ExtraNightLamp[]; update(t: number): void } {
  const acc = new DisplayAccumulator(low);
  emitDepotChristmas(acc, site, baseY, groundAt);
  const group = new THREE.Group();
  group.name = 'depot-christmas-decor';
  const nightMix = Math.max(0, Math.min(1, nightLevel));
  let bulbMat: THREE.ShaderMaterial | null = null;

  if (acc.bulbPos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.bulbPos, 3));
    geo.setAttribute('bulbColor', new THREE.Float32BufferAttribute(acc.bulbCol, 3));
    geo.setAttribute('bulbSize', new THREE.Float32BufferAttribute(acc.bulbSize, 1));
    geo.setAttribute('bulbPhase', new THREE.Float32BufferAttribute(acc.bulbPhase, 4));
    bulbMat = new THREE.ShaderMaterial({
      name: 'depot-christmas-bulbs',
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 bulbColor;
        attribute float bulbSize;
        attribute vec4 bulbPhase;
        uniform float uTime;
        uniform float uNight;
        varying vec3 vColor;
        varying float vBright;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(-mv.z, 0.5);
          float wave = bulbPhase.x < 0.5 ? 1.0
            : bulbPhase.x < 1.5 ? (0.55 + 0.45 * sin(uTime * bulbPhase.y * 4.5 + bulbPhase.z * 3.1 + bulbPhase.w * 1.7))
            : (mod(bulbPhase.w - floor(uTime * bulbPhase.y * 4.0), 4.0) < 1.5 ? 1.15 : 0.28);
          vColor = bulbColor;
          vBright = wave;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(bulbSize * mix(0.62, 1.45, uNight) * projectionMatrix[1][1] * 450.0 / dist, 3.0, 28.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uNight;
        varying vec3 vColor;
        varying float vBright;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r = dot(c, c);
          if (r > 1.0) discard;
          float core = smoothstep(0.45, 0.0, r);
          float halo = exp(-r * 3.8);
          vec3 col = mix(vColor * (0.85 + 0.45 * core), vColor * (halo * 1.15) + vec3(core * 0.55), uNight);
          gl_FragColor = vec4(col * max(0.35, vBright), mix(smoothstep(0.85, 0.25, r), clamp(halo * 1.2, 0.0, 1.0), uNight));
        }`,
      uniforms: { uTime: { value: 0 }, uNight: { value: nightMix } },
      transparent: true,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, bulbMat);
    pts.name = 'depot-christmas-bulbs';
    pts.frustumCulled = false;
    group.add(pts);
  }
  if (acc.solidPos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.solidPos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.solidCol, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.name = 'depot-christmas-props';
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  if (acc.glowPos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.glowPos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.glowCol, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.name = 'depot-christmas-stars';
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return {
    group,
    lightPools: acc.lightPools,
    update(t: number) { if (bulbMat) bulbMat.uniforms.uTime.value = t; },
  };
}
