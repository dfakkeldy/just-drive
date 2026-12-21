import * as THREE from 'three';
import { Blocks, cream, gold, group, ink, mist, navy, orange, paper, print, red, sea, steel } from './train-paint';
import { clamp, ease, phrase, type Score } from './train-score';
import { directionFromAngles } from './sun';

export interface StageLight {
  sunColor: THREE.Color;
  skyColor: THREE.Color;
  sunDir: THREE.Vector3;
  sunLight: THREE.DirectionalLight;
  skyFill: THREE.HemisphereLight;
  haze: THREE.IUniform<number>;
}

// Drive the game's Poster sky, water and hills together. The host restores the outing's light.
const day = new THREE.Color(3.86, 3.4, 2.72), night = new THREE.Color(.005, .008, .015);
const sky = new THREE.Color(.28, .43, .71), grey = new THREE.Color(.45, .49, .51);
const sunset = new THREE.Color(2.3, 1.34, .64), moon = new THREE.Color(.025, .047, .124);
const high = directionFromAngles(319, 17), low = directionFromAngles(333, 8);
export function stageLight(light: StageLight, s: Score) {
  const dusk = phrase(s.t, 49, 56, 4) + s.sunset;
  light.sunColor.copy(day).lerp(sunset, dusk).lerp(night, s.night);
  light.skyColor.copy(sky).lerp(grey, s.fog).lerp(moon, s.night);
  light.sunDir.copy(high).lerp(low, dusk).normalize();
  // The land reads the uniforms above. Trees, houses and the bandshell read
  // the scene lights instead. The drive's normal weather update is on hold.
  const { sunLight, skyFill } = light;
  sunLight.color.copy(light.sunColor);
  skyFill.color.copy(light.skyColor);
  skyFill.groundColor.setRGB(.22, .2, .15).multiplyScalar(1 - .94 * s.night);
  if (!sunLight.castShadow) sunLight.position.copy(light.sunDir);
  light.haze.value = .000032 + .000242 * s.fog;
}

// A paper silhouette on the real rockfill, facing the ferry. The model is deliberately
// over-scale like a map symbol. At 5 km the windows of a scale coach are sub-pixel.
const route = [
  [622782,5055417], [622920,5055504], [623037,5055618], [623154,5055733],
  [623271,5055848], [623391,5055960], [623531,5056045], [623625,5056078],
];
export function onCauseway(fraction: number) {
  const u = clamp(fraction) * (route.length - 1), i = Math.min(Math.floor(u), route.length - 2);
  const [e, n] = route[i], de = route[i + 1][0] - e, dn = route[i + 1][1] - n;
  return { e: e + de * (u - i), n: n + dn * (u - i), angle: Math.atan2(dn, de) };
}

export function causeway(parent: THREE.Group, village: readonly [number, number], water: number) {
  const bridge = new Blocks();
  for (let i = 1; i < route.length; i++) {
    const [e, n] = route[i - 1], de = route[i][0] - e, dn = route[i][1] - n;
    const length = Math.hypot(de, dn);
    bridge.at(e - village[0], water, village[1] - n, Math.atan2(dn, de));
    bridge.block(length / 2, 6, 0, length + 6, 17, 32, navy);
    bridge.block(length / 2, 16, 0, length + 6, 4, 32, mist);
  }
  bridge.part(parent, 'Canso Causeway • rockfill');
  const line = group(parent, 'Night train');
  const cars = Array.from({ length: 6 }, (_, i) => {
    const m = new Blocks();
    if (!i) {
      m.block(2, 21, 0, 122, 23, 24, ink);
      m.block(-31, 49, 0, 53, 47, 23, navy);
      m.block(-31, 54, 13, 27, 21, 4, gold);
      m.block(-31, 76, 0, 68, 8, 29, ink);
      m.block(28, 40, 0, 72, 33, 25, steel);
      m.block(42, 66, 0, 14, 32, 24, ink);
      m.block(42, 82, 0, 30, 11, 24, ink);
      m.cyl(68, 42, 7, 14, 22, cream, 'z', 8);
      for (let k = 0; k < 7; k++) {
        m.cyl(41 - k * 24, 112 + Math.sin(k) * 7 + k * 9, 0, 14 + k * 3, 4, k > 4 ? mist : paper, 'z', 10);
      }
    } else {
      m.block(0, 36, 0, 130, 58, 25, i % 2 ? red : sea);
      m.block(0, 69, 0, 136, 10, 25, navy);
      m.block(0, 22, 0, 128, 5, 28, orange);
      for (const x of [-45, -15, 15, 45]) m.block(x, 44, 0, 24, 23, 32, gold);
    }
    for (const x of [-42, 42]) m.cyl(x, 12, 0, 14, 32, ink, 'z', 8);
    return m.part(line, i ? 'Lit carriage' : 'Engine');
  });
  return (s: Score) => {
    const run = (s.t - 59.53) / 5.69;
    line.visible = run >= 0 && run <= 1.74;
    if (!line.visible) return;
    cars.forEach((car, i) => {
      const u = run - i * .131;
      car.visible = u > 0 && u < 1;
      if (!car.visible) return;
      const p = onCauseway(u);
      car.rotation.y = p.angle;
      car.position.set(p.e - village[0], water + 18, village[1] - p.n);
      car.scale.y = 1.86 * ease(u, 0, .052) * (1 - ease(u, .95, 1));
    });
  };
}

