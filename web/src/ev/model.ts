import * as THREE from 'three';
import { Mesher, type RGB } from '../yard-kit';
import type { Rig } from '../vehicle-spec';
import { artTag } from '../art-tags';
import { reflectSky } from '../vehicle-reflections';
import type { EngineProfile } from '../engine-sound-rules';
import { EV_SPEC } from './spec';

/**
 * The electric sports car, named for les suêtes, the south-east winds of western Cape Breton. A narrow glass canopy sits
 * well forward between four high wheel crests and runs back to a point. Two pale sails stand on the tail. A red line
 * runs up each one and across between them, so the car reads as a U from behind. The driver sits in the middle. An invented car: no badge and no maker.
 */
export const EV_ENGINE: EngineProfile = {
  // One gear, straight to the wheels: silent at rest, and a clear note that climbs with the speed. It sings under regen too.
  idle: 0, redline: 14500, pulses: 4, gears: [63], wave: 'triangle', level: .15, bright: 1.2, upper: .22, ceiling: 2600, rasp: 1.5, tyres: 1.05, flare: .35,
  direct: true, overrun: .55,
};

export const LUPIN = 0x8a62d8;
const dark: RGB = [.02, .021, .027], carbon: RGB = [.035, .036, .043], cloth: RGB = [.30, .27, .25], copper: RGB = [.62, .27, .12], rubber: RGB = [.02, .021, .023], canvas: RGB = [.84, .82, .76], steel: RGB = [.3, .31, .33];
const { wheelbase, track, wheelRadius: R, halfWidth: W } = EV_SPEC;
const L = 2.22, AXLE = wheelbase / 2;

/** A smooth curve through a few points [z, value]. */
const curve = (points: readonly (readonly [number, number])[]) => (z: number): number => {
  let i = 1; while (i < points.length - 1 && points[i][0] < z) i++;
  const p = (k: number) => points[Math.min(points.length - 1, Math.max(0, k))], [za, a] = p(i - 1), [zb, b] = p(i), h = zb - za, t = Math.min(1, Math.max(0, (z - za) / h));
  const slope = (k: number) => k <= 0 || k >= points.length - 1 ? 0 : (p(k + 1)[1] - p(k - 1)[1]) / (p(k + 1)[0] - p(k - 1)[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * slope(i - 1) + (3 * t2 - 2 * t3) * b + (t3 - t2) * h * slope(i);
};
/** Half width, the crest over the wheels, and the deck in the middle of the car. */
export const plan = curve([[-L, .60], [-2.1, .80], [-1.85, .91], [-AXLE, W - .005], [-.75, .90], [.1, .865], [.8, .92], [AXLE, W], [1.95, .92], [L, .80]]);
export const crest = curve([[-L, .50], [-2.0, .655], [-AXLE, .805], [-.8, .745], [0, .70], [.7, .78], [AXLE, .885], [1.9, .87], [L, .83]]);
export const deck = curve([[-L, .47], [-2.0, .565], [-AXLE, .66], [-1.0, .715], [0, .74], [1, .8], [1.8, .83], [L, .80]]);
const FRONT = -1.22, BACK = 1.98;
/** The canopy: half width at its foot, and its height. */
const foot = curve([[FRONT, .50], [-.9, .64], [-.35, .705], [.2, .67], [1, .43], [1.6, .2], [BACK, .012]]);
const peak = (z: number): number => {
  const y = deck(z), t = z < -.12 ? Math.sin(Math.min(1, Math.max(0, (z - FRONT) / (-.12 - FRONT))) * Math.PI / 2) ** .92 : 1 - Math.min(1, (z + .12) / (BACK + .12)) ** 1.75;
  return y + (EV_SPEC.height - .735) * t;
};

function grid(pos: number[], index: number[][]): THREE.BufferGeometry[] {
  const position = new THREE.Float32BufferAttribute(pos, 3), whole = new THREE.BufferGeometry();
  whole.setAttribute('position', position); whole.setIndex(index.flat()); whole.computeVertexNormals();
  return index.map(part => { const g = new THREE.BufferGeometry(); g.setAttribute('position', position); g.setAttribute('normal', whole.getAttribute('normal')); g.setIndex(part); g.computeBoundingSphere(); return g; });
}
const steps = (from: number, to: number, n: number, extra: number[] = []) =>
  [...Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n), ...extra.filter(z => z > from && z < to)].sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > .008);

