import * as THREE from 'three';
import { Mesher, type RGB } from '../yard-kit';
import type { Terrain } from '../terrain';
import type { Vehicle } from '../vehicle';
import { regenBrake, type ElectricDrive } from '../vehicle-spec';
import { driverView } from '../gameplay/cabin';
import { reflectSky } from '../vehicle-reflections';
import { LUPIN, crest, deck, plan } from './model';
import { EV_SPEC } from './spec';

const dark: RGB = [.016, .017, .022], shelf: RGB = [.05, .05, .058], cloth: RGB = [.18, .165, .155], copper: RGB = [.55, .25, .11], grip: RGB = [.075, .065, .062];
/** The driver's eye in the car (model.ts): in the middle. */
const EYE = [0, 1.045, -.16] as const;

/** The wheel: flat at the top and the bottom, so the whole display stays in view. */
function yoke(low: boolean) {
  const root = new THREE.Group(); root.name = 'EV steering wheel'; root.position.set(0, -.36, -.56);
  const shape = new THREE.CatmullRomCurve3([[-.185, .03], [-.165, .105], [-.09, .118], [0, .116], [.09, .118], [.165, .105], [.185, .03], [.18, -.06], [.12, -.118], [0, -.125], [-.12, -.118], [-.18, -.06]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'catmullrom', .6);
  const leather = new THREE.MeshStandardMaterial({ color: 0x3a3230, roughness: .6 });
  const m = new Mesher();
  for (const s of [-1, 1]) { m.at(s * .1, -.005, 0, 0, 0, s * .06); m.box(0, 0, 0, .15, .034, .018, dark, false); m.box(s * .012, 0, .011, .05, .016, .004, copper, false); }
  m.at(0, 0, 0); m.cyl(0, 0, .004, .05, .034, grip, 'z', low ? 16 : 28); m.box(0, .116, .019, .012, .03, .006, copper, false);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(shape, low ? 40 : 80, .0155, low ? 7 : 12, true), leather),
    new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .1, side: THREE.DoubleSide })));
  return root;
}

/** The low shelf and the thin hoop of the canopy. There are no corner posts: the glass runs from side to side. */
function surround(low: boolean) {
  const m = new Mesher(), n = 28;
  // The shelf curves round the driver. Its top edge is under the crests, so the road starts close to the car.
  for (let i = 0; i < n; i++) {
    const p = (k: number, r: number, y: number) => { const a = (k / n - .5) * 2.5; return [Math.sin(a) * r, y, .1 - Math.cos(a) * r]; };
    m.quad([p(i, .84, -.50), p(i + 1, .84, -.50), p(i + 1, .84, -.300), p(i, .84, -.300)], shelf);
    m.quad([p(i, .84, -.300), p(i + 1, .84, -.300), p(i + 1, .855, -.292), p(i, .855, -.292)], copper);
    m.quad([p(i, .855, -.292), p(i + 1, .855, -.292), p(i + 1, 1.2, -.335), p(i, 1.2, -.335)], dark);
  }
  m.box(0, -.50, -.72, .32, .24, .14, shelf, false);
  for (const s of [-1, 1]) { m.box(s * .62, -.47, -.2, .16, .1, .9, cloth, false); m.box(s * .54, -.415, -.2, .012, .01, .9, copper, false); }
  m.box(0, -.64, -.45, 2.2, .04, 1.5, dark, false);
  // The hoop, thin enough to look past.
  for (let i = 0; i < n; i++) {
    const p = (k: number, r: number, z: number) => { const a = Math.PI * k / n; return [Math.cos(a) * .80 * r, -.30 + Math.sin(a) ** .8 * .80 * r, z]; };
    m.quad([p(i, 1, -.62), p(i + 1, 1, -.62), p(i + 1, 1.05, -.62), p(i, 1.05, -.62)], dark);
    m.quad([p(i, 1, -.62), p(i + 1, 1, -.62), p(i + 1, 1, -.57), p(i, 1, -.57)], cloth);
  }
  if (!low) m.box(0, .385, -.70, .31, .09, .03, dark, false);   // round the rear view, which the phone does not draw
  return new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .05, side: THREE.DoubleSide }));
}