// At midnight the sun becomes a pocket watch.
// Like the sun, it stays in the sky when the player turns away.
export function pocketWatch(parent: THREE.Group) {
  const face = group(parent, 'One minute short');
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(2048, 2048), new THREE.MeshBasicMaterial({
    map: print(512, 512, g => {
      g.translate(256, 256);
      const circle = (r: number, color: string) => {
        g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      };
      circle(254, '#10253a'); circle(244, '#ffb732'); circle(232, '#091929'); circle(225, '#fff0bd');
      g.fillStyle = '#10253a';
      for (let i = 0; i < 60; i++) {
        g.rotate(Math.PI / 30);
        if (i % 5) g.fillRect(-2, -213, 4, 13);
        else g.fillRect(-4, -213, 8, 23);
      }
      g.font = '900 58px Georgia, serif'; g.textAlign = 'center';
      g.fillText('12', 0, -128); g.fillText('6', 0, 174);
      g.fillText('3', 153, 19); g.fillText('9', -153, 19);
    }), alphaTest: .5,
  }));
  face.add(disc);
  const dial = new Blocks();
  dial.block(0, 192, 4, 52, 392, 4, ink);
  dial.cyl(0, 0, 16, 68, 8, ink, 'z', 16);
  dial.cyl(0, 0, 25, 36, 8, gold, 'z', 16);
  dial.part(face, 'Hour hand');
  const minute = new Blocks();
  minute.block(0, 344, 10, 23, 688, 8, red);
  const hand = minute.part(face, 'Minute hand');
  const dir = directionFromAngles(319, 17);
  face.position.copy(dir);
  face.lookAt(0, 0, 0);
  return (s: Score, eye: THREE.Vector3) => {
    face.visible = s.night > 0;
    if (!face.visible) return;
    face.position.copy(eye).addScaledVector(dir, 7900);
    face.scale.setScalar(s.night);
    hand.rotation.z = (2 - ease(s.t, 58.98, 59.14)) * Math.PI / 30;
  };
}

const deep = new THREE.Color(.16, .24, .42), amber = new THREE.Color(1, .7, .53);
const footlights = new THREE.Color(.83, .61, .45);
const white = new THREE.Color(1, 1, 1);
export function deckLight(root: THREE.Group, stage: THREE.Group) {
  const lit = new Set<THREE.Material>();
  stage.traverse(item => { if (item instanceof THREE.Mesh) lit.add(item.material); });
  const colours: { colour: THREE.Color; base: THREE.Color; onStage: boolean }[] = [];
  root.traverse(item => {
    if (item instanceof THREE.Mesh && item.material instanceof THREE.MeshBasicMaterial && item.name !== 'Warm windows') {
      const colour = item.material.color;
      colours.push({ colour, base: colour.clone(), onStage: lit.has(item.material) });
    }
  });
  const tint = new THREE.Color(), band = new THREE.Color();
  return (s: Score) => {
    tint.copy(white).lerp(deep, s.night).lerp(amber, s.sunset);
    band.copy(tint).lerp(footlights, s.night);
    for (const { colour, base, onStage } of colours) colour.copy(base).multiply(onStage ? band : tint);
  };
}
