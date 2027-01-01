// Highway 19 buildings on both approaches to the village. Local +z faces the road.
import { Face, v, type Kit } from './site-kit';
import type { House } from './judique-village-yards';

type Paint = Kit<never>;
const white = 0xebece5, glass = 0x354b5e, stone = 0x787672, slate = 0x505254;

export function sash(k: Paint, face: Face, x: number, y: number, trim = white, w = 1.06, h = 1.55) {
  k.onWall(face, x, y, w + .2, h + .19, 0, .045, trim);
  k.onWall(face, x, y, w, h, .05, .022, glass);
  if (!k.low) {
    k.onWall(face, x, y, w, .06, .08, .02, white);
    k.onWall(face, x, y - h / 2 - .07, w + .35, .09, .09, .04, trim);
  }
}

function stand(k: Paint) {
  const timber = 0x715549, fascia = 0xafa59a;
  k.grounded(-1.47, 1.47, -1.65, 1.65, .37, 0x473838, null, true);
  for (const side of [-1, 1]) {
    const face = new Face(side > 0 ? 'x+' : 'x-', side * 1.47);
    k.onWall(face, 0, 1.44, 3.3, 2.2, 0, .05, timber);
    k.gable(face, 0, 1.65, 2.54, .54, timber);
    k.box(.13, 2.24, .13, side * 1.41, 1.46, 1.65, fascia);
  }
  k.span(-1.47, 1.47, .36, 2.55, -1.65, -1.54, 0x463635);
  k.roof({ a0: -1.47, a1: 1.47, w: 1.65, eave: 2.54, rise: .54, alongX: true,
    color: 0xadb1b1, over: .27, tex: null, fascia, rake: true });
  for (const y of [.83, 1.39]) k.box(2.63, .071, 1.06, 0, y, .78, fascia);
  for (const [x, y, colour] of [[-.79, .99, 0xa17831], [-.12, .99, 0xc18541], [.81, .99, 0x9e4e32],
    [-.56, 1.63, 0xe0dac5], [.36, 1.59, 0xc2b69a]]) {
    k.box(.57, y > 1.5 ? .32 : .21, .45, x, y, .97, colour);
  }
  if (!k.low) for (const x of [-1.2, 1.2]) k.box(.11, 1.1, .11, x, .91, 1.24, timber);
}

function porchGable(k: Paint) {
  const wall = 0x99a5ad;
  k.grounded(-4.3, 4.3, -5.4, 5.4, .59, stone, null, 'sides');
  k.span(-4.3, 4.3, .59, 5.72, -5.4, 5.4, wall);
  k.roof({ a0: -5.4, a1: 5.4, w: 4.3, eave: 5.72, rise: 3.71, alongX: false,
    color: slate, over: .25, tex: null, fascia: white, rake: true });
  const front = new Face('z+', 5.4);
  k.gable(front, 0, 4.3, 5.72, 3.71, wall);
  k.gable(new Face('z-', -5.4), 0, 4.3, 5.72, 3.71, wall);
  for (const u of [-2.22, 2.22]) for (const y of [2.1, 4.61]) sash(k, front, u, y);
  k.onWall(front, 0, 1.7, 1.12, 2.23, 0, .06, 0x505c63);
  sash(k, front, 0, 7.02, white, .76, 1.05);
  if (!k.low) for (const u of [-3.9, -.4, 3.4]) {
    for (const y of [2.1, 4.61]) sash(k, new Face('x+', 4.3), u, y);
  }
  k.grounded(-4.3, 4.3, 5.4, 7.18, .59, 0xa8a695, null, true);
  k.facet([v(-4.6, 3.47, 5.37), v(4.6, 3.47, 5.37), v(4.6, 2.98, 7.56), v(-4.6, 2.98, 7.56)], slate);
  k.box(9.2, .18, .17, 0, 2.93, 7.5, white);
  for (const s of [-1, 1]) {
    for (const x of [1.03, 4.12]) k.box(.16, 2.53, .16, s*x, 1.83, 7.08, white);
    k.box(3.09, .105, .13, 2.57*s, 1.49, 7.08, white);
    if (!k.low) for (let x = 1.36; x < 4; x += .32) k.onWall(new Face('z+', 7.08), s*x, 1.02, .071, .88, 0, .03, white);
  }
  // The low wing has its own eaves, well below the porch gable.
  k.grounded(-10.84, -4.3, -5.22, 2.91, 3.36, wall, null, 'sides');
  k.roof({ a0: -10.84, a1: -4.26, c: -1.155, w: 4.065, eave: 3.36, rise: 1.81,
    alongX: true, color: slate, tex: null, fascia: white, rake: true });
  k.gable(new Face('x-', -10.84), -1.155, 4.065, 3.36, 1.81, wall);
  for (const x of [-9.36,-7.57,-5.78]) sash(k, new Face('z+', 2.91), x, 2, white, 1.12, 1.33);
}