/** The car's own front, seen over the shelf: two high crests and the low deck between them. */
function front(low: boolean) {
  const pos: number[] = [], index: number[] = [], nz = low ? 12 : 22, nx = low ? 18 : 32;
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) {
    const z = -2.2 + 1.16 * i / nz, w = plan(z), x = w * (j / nx * 2 - 1), ridge = w * .83, a = Math.abs(x), mid = deck(z), top = crest(z);
    const y = a < ridge ? mid + (top - mid) * (a / ridge) ** 2.4 : top - .2 * ((a - ridge) / (w - ridge)) ** 2;
    pos.push(x - EYE[0], y - EYE[1], z - EYE[2]);
    if (i && j) { const d = i * (nx + 1) + j, u = d - nx - 1; index.push(u - 1, d - 1, d, u - 1, d, u); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  const paint = new THREE.MeshStandardMaterial({ color: LUPIN, metalness: .3, roughness: .34, side: THREE.DoubleSide });
  reflectSky(paint);   // as on the body (model.ts): the nose must not change when the view does
  return new THREE.Mesh(g, paint);
}

/** What the long display shows. Power and regen are shares of the most the car can give, -1 to 1. */
export function powerShare(vehicle: Pick<Vehicle, 'speed' | 'airborne'>, throttle: number): number {
  const drive = EV_SPEC.electric as ElectricDrive, v = Math.abs(vehicle.speed);
  if (vehicle.airborne) return Math.max(0, throttle);
  if (throttle * vehicle.speed < 0 && v > .5) return -1;
  // A light pedal still charges the batteries: show what is left of the two.
  return Math.abs(throttle) * Math.min(1, v * EV_SPEC.engineAcceleration / EV_SPEC.enginePower + .12) - regenBrake(drive, v, throttle) / drive.regen * Math.min(1, v);
}
function display(parent: THREE.Group) {
  const canvas = document.createElement('canvas'); canvas.width = 752; canvas.height = 192;
  const ctx = canvas.getContext('2d')!, map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.47, .12), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  face.name = 'EV display'; face.position.set(0, -.252, -.80); face.rotation.x = -.2; parent.add(face);
  let last = '', flow = 0;
  return (vehicle: Vehicle, throttle: number, dt: number) => {
    flow += (powerShare(vehicle, throttle) - flow) * (1 - Math.exp(-dt * 14));
    const speed = String(Math.round(Math.abs(vehicle.speed) * 3.6)), bars = Math.round(flow * 15), gear = vehicle.speed < -.2 ? 'R' : vehicle.speed === 0 ? 'HOLD' : 'D', next = speed + gear + bars;
    if (next === last) return;
    last = next;
    ctx.fillStyle = '#07090d'; ctx.fillRect(0, 0, 752, 192);
    // One line from the middle: copper to the right is power, green to the left is charge.
    for (let i = 0; i < 15; i++) for (const s of [-1, 1]) {
      const on = s < 0 ? i < -bars : i < bars;
      ctx.fillStyle = on ? s < 0 ? '#39e29a' : '#ff9a4a' : '#20242d';
      ctx.fillRect(s < 0 ? 242 - i * 15 : 499 + i * 15, 90 - i * 2, 11, 24 + i * 4);
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#f4f2ea'; ctx.font = '600 118px system-ui'; ctx.fillText(speed, 376, 112);
    ctx.fillStyle = '#a9adba'; ctx.font = '600 30px system-ui'; ctx.fillText(gear === 'D' ? 'km/h' : gear === 'R' ? 'km/h · R' : 'HOLD', 376, 160);
    ctx.font = '600 26px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#39e29a'; ctx.fillText('CHARGE', 30, 42); ctx.textAlign = 'right'; ctx.fillStyle = '#ff9a4a'; ctx.fillText('POWER', 722, 42);
    map.needsUpdate = true;
  };
}

export function cockpit(low: boolean, scene: THREE.Scene, renderer: THREE.WebGLRenderer, terrain: Terrain, car: THREE.Group) {
  const cabin = new THREE.Group(); cabin.name = 'EV driver';
  cabin.add(surround(low), front(low));
  const read = display(cabin);
  return driverView(low, scene, renderer, terrain, car, { cabin, steering: yoke(low), read, side: 0, mirror: [0, .385, -.682, .29] });
}
