// Shore Road, from the two high white gables to the split-level by the bridge.
// The roof planes use the same footprint rectangles as the vehicle and drone.
import { Face, type Kit } from './site-kit';
import { HOUSES, type House, type YardBuilding } from './judique-village-yards';
import { sash, threeDormers } from './judique-village-highway';

type Paint = Kit<never>;
type Rect = YardBuilding['rects'][number];
const white = 0xe8ebe7, charcoal = 0x51545a, trim = 0xdae0dd, stone = 0x89867e;

// Return the front face so openings follow the end wall or the eaves.
export function wing(k: Paint, [a,b,l,r]: Rect, along: boolean, base: number, eave: number, rise: number,
    wall = white, roof = charcoal, fascia = white) {
  const [a0, a1, w, c] = along ? [a,b,(r-l)/2,(r+l)/2] : [l,r,(b-a)/2,(a+b)/2];
  k.grounded(a, b, l, r, base, stone, null, 'sides');
  k.span(a, b, base, eave, l, r, wall);
  k.roof({ a0, a1, w, c, eave, rise, alongX: along, color: roof, tex: null, over: .22, fascia, rake: !k.low });
  k.gable(new Face(along ? 'x+' : 'z+', a1), c, w, eave, rise, wall);
  k.gable(new Face(along ? 'x-' : 'z-', a0), -c, w, eave, rise, wall);
  return new Face('z+', r);
}

export function entry(k: Paint, face: Face, x: number, floor: number, colour = 0x707f85) {
  k.onWall(face, x, floor+1.1, 1.18, 2.24, .01, .05, trim);
  k.onWall(face, x, floor+1.04, .96, 2.1, .08, .025, colour);
  k.onWall(face, x, floor+1.46, .63, .73, .12, .02, 0x3b5262);
}

function blueSteps(k: Paint) {
  const [main, porch, steps] = HOUSES.blueSteps.rects;
  const gable = wing(k, main, false, .57, 5.98, 1.97);
  for (const x of [-2.15,2.15]) sash(k, gable, x, 4.81, trim, 1.55, 1.01);
  const face = wing(k, porch, false, .55, 2.91, 1.12);
  entry(k, face, 0, .56, 0xc6cbc9);
  k.grounded(...steps, .56, 0x7c827e, null, true);
  for (const s of [-1,1]) {
    k.box(.11, 1.15, .11, s*1.46, 1.09, 8.59, trim);
    k.box(.11, .11, 1.53, s*1.46, 1.65, 7.91, white);
    if (!k.low) for (const u of [-3.64, .05, 3.64]) sash(k, new Face(s < 0 ? 'x-' : 'x+', 4.25*s), u, 4.86, trim, .9, 1.29);
  }
  k.box(.66, 1.62, .67, -1.25, 7.76, -2.03, 0x706256);
}

function glassPorch(k: Paint) {
  const [main, sun] = HOUSES.glassPorch.rects;
  const gable = wing(k, main, false, .73, 4.88, 3.75);
  for (const x of [-1.16,1.16]) sash(k, gable, x, 5.86, white, 1, 1.49);
  const front = wing(k, sun, true, .57, 3.16, .55, white, 0x73787a);
  for (const x of [-3.3,-2.17,-1.04,.09,1.22]) sash(k, front, x, 2, trim, .87, 1.46);
  entry(k, front, 2.73, .57, 0x823337);
  k.box(.55, 1.87, .62, 1.23, 8.18, 1.85, 0x946454);
  if (!k.low) for (const u of [-3.35,1.07,3.82]) sash(k, new Face('x+', 4.2), u, 2.38);
}

function redGardenShed(k: Paint) {
  const face = wing(k, HOUSES.redGardenShed.rects[0], false, .15, 2.11, 1.08, 0xaf3e40);
  k.onWall(face, 0, 1.02, 2.65, 2.04, 0, .05, 0x953139);
  if (!k.low) for (const x of [-1.31, 0, 1.31]) k.onWall(face, x, 1.03, .055, 2.05, .06, .03, 0xbd6050);
}

function loopDormers(k: Paint) {
  threeDormers(k, 0xacb3bc);
  const [, rear, side] = HOUSES.loopDormers.rects;
  wing(k, rear, false, .49, 3.41, 2.96, 0xacb3bc);
  const f = wing(k, side, true, .49, 3.36, 1.55, 0xacb3bc);
  sash(k, f, 9.08, 1.96, white, 1.52, 1.41);
}

function littlePeak(k: Paint) {
  const [main, porch, step] = HOUSES.littlePeak.rects;
  const front = wing(k, main, false, .57, 5.13, 3.55);
  for (const x of [-1.74,1.65]) sash(k, front, x, 5.12);
  sash(k, front, 1.65, 2.09);
  sash(k, front, 0, 7.22, trim, .54, .73);
  const f = wing(k, porch, false, .55, 3.12, .87);
  entry(k, f, -1.95, .56, 0xcfd4d4);
  k.grounded(...step, .56, 0x956c58, null, true);
  for (const s of [-1,1]) for (const x of [-2.26,2.26]) sash(k, new Face(s < 0 ? 'x-' : 'x+', s*4), x, 2.13);
  k.box(.59, 1.96, .66, 1.2, 8.36, -.81, 0x8b5a43);
}