function workshop(k: Paint) {
  const red = 0xad3343, trim = 0xe2e4e3, w = 5.79;
  k.grounded(-w, w, -10.325, 10.325, 3.84, red, null, 'sides');
  k.roof({ a0: -10.325, a1: 10.325, w, eave: 3.84, rise: 1, alongX: false,
    color: 0xb6bdc0, tex: null, over: .19, fascia: 0x772a39, rake: true });
  const face = new Face('z+', 10.325);
  k.gable(face, 0, w, 3.84, 1, red);
  k.gable(new Face('z-', -10.325), 0, w, 3.84, 1, red);
  k.onWall(face, -.88, 1.73, 5.28, 3.51, 0, .06, trim);
  k.onWall(face, 3.42, 1.17, 1.33, 2.36, 0, .06, trim);
  for (const u of [-2.82, -1.53, -.23, 1.06]) k.onWall(face, u, 1.93, 1.02, .34, .07, .03, glass);
  if (!k.low) for (let y = .56; y < 3.45; y += .58) k.onWall(face, -.88, y, 5.26, .037, .07, .02, 0x979faa);
}

// The red door sits low in the exposed foundation. The boarded openings are all upstairs.
function longGable(k: Paint) {
  const grey = 0x999797, pale = 0xc0bfbd, width = 6.125, eave = 5.75;
  k.grounded(-12.45, 12.45, -width, width, 1.92, 0x716e70, null, 'sides');
  k.span(-12.45, 12.45, 1.92, eave, -width, width, grey);
  k.roof({ a0: -12.45, a1: 12.45, w: width, eave, rise: 2.69, alongX: true, color: 0x606569,
    tex: null, over: .28, fascia: 0x888684, rake: true });
  for (const s of [-1, 1]) k.gable(new Face(s < 0 ? 'x-' : 'x+', 12.45*s), 0, width, eave, 2.69, pale);
  const front = new Face('z+', width);
  k.onWall(front, -10.8, 1.14, 1.37, 2.29, 0, .035, 0x642c34);
  k.onWall(front, 3.1, .88, 1, 1.06, 0, .03, slate);
  if (!k.low) {
    for (let j = 0; j < 52; j++) {
      const h = 1.5 + (j*7 % 13)*.154;
      k.onWall(front, -12.05 + j*.473, eave-h/2, .27, h, 0, .019, [0x959493, 0xa29e98, 0x918e90][j % 3]);
    }
    for (const x of [-11.1, -10.4, -9.7]) k.onWall(front, x, 2.34, .048, .12, .045, .03, stone);
  }
  for (const x of [-4.6, -.22, 4.25, 8.3, 11]) {
    k.onWall(front, x, 4.24, 1.55, 2.22, .03, .034, pale);
    if (!k.low) k.onWall(front, x, 3.1, 1.66, .087, .07, .03, 0x777374);
  }
  const south = new Face('x-', -12.45);
  k.onWall(south, 1.3, 3.57, 2.71, 3.31, 0, .046, 0xb4b3af);
  k.onWall(south, 1.3, 3.57, .071, 3.31, .048, .02, 0x817d78);
  k.box(.88, 2.16, .85, 6.84, 8.37, .65, 0x776355);
}

