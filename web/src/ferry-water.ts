import * as THREE from 'three';
import { DECK, FUNNEL } from './ferry-deck';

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
      void main() {
        float x = abs(deck.x), z = deck.y;
        float front = z + 46.0, aft = max(z - 43.0, 0.0);
        float run = z - travel + sign(deck.x) * 1.5;
        float wave = 0.3 * sin(run * 1.6) + 0.19 * sin(4.1 * run + x * 1.7);
        float bow = min(7.6 + front * 0.056, 4.1 + 0.78 * front);
        float side = x - bow - wave - aft * 0.17;
        float streak = sin(2.7 * run + 6.0 * x) + 0.62 * sin(8.0 * run - 4.7 * x);
        float edge = 1.0 - smoothstep(0.02, 0.18, abs(side));
        float swell = (1.0 - smoothstep(-1.3, 0.0, side)) * smoothstep(-4.3, -1.5, side);
        float foam = smoothstep(0.7, 1.1, streak) * swell;
        float churn = 1.0 - smoothstep(0.9, 2.3 + aft * 0.12, abs(x - 2.85 - wave - aft * 0.047));
        churn *= smoothstep(0.0, 2.0, aft);
        float flecks = smoothstep(0.63, 0.89, streak) * churn;
        float surface = max(churn * 0.8, swell);
        float rim = max(edge, max(foam, flecks));
        float fade = (1.0 - smoothstep(12.0, 83.0, aft)) * smoothstep(-2.0, 0.0, front);
        float opacity = max(surface * 0.82, rim) * fade * power;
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
  const steam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7),
    new THREE.MeshBasicMaterial({ color: 0xfff0cc }), 24);
  steam.name = 'Scotia II • steam';
  const puff = new THREE.Matrix4();
  steam.frustumCulled = false;
  parent.add(water, steam);
  let travel = 0, power = 0;
  return (dt: number, time: number, speed: number, heave: number) => {
    power += (Math.min(1, speed / 5) - power) * (1 - Math.exp(-dt * 2.2));
    travel += dt * (speed * 0.85 + 1.1);
    water.position.y = -DECK.freeboard + 0.056 - heave;
    water.visible = power > 0.015;
    water.material.uniforms.travel.value = travel;
    water.material.uniforms.power.value = power;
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