function crest(k: Paint) {
  const [main, ell, porch, deck] = HOUSES.crest.rects, pale = 0xbcc0c0;
  const front = wing(k, main, true, 1.1, 4.24, 4.23, pale);
  wing(k, ell, false, 1, 3.58, 1.91, 0xaba8a1, 0x745348);
  const f = wing(k, porch, true, 1.05, 3.66, .54, pale, 0x767e7d);
  entry(k, f, .26, 1.09);
  sash(k, front, -4.12, 2.65, white, .95, 1.1);
  k.grounded(...deck, 1.07, 0x6a5950, null, true);
  for (const x of [-2.67,-.5]) k.onWall(f,x,1.55,.1,1.1,1.34,.06,charcoal);
  k.onWall(f, -1.58, 2.01, 2.2, .1, 1.34, .05, charcoal);
  k.box(.52, 2.04, .63, 2.75, 8.12, .68, 0x706762);
  if (!k.low) for (const x of [-2, 1.47]) sash(k, new Face('x+',5.5), x, 2.7);
}

function fieldPeak(k: Paint) {
  const [main, lower, entrance] = HOUSES.fieldPeak.rects;
  const face = wing(k, main, true, .46, 3.43, 4.31);
  wing(k, lower, false, .46, 2.94, 1.5);
  const porch = wing(k, entrance, false, .24, 2.53, .52);
  entry(k, porch, 1.93, .24, 0xe0dfdc);
  sash(k, face, -1.77, 2.32, trim, 1.41, .86);
  const dormer = new Face('z+', 3.83);
  k.span(-1.2, 2.15, 3.72, 6.49, 1.28, 3.83, white);
  k.box(3.8, .18, 3.12, .47, 6.72, 2.63, charcoal, { rx: .13 });
  sash(k, dormer, .46, 5.33, trim, 1.02, 1.17);
  k.box(.65, 1.58, .68, -.32, 8, -.38, 0x965340);
  const end = new Face('x+', 5.8);
  for (const x of [-1.3,1.27]) sash(k, end, x, 4.62, trim, .71, 1.1);
  if (!k.low) for (const x of [-2.65,2.23]) sash(k, end, x, 1.92);
}

// Leave the return loop behind the house free all the way to the second entrance.
function whiteBirch(k: Paint) {
  const front = wing(k, HOUSES.whiteBirch.rects[0], true, .85, 3.55, 2.66, 0xdde3de, 0x74797e);
  for (const x of [-5.04,-3.55,.94,3.87]) sash(k, front, x, 2.33, white, x > 0 ? 1.53 : 1.06, 1.42);
  entry(k, front, -1.82, .87);
  for (let i=0;i<4;i++) k.grounded(-2.66,-.99,4.2,5.49-.28*i,.215*(i+1),0x736859,null,true);
  k.box(.61, 2.04, .64, -4.92, 5.96, -.72, 0x8f6040);
  if (!k.low) for (const y of [2.14,4.57]) sash(k, new Face('x-',-6.45), 0, y);
}

function splitWing(k: Paint) {
  const [main, bay, link, upper, deck] = HOUSES.splitWing.rects;
  const face = wing(k, main, true, 1.22, 4.05, 1.93);
  for (const x of [-8.36, -6.94, -5.52]) sash(k, face, x, 2.73, charcoal, 1.08, 1.56);
  const gable = wing(k, bay, false, 1.22, 4.05, 1.73);
  sash(k, gable, .7, 2.84, charcoal, 2.22, 1.49);
  k.grounded(...deck, 1.2, 0x976347, null, true);
  for (const x of [-4.36,-2.38]) k.box(.12, 1, .12, x, 1.69, 6.39, 0xa77b63);
  k.box(2.07, .11, .12, -3.36, 2.19, 6.39, 0xad7f66);
  entry(k, face, -3.26, 1.22);
  k.box(.72, 2.32, .72, -8.88, 5.87, .71, 0x956043);
  const join = wing(k, link, true, .32, 3.21, 1.29);
  k.onWall(join, 7.58, 1.38, 6.05, 2.73, .01, .04, 0x8d644f);
  for (const x of [5.39,6.88,8.31,9.82]) k.onWall(join, x, 2, 1.05, .39, .08, .03, charcoal);
  const g = wing(k, upper, false, .34, 5.71, 1.52);
  sash(k, g, 14.16, 4.28, charcoal, 2.04, 1.56);
  k.onWall(g, 14.16, 1.38, 1.98, 2.74, 0, .05, 0x45505c);
  if (!k.low) for (const x of [-1.8, 1.8]) sash(k, new Face('x+',17.12), x, 4.24);
}

export const shoreHouses = {
  blueSteps, glassPorch, redGardenShed, loopDormers, littlePeak, crest, fieldPeak, whiteBirch, splitWing,
} satisfies Partial<Record<House, (k: Paint) => void>>;