function bayHouse(k: Paint) {
  const boards = 0xe3e3da, green = 0x396153;
  k.grounded(-5.37, 5.37, -5.2, 5.2, .65, stone, null, 'sides');
  k.span(-5.37, 5.37, .65, 6.56, -5.2, 5.2, boards);
  k.roof({ a0: -5.37, a1: 5.37, w: 5.2, eave: 6.56, rise: 2.77, alongX: true,
    color: slate, over: .28, tex: null, fascia: white, rake: true });
  for (const s of [-1, 1]) {
    const face = new Face(s > 0 ? 'x+' : 'x-', 5.37*s);
    k.gable(face, 0, 5.2, 6.56, 2.77, boards);
    if (!k.low) for (const y of [2.27, 5.13]) for (const u of [-3.16, 1.58]) sash(k, face, u, y, green);
  }
  // Two storeys of windows beneath the projecting cross gable.
  k.grounded(-1.89, 1.89, 5.19, 6.46, 6.56, white, null, 'sides');
  const front = new Face('z+', 5.2), bay = new Face('z+', 6.46);
  k.gable(bay, 0, 1.89, 6.56, 1.33, boards);
  k.roof({ a0: 2.26, a1: 6.46, w: 1.89, eave: 6.56, rise: 1.33, alongX: false,
    color: slate, over: .18, tex: null, fascia: white, rake: true });
  for (const y of [2.27, 5.13]) {
    for (const x of [-3.57, 3.57]) sash(k, front, x, y, green, 1.19, 1.78);
    for (const x of [-.685, .685]) sash(k, bay, x, y, green, 1.14, 1.86);
    sash(k, new Face('x-', -1.89), 5.85, y, green, .68, 1.71);
    if (y > 3) sash(k, new Face('x+', 1.89), -5.85, y, green, .68, 1.71);
  }
  // The steps run beside the bay. Both lower front openings are windows.
  k.onWall(new Face('x+', 1.89), -5.83, 1.76, 1.08, 2.25, 0, .06, green);
  for (let i = 0; i < 4; i++) k.grounded(1.92, 3.5, 5.2, 7.55 - .335*i, .16*(i+1), 0x8c897e, null, true);
  k.box(.109, 1.08, .109, 3.46, 1.14, 6.48, 0xb1b1a5);
  k.onWall(bay, 0, 3.67, 3.8, .19, .05, .053, 0xcccfc6);
  k.grounded(-3.6, 3.6, -13.7, -5.2, 3.49, boards, null, 'sides');
  k.roof({ a0: -13.7, a1: -5, w: 3.6, eave: 3.49, rise: 2.31, alongX: false,
    color: slate, tex: null, fascia: white, rake: true });
  k.gable(new Face('z-', -13.7), 0, 3.6, 3.49, 2.31, boards);
  for (const x of [-5.37, 5.37]) sash(k, new Face(x < 0 ? 'x-' : 'x+', x), 0, 7.19, green, .71, .96);
  k.onWall(new Face('x-', -3.6), -7.85, 1.38, 1.16, 2.33, 0, .09, green);
}

// A shallow front projection with a roof returning into the main pitch.
export function crossGable(k: Paint, x: number, half: number, back: number, front: number,
    eave: number, rise: number, wall: number, roof = slate) {
  k.roof({ a0: back, a1: front, c: x, w: half, eave, rise, alongX: false,
    color: roof, over: .22, tex: null, fascia: white, rake: true });
  const face = new Face('z+', front);
  k.gable(face, x, half, eave, rise, wall);
  return face;
}