/** The painted body, one side and the other, with the canopy's hole left open. */
function shell(low: boolean) {
  const open = .425, arches = [-open, -open + .02, -.36, -.25, -.12, 0, .12, .25, .36, open - .02, open];
  const zs = steps(-L, L, low ? 26 : 52, [FRONT, ...[-1, 1].flatMap(s => arches.map(d => s * AXLE + d))]), pos: number[] = [], paint: number[] = [], skirt: number[] = [], ROW = 10;
  for (const s of [-1, 1]) for (const z of zs) {
    const w = plan(z), top = crest(z), mid = deck(z), away = Math.abs(Math.abs(z) - AXLE);
    // The front wheels stand open. A skirt covers the upper half of each back wheel.
    const lip = away >= open ? 0 : z < 0 ? R + .02 + Math.sqrt(open * open - away * away) : .2 + (.5 - .2) * (1 - (away / open) ** 4);
    const sill = Math.max(.17 + .05 * Math.max(0, Math.abs(z) - 1.75), Math.min(lip, top - .05)), up = (y: number, k: number) => Math.max(y, sill + .004 * k);
    const inner = z > FRONT && z < BACK ? foot(z) : 0, ridge = w * .83, rise = (x: number) => mid + (top - mid) * Math.min(1, x / ridge) ** 2.4;
    const row = [[w - .07, sill], [w - .02, up(.27, 1)], [w - .004, up(.40, 2)], [w, up(Math.min(.54, top - .12), 3)], [w * .985, up(top - .075, 4)], [w * .935, up(top - .02, 5)], [ridge, top],
      [(ridge * 2 + inner) / 3, rise((ridge * 2 + inner) / 3)], [(ridge + inner * 2) / 3, rise((ridge + inner * 2) / 3)], [inner, rise(inner)]];
    for (const [x, y] of row) pos.push(s * x, y, z);
  }
  for (const s of [0, 1]) for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < ROW; j++) {
    const a = (s * zs.length + i) * ROW + j, b = a + ROW, quad = s ? [a, b + 1, b, a, a + 1, b + 1] : [a, b, b + 1, a, b + 1, a + 1];
    (j < 1 ? skirt : paint).push(...quad);
  }
  return { zs, parts: grid(pos, [paint, skirt]) };
}
/** The glass from the nose of the canopy to its point, with a solid dark roof and a painted spine. */
function canopy(low: boolean) {
  const zs = steps(FRONT, BACK, low ? 20 : 38, [-.3, .5, .95]), n = low ? 12 : 20, pos: number[] = [], glass: number[] = [], roof: number[] = [], spine: number[] = [];
  for (const z of zs) {
    const w = foot(z), y = deck(z) + (crest(z) - deck(z)) * Math.min(1, w / (plan(z) * .83)) ** 2.4, top = Math.max(y, peak(z));
    for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, c = Math.cos(a); pos.push(Math.sign(c) * w * Math.abs(c) ** .86, y + (top - y) * Math.sin(a) ** .82, z); }
  }
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j, b = a + n + 1, z = (zs[i] + zs[i + 1]) / 2, across = Math.abs(j + .5 - n / 2) / (n / 2);
    (z > .95 ? spine : z > -.3 && z < .95 && across < .42 ? roof : glass).push(a, b + 1, b, a, a + 1, b + 1);
  }
  return grid(pos, [glass, roof, spine]);
}
/** A sail on the tail: a thin curved blade that leans in. `edge` gives only its back edge, for the red line. */
function sail(m: Mesher, s: number, k: RGB, edge = false) {
  const low = [[.98, .845], [1.3, .88], [1.62, .875], [1.95, .865], [2.17, .84]], high = [[1.0, .855], [1.40, .96], [1.74, 1.08], [2.06, 1.20], [2.33, 1.30]];
  const x = (z: number, y: number, side: number) => s * (plan(Math.min(z, L)) * .86 - (y - .86) * .22 + side * .017);
  const at = ([z, y]: number[], side: number) => [x(z, y, side), y, z];
  if (edge) { const [a, b] = [low[4], high[4]].map(([z, y]) => [z + .006, y - .004]); m.quad([at(a, -1), at(a, 1), at(b, 1), at(b, -1)], k); m.quad([at(b, -1), at(b, 1), at(a, 1), at(a, -1)], k); return; }
  for (let i = 0; i < 4; i++) for (const side of [-1, 1]) m.quad([at(low[i], side), at(low[i + 1], side), at(high[i + 1], side), at(high[i], side)], k);
  for (let i = 0; i < 4; i++) m.quad([at(high[i], -1), at(high[i + 1], -1), at(high[i + 1], 1), at(high[i], 1)], k);
  m.quad([at(low[4], -1), at(low[4], 1), at(high[4], 1), at(high[4], -1)], k);
}

