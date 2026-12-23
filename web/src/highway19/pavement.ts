import * as THREE from 'three';
import type { SceneRoad } from '../road-scene-rules';
import type { Terrain } from '../terrain';
import { sequence } from './stretch';

// Worn asphalt. One repeating sheet of crushed aggregate and wandering tar repairs.
// V runs along the highway. The terrain's signed distance keeps the wear under the wheels.
function asphalt() {
  const rand = sequence(1978);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  const pixels = c.createImageData(512, 1024);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const stone = 105 + 65 * (rand() + rand() - 1) + (rand() < .06 ? 53 : 0);
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = stone;
    pixels.data[i + 3] = 255;
  }
  c.putImageData(pixels, 0, 0);
  for (let i = 0; i < 65; i++) {
    let x = rand() * 512, y = rand() * 1024;
    const cross = i % 5 === 0, length = 10 + rand() * (cross ? 105 : 38);
    c.beginPath(); c.moveTo(x, y);
    for (let j = 0; j < length; j++) {
      x += cross ? 5 : rand() * 7 - 3.5; y += cross ? rand() * 6 - 3 : 5;
      c.lineTo(x, y);
      if (rand() < .1) {
        c.lineTo(x + 8, y + 4); c.lineTo(x + 10, y + 9); c.moveTo(x, y);
      }
    }
    c.lineWidth = 3.8; c.strokeStyle = '#211f1e32'; c.stroke();
    c.lineWidth = i % 4 ? .85 : 2; c.strokeStyle = '#151318a6'; c.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export function pave(terrain: Terrain, road: SceneRoad) {
  const map = asphalt();
  // X increases throughout this stretch. The two end planes are perpendicular to the road.
  const ends = [0, 1000].map(s => {
    const p = { x: 0, z: 0, heading: 0 };
    road.at(s, 0, p);
    const dx = Math.sin(p.heading), dz = -Math.cos(p.heading);
    return new THREE.Vector3(dx, dz, -dx * p.x - dz * p.z);
  });
  // Along this one-kilometre section the only highway in the valley is 19.
  const patch = /* glsl */ `
    vec3 mhPoint = vec3(p, 1.);
    float mhRange = min(dot(mhStart, mhPoint), -dot(mhEnd, mhPoint));
    float mhAlong = dot(p, vec2(.848,-.53));
    float mhSide = dot(p, vec2(.53,.848));
    if (rkind == 1. && mhRange > 0. && abs(mhSide-80.) < 64. && dist < 185.) {
      float nearRoad = smoothstep(0.,12.,mhRange) * (1.-smoothstep(75.,185.,dist));
      float lane = abs(rdist - rhalf*.49);
      float track = 1.-smoothstep(.08,.49,abs(lane-.76)+.075*(grit-.5));
      float seam = 1.-smoothstep(.012,.04+aa,abs(lane-.22+.07*vnoise(p*.48)));
      vec2 st = vec2(rsigned/8. + .5, mhAlong/16.);
      float chip = texture2D(mhStone,st).r;
      float fleck = texture2D(mhStone,st*3.47).r;
      float patina = vnoise(p*.23)+.48*vnoise(p*.91);
      float grain = .54 + .81*chip + .34*fleck;
      float pale = .106 + .048*patina - .023*track - .018*seam;
      vec3 worn = vec3(1.,.92,.84)*pale*grain;
      float ragged = .11*(grit-.5)+.06*(speck-.5);
      float rim = smoothstep(rhalf-.26,rhalf+.05,rdist+ragged);
      worn = mix(worn, gravel*grain,rim*.78);
      // Preserve the baked line choices and breaks at junctions.
      float paint = smoothstep(.16,.31,surface.r);
      vec3 stripe = surface * (.63+.57*grain);
      float scuff = smoothstep(.15,.33,chip*.71+.29*grit);
      surface = mix(surface,mix(worn,stripe,paint*scuff),nearRoad);
      gravel *= mix(1.,grain*(.72+grit*.6),nearRoad);
    }
`;
  const anchor = '    float hole = rdist < rhalf';
  function install(child: THREE.Object3D) {
    if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.ShaderMaterial)) return;
    const m = child.material;
    if (!m.fragmentShader.includes(anchor) || m.uniforms.mhStone) return;
    m.fragmentShader = 'uniform sampler2D mhStone;\nuniform vec3 mhStart, mhEnd;\n' + m.fragmentShader.replace(anchor, patch + anchor);
    Object.assign(m.uniforms, { mhStone: { value: map }, mhStart: { value: ends[0] }, mhEnd: { value: ends[1] } });
    m.needsUpdate = true;
  }
  terrain.group.children.forEach(install);
  terrain.group.addEventListener('childadded', e => install(e.child));
}