function pairedWindows(k: Paint) {
  const siding = 0xafa498;
  k.grounded(-6.94, 6.94, -6.14, 6.14, .63, stone, null, 'sides');
  k.span(-6.94, 6.94, .63, 6.14, -6.14, 6.14, siding);
  k.roof({ a0: -6.94, a1: 6.94, w: 6.14, eave: 6.14, rise: 2.81,
    alongX: true, color: slate, tex: null, fascia: white, rake: true });
  for (const s of [-1, 1]) {
    const face = new Face(s < 0 ? 'x-' : 'x+', s * 6.94);
    k.gable(face, 0, 6.14, 6.14, 2.81, siding);
    const x = 4.54 * s;
    k.span(x - 1.95, x + 1.95, 3.13, 6.14, 6.13, 6.77, siding);
    const upper = crossGable(k, x, 1.95, 3.1, 6.77, 6.14, 1.41, siding);
    for (const dx of [-.65, .65]) sash(k, upper, x + dx, 4.89, white, .99, 1.61);
    if (!k.low) for (const u of [-2.4, 2.4]) sash(k, face, u, 4.84);
  }
  const face = new Face('z+', 6.14);
  for (const u of [-1, 0, 1]) sash(k, face, u, 4.81, white, .72, 1.29);
  for (const x of [-5.33, -1.47]) sash(k, face, x, 2.26, white, .73, .71);
  for (const x of [3.71, 4.93]) sash(k, face, x, 1.93);
  k.onWall(face, .94, 1.68, 1.09, 2.14, 0, .06, 0x574b42);
  k.grounded(-.05, 6.9, 6.14, 7.99, .65, 0x805a48, null, true);
  k.facet([v(-.3, 3.42, 6.12), v(7, 3.42, 6.12), v(7, 3.02, 8.16), v(-.3, 3.02, 8.16)], slate);
  for (const x of [.1, 2.58, 6.79]) k.box(.13, 2.39, .13, x, 1.84, 7.84, white);
  k.box(7.3, .14, .13, 3.35, 3.01, 8.15, white);
  k.box(.56, 2.07, .73, 6.23, 8.47, 1.11, 0x745947);
}

// The low west wing has an enclosed porch. The bedroom end is half a floor higher.
function screenPorch(k: Paint) {
  const sage = 0x899581, basement = 0x794f41;
  k.grounded(-.4, 9.2, -5.78, 5.78, 2.07, basement, null, 'sides');
  k.span(-.4, 9.2, 2.07, 5.31, -5.78, 5.78, sage);
  k.roof({ a0: -5.78, a1: 5.78, c: 4.4, w: 4.8, eave: 5.31, rise: 1.69, alongX: false,
    hip0: true, hip1: true, color: slate, tex: null, fascia: white });
  const front = new Face('z+', 5.78);
  for (const x of [2.71, 6.74]) {
    sash(k, front, x, 3.83, 0x49453f, 2.14, 1.61);
    sash(k, front, x, 1.41, white, 1.96, .89);
  }
  k.grounded(-9.2, -.4, -5.1, 5.78, 3.39, sage, null, 'sides');
  k.roof({ a0: -9.2, a1: -.4, c: .34, w: 5.44, eave: 3.39, rise: 1.91,
    alongX: true, color: 0x7b8181, tex: null, fascia: white, rake: true });
  k.gable(new Face('x-', -9.2), .34, 5.44, 3.39, 1.91, sage);
  k.box(.83, 2.45, .78, -8.42, 5, -.36, 0x954c3c);
  for (const x of [-7.95, -6.29, -4.63]) sash(k, front, x, 1.9, white, 1.37, 2.36);
  k.onWall(front, -1.71, 1.78, 1.36, 2.4, 0, .06, 0x824441);
  k.grounded(-11.8, -9.2, -1.66, 4.51, .66, 0x956c52, null, true);
  for (const z of [-1.5, 1.5, 4.36]) k.onWall(new Face('x-', -11.7), z, 1.16, .11, 1, 0, .11, 0x9d795c);
  k.box(.14, .12, 6.17, -11.7, 1.66, 1.42, 0xae8869);
}

function lowDormer(k: Paint) {
  const siding = 0xaea49f, metal = 0x919593;
  k.grounded(-10.6, 10.6, -3.65, 3.65, .84, 0x9e9b90, null, 'sides');
  k.span(-10.6, 10.6, .84, 3.53, -3.65, 3.65, siding);
  k.roof({ a0: -10.6, a1: 10.6, w: 3.65, eave: 3.53, rise: 1.48,
    alongX: true, color: metal, tex: null, fascia: white, rake: true });
  for (const s of [-1, 1]) k.gable(new Face(s < 0 ? 'x-' : 'x+', 10.6*s), 0, 3.65, 3.53, 1.48, siding);
  const face = new Face('z+', 3.65);
  for (const x of [-8.69, -5.05, 4.56, 7.8]) {
    sash(k, face, x, 2.27, white, x < 0 ? .86 : 1.51, 1.5);
    for (const s of [-1, 1]) k.onWall(face, x + s*(x < 0 ? .7 : 1.01), 2.27, .28, 1.59, 0, .04, 0x474a4a);
  }
  k.grounded(-3.29, 1.63, 3.65, 5.18, .85, 0x85827a, null, true);
  k.span(-3.29, -.35, .85, 3.53, 3.64, 5.18, siding);
  const bay = crossGable(k, -.83, 2.46, .47, 5.18, 3.53, 1.22, siding, metal);
  sash(k, bay, -1.81, 2.29, white, 1.55, 1.44);
  k.onWall(face, .73, 1.93, 1.1, 2.21, .02, .05, 0x4a5056);
  k.box(.12, 2.7, .12, 1.56, 2.19, 5.09, white);
  for (let j = 0; j < 4; j++) k.grounded(1.63, 2.88 - j*.31, 3.85, 5.02, .21*(j+1), 0x897569, null, true);
}

