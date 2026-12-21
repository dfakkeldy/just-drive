import * as THREE from 'three';
import { BRIDGE, DECK, FUNNEL } from './ferry-deck';

// Draw the bow wave, wash along the hull and twin screw tracks in one pass on
// the real sea. Distances are metres along the hull. Foam runs aft as we sail.
function wash() {
  const sheet = new THREE.PlaneGeometry(56, 178).rotateX(-Math.PI / 2).translate(0, 0, 39);
  const paint = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { travel: { value: 0 }, power: { value: 0 } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 deck;
      void main() {
        deck = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float travel, power;
      varying vec2 deck;
      float drop(vec2 p) {
        vec3 v = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
        v += dot(v, v.yzx + 33.33);
        return fract((v.x + v.y) * v.z);
      }
      float eddies(vec2 p) {
        vec2 cell = floor(p), f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(drop(cell), drop(cell + vec2(1,0)), f.x),
                   mix(drop(cell + vec2(0,1)), drop(cell + vec2(1,1)), f.x), f.y);
      }
      void main() {
        float x = abs(deck.x), z = deck.y;
        float front = z + 46.0, aft = max(z - 43.0, 0.0);
        if (x > 10.0 + front * 0.07 + aft * 0.17 || (x < 5.8 && abs(z) < 40.0)) discard;
        float run = z - travel + (smoothstep(-1.5, 1.5, deck.x) - 0.5) * 3.0;
        float wave = 0.23 * sin(run * 1.35) + 0.14 * sin(2.4 * run + x);
        vec2 p = vec2(deck.x, run * 0.62);
        float streak = eddies(p * 0.96) * 0.63 + eddies(p * 2.7 + wave) * 0.37;
        float bow = min(7.6 + front * 0.044, 3.1 + 0.91 * front);
        float side = x - bow - wave - aft * 0.17 - 0.49 * streak;
        float edge = 1.0 - smoothstep(0.08, 0.18, abs(side));
        float swell = (1.0 - smoothstep(-0.9, 0.0, side)) * smoothstep(-4.7, -1.35, side);
        float prop = abs(x - 2.85 - wave - aft * 0.065);
        float churn = (1.0 - smoothstep(0.4, 2.8 + aft * 0.085, prop)) * smoothstep(0.0, 2.2, aft);
        float surface = max(churn, swell);
        float froth = smoothstep(0.83, 0.89, streak + 0.37 * surface);
        float rim = max(edge, froth * surface);
        float fade = (1.0 - smoothstep(12.0, 83.0, aft)) * smoothstep(-2.0, 0.0, front);
        float opacity = max(surface * (0.4 + streak), rim) * fade * power;
        if (opacity < 0.015) discard;
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(mix(vec3(0.13, 0.75, 0.63), vec3(1.0, 0.965, 0.77), rim), opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(sheet, paint);
  mesh.name = 'Scotia II • wash';
  return mesh;
}

export function ferryWater(parent: THREE.Group) {
  const water = wash();
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.12, 12, 2),
    new THREE.MeshBasicMaterial({ color: 0xef4029, side: THREE.DoubleSide }));
  pennant.position.set(0, BRIDGE.height + 6.23, (BRIDGE.fore + BRIDGE.aft) / 2);
  pennant.frustumCulled = false;
  pennant.name = 'Scotia II • pennant';
  const steam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7),
    new THREE.MeshBasicMaterial({ color: 0xfff0cc }), 24);
  steam.name = 'Scotia II • steam';
  const puff = new THREE.Matrix4();
  steam.frustumCulled = false;
  parent.add(water, steam, pennant);
  let travel = 0, power = 0;
  return (dt: number, time: number, speed: number, heave: number) => {
    power += (Math.min(1, speed / 5) - power) * (1 - Math.exp(-dt * 2.2));
    travel += dt * (speed * 0.85 + 1.1);
    water.position.y = -DECK.freeboard + 0.056 - heave;
    water.visible = power > 0.015;
    water.material.uniforms.travel.value = travel;
    water.material.uniforms.power.value = power;
    const { position, uv } = pennant.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i) - 0.5, f = 7 * u - 4 * time;
      const reach = u * (v === 0 ? 2 : 2.85);
      position.setXYZ(i, 0.44 * reach + 0.31 * u * Math.sin(f), 1.12 * v + u * (0.13 * Math.sin(f + 1) - 0.21), reach);
    }
    position.needsUpdate = true;
    for (let i = 0; i < steam.count; i++) {
      const s = i < 12 ? -1 : 1;
      const t = (i / 12 + time * 0.131 + s * 0.03 + 1) % 1;
      const r = Math.sin(t * Math.PI) * (0.93 + 1.35 * t);
      puff.makeScale(r, r * 0.7, r * 1.45);
      puff.setPosition(s * FUNNEL.x + t * 4, 18.1 + t * 6 + 0.25 * Math.sin(i * 7),
        FUNNEL.z + t * 19);
      steam.setMatrixAt(i, puff);
    }
    steam.instanceMatrix.needsUpdate = true;
  };
}