export function buildEV(low: boolean): Rig {
  const root = new THREE.Group(), body = new THREE.Group(), driverEye = new THREE.Object3D();
  root.name = 'Suete EV'; root.rotation.order = 'YXZ'; root.add(body);
  driverEye.position.set(0, 1.045, -.16); body.add(driverEye);
  const paint = new THREE.MeshStandardMaterial({ color: LUPIN, metalness: .34, roughness: .27, side: THREE.DoubleSide });
  artTag(paint, 'car');
  const satin = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .08, roughness: .78, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: 0x15161b, metalness: .3, roughness: .22, side: THREE.DoubleSide });
  const glazing = new THREE.MeshStandardMaterial({ color: 0x2b3d49, metalness: .25, roughness: .07, transparent: true, opacity: .52, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  reflectSky(paint, black, glazing);
  const { parts: [skin, skirt] } = shell(low), [glass, roof, spine] = canopy(low);
  const window = new THREE.Mesh(glass, glazing); window.name = 'EV glass'; window.renderOrder = 2;
  body.add(new THREE.Mesh(skin, paint), new THREE.Mesh(spine, paint), new THREE.Mesh(skirt, black), new THREE.Mesh(roof, black), window);

  const trim = new Mesher(), white = new Mesher(), red = new Mesher(), ends = new Mesher();
  for (const s of [-1, 1]) {
    sail(trim, s, canvas); sail(red, s, [1, 1, 1], true);
    // Copper along the sill, from wheel to wheel, and a dark blade under it.
    for (let i = 0; i < 8; i++) { const a = -.9 + i * .225, b = a + .225; trim.quad([[s * (plan(a) + .001), .262, a], [s * (plan(b) + .001), .262, b], [s * (plan(b) + .001), .284, b], [s * (plan(a) + .001), .284, a]], copper); }
    trim.box(s * .84, .165, 0, .14, .05, 1.9, carbon, false);
    // Slim lamps that start at the nose and turn up over the crest.
    const lamp = [[.30, -L + .005, .478], [.58, -L + .01, .497], [.73, -2.13, .565], [.80, -1.99, .655], [.815, -1.8, .735]];
    for (let i = 0; i + 1 < lamp.length; i++) { const [x, z, y] = lamp[i], [u, v, w] = lamp[i + 1]; white.quad([[s * x, y, z - .012], [s * u, w, v - .012], [s * u, w + .026, v - .004], [s * x, y + .026, z - .004]], [1, 1, 1]); }
    // Dark liners keep daylight out of the arches.
    for (const end of [-1, 1]) { trim.box(s * .60, end < 0 ? .38 : .44, end * AXLE, .03, end < 0 ? .46 : .54, .9, dark, false); trim.box(s * .8, .725, end * AXLE, .2, .02, .42, dark, false); }
    // Two low seats behind the driver, one each side.
    trim.box(s * .4, .46, .3, .3, .16, .46, cloth, false); trim.at(s * .33, .68, .6, 0, .34); trim.box(0, 0, 0, .3, .42, .1, cloth, false); trim.at(0, 0, 0);
  }
  // Floor, the driver's seat in the middle, and a low shelf under the glass.
  trim.box(0, .2, 0, 1.5, .07, 4.1, dark, false); trim.box(0, .3, .1, 1.3, .12, 1.9, carbon, false);
  trim.box(0, .5, -.06, .5, .16, .5, cloth, false); trim.at(0, .78, .27, 0, .3); trim.box(0, 0, 0, .48, .58, .12, cloth, false); trim.box(0, .36, .02, .27, .15, .09, copper, false); trim.at(0, 0, 0);
  trim.box(0, .68, -.92, .96, .07, .34, dark, false); trim.cyl(0, .77, -.66, .155, .03, carbon, 'z', 16);
  // The flat nose and the tail, closed. An open throat under the tail line lets the air out.
  for (const end of [-1, 1]) {
    const z = end * L, n = 12, w = plan(z), y = (x: number) => deck(z) + (crest(z) - deck(z)) * Math.min(1, Math.abs(x) / (w * .83)) ** 2.4 - .002;
    for (let i = 0; i < n; i++) { const a = -w + 2 * w * i / n, b = a + 2 * w / n; ends.quad([[a, .22, z], [b, .22, z], [b, y(b), z], [a, y(a), z]], [1, 1, 1]); }
  }
  trim.box(0, .285, -L - .006, .96, .11, .03, dark, false); trim.box(0, .165, -2.08, 1.24, .03, .34, carbon, false);
  trim.box(0, .665, L + .002, 1.34, .12, .012, dark, false); trim.box(0, .29, L - .02, 1.42, .2, .06, carbon, false); for (const x of [-.45, -.15, .15, .45]) trim.box(x, .2, L - .1, .022, .15, .3, carbon, false);
  trim.box(0, .475, L + .004, .44, .12, .012, steel, false);   // a plain plate: no letters
  // The red line runs right across, from one sail to the other.
  red.box(0, .775, L + .008, 1.50, .024, .02, [1, 1, 1], false);
  const lens = new THREE.MeshStandardMaterial({ color: 0xe8ecee, metalness: .1, roughness: .2, side: THREE.DoubleSide }); lens.name = 'Head lamp';   // night.ts aims the beams from these
  const tail = new THREE.Mesh(red.geometry(), new THREE.MeshStandardMaterial({ color: 0xb40a08, emissive: 0xff1408, emissiveIntensity: .5, side: THREE.DoubleSide }));
  body.add(new THREE.Mesh(trim.geometry(), satin), new THREE.Mesh(white.geometry(), lens), tail, new THREE.Mesh(ends.geometry(), paint));

  // Closed covers with five turned blades, so a rolling wheel shows.
  const rim = new Mesher(), n = low ? 16 : 28;
  rim.cyl(0, 0, 0, R, .24, rubber, 'x', n);
  for (const s of [-1, 1]) {
    rim.cyl(s * .117, 0, 0, R * .8, .012, steel, 'x', n); rim.cyl(s * .122, 0, 0, R * .74, .012, carbon, 'x', n); rim.cyl(s * .13, 0, 0, .045, .012, copper, 'x', 12);
    for (let i = 0; i < 5; i++) { rim.at(s * .13, 0, 0, 0, i * Math.PI * 2 / 5); rim.box(0, R * .42, .03, .008, R * .58, .05, steel, false); }
    rim.at(0, 0, 0);
  }
  const wheelGeometry = rim.geometry();
  const axle = (s: number, z: number) => {
    const pivot = new THREE.Group(), wheel = new THREE.Mesh(wheelGeometry, satin);
    pivot.position.set(s * track / 2, R, z * AXLE); pivot.add(wheel); root.add(pivot);
    return { pivot, wheel };
  };
  const fl = axle(-1, -1), fr = axle(1, -1), rl = axle(-1, 1), rr = axle(1, 1);
  return { root, body, driverEye, wheels: { fl: fl.wheel, fr: fr.wheel, rl: rl.wheel, rr: rr.wheel }, steer: { fl: fl.pivot, fr: fr.pivot }, brakeLights: [tail] };
}