function sideGarage(k: Paint) {
  const siding = 0xbbb9b2, half = 2.99;
  k.grounded(-half, half, -4.35, 4.35, 2.66, siding, null, 'sides');
  k.roof({ a0: -4.35, a1: 4.35, w: half, eave: 2.66, rise: 1.36,
    alongX: false, color: 0x848581, tex: null, fascia: white, rake: true });
  const front = new Face('z+', 4.35);
  k.gable(front, 0, half, 2.66, 1.36, siding);
  k.gable(new Face('z-', -4.35), 0, half, 2.66, 1.36, siding);
  for (const x of [-1.39, 1.39]) {
    k.onWall(front, x, 1.12, 2.59, 2.39, 0, .04, white);
    k.onWall(front, x, 1.09, 2.39, 2.26, .05, .03, x > 0 ? 0xd8d7d0 : 0x554c46);
  }
}

export function threeDormers(k: Paint, wall = 0xd3c5a6) {
  const fascia = 0xe1e1d7;
  k.grounded(-7.13, 7.13, -5.97, 5.97, .62, stone, null, 'sides');
  k.span(-7.13, 7.13, .62, 3.58, -5.97, 5.97, wall);
  k.roof({ a0: -7.13, a1: 7.13, w: 5.97, eave: 3.58, rise: 5.26, alongX: true,
    color: 0x5a5250, over: .24, tex: null, fascia, rake: true });
  for (const s of [-1, 1]) k.gable(new Face(s < 0 ? 'x-' : 'x+', 7.13*s), 0, 5.97, 3.58, 5.26, wall);
  const front = new Face('z+', 5.97);
  for (const x of [-4.5, 0, 4.5]) {
    k.span(x - 1.12, x + 1.12, 3.97, 6.44, 1.53, 5.36, wall);
    const peak = crossGable(k, x, 1.12, 1.24, 5.36, 6.44, 1.13, wall, 0x5a5250);
    sash(k, peak, x, 5.43, white, 1.31, 1.58);
    if (x) for (const d of [-1, 0, 1]) sash(k, front, x + d*.96, 2.14, white, .78, 1.34);
  }
  k.onWall(front, 0, 1.72, 1.31, 2.2, 0, .05, 0x6c6049);
  if (!k.low) for (const x of [-1.27, 1.27]) sash(k, front, x, 2.08, white, .68, 1.39);
}

function steepGarage(k: Paint) {
  const siding = 0xd9ceb4;
  k.grounded(-4.4, 4.4, -5.7, 5.7, 3.14, siding, null, 'sides');
  k.roof({ a0: -5.7, a1: 5.7, w: 4.4, eave: 3.14, rise: 3.9, alongX: false,
    color: 0x63524e, tex: null, fascia: white, rake: true });
  const front = new Face('z+', 5.7);
  k.gable(front, 0, 4.4, 3.14, 3.9, siding);
  k.gable(new Face('z-', -5.7), 0, 4.4, 3.14, 3.9, siding);
  k.onWall(front, 0, 1.35, 6.96, 2.73, 0, .045, white);
  for (const u of [-3.2, 0, 3.2]) sash(k, new Face('x-', -4.4), u, 1.76, white, .94, 1.14);
}

export const highwayHouses = {
  roadStand: stand, porchGable, redBay: workshop, boarded: longGable, greenTrim: bayHouse,
  pairedWindows, screenPorch, lowDormer, sideGarage, threeDormers, steepGarage,
} satisfies Partial<Record<House, (k: Paint) => void>>;
