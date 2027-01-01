// The first lawn faces the MacEachern fork. The next four face the
// climb on Glendale Mountain Road, before the little timber bridge.
import { Face, type Kit } from './site-kit';
import { HOUSES, type House } from './judique-village-yards';
import { crossGable, sash } from './judique-village-highway';
import { entry, wing } from './judique-village-shore';

type Paint = Kit<never>;
const white = 0xecece6, coal = 0x484e54, blue = 0x35556d, red = 0xa63f37;
const board = 0xb68b63, tin = 0x8a9194, stone = 0x857e76;

function forkHome(k: Paint) {
  const front = wing(k, HOUSES.forkHome.rects[0], true, .56, 3.56, 2.12, white, coal);
  for (const x of [-5.34, -4.09]) sash(k, front, x, 1.63, white, 1.11, 2.03);
  for (const x of [1.19, 2.28, 3.37]) sash(k, front, x, 2.06, white, .93, 1.43);
  sash(k, front, 6.6, 2.27, white, .91, .79);
  const end = new Face('x-', -8.245);
  k.onWall(end, 0, 2.06, 6.36, 2.98, .004, .02, 0xe7dfba);
  sash(k, end, 0, 4.21, coal, .72, .64);
  if (!k.low) sash(k, new Face('x+', 8.245), -.45, 2.11, coal, 1.28, 1.48);
  k.box(.57, 1.87, .58, -6.71, 5.13, .93, 0x9e795c);
}

function blueMaple(k: Paint) {
  const [main, steps] = HOUSES.blueMaple.rects;
  const front = wing(k, main, true, .46, 2.96, 3.62, blue, tin);
  for (const x of [-3.53, 3.53]) sash(k, front, x, 1.82, white, 2.16, 1.38);
  entry(k, front, 0, .46, white);
  k.grounded(...steps, .45, stone, null, true);
  if (!k.low) sash(k, new Face('x-', main[0]), -.15, 3.96, white, 1.02, 1.25);
}

function mapleShed(k: Paint) {
  const front = wing(k, HOUSES.mapleShed.rects[0], false, .15, 2.54, 1.58, blue, coal);
  k.onWall(front, -.52, 1.16, 3.08, 2.29, .02, .04, white);
}

function pineLawn(k: Paint) {
  const [main, side, deck, steps] = HOUSES.pineLawn.rects;
  const front = wing(k, main, true, .94, 3.48, 2.13, white, 0x989796);
  wing(k, side, true, .74, 3.33, 1.64, white, tin);
  sash(k, front, -5.83, 2.41, white, 1.56, 1.37);
  sash(k, front, -1.42, 2.21, coal, 2.89, 1.39);
  sash(k, front, 5.8, 2.33, white, 1.71, 1.24);
  entry(k, front, 3.08, .93, 0x818782);
  k.grounded(...steps, .92, board, null, true);
  k.grounded(...deck, .88, board, null, true);
  entry(k, new Face('z+', side[3]), 9.54, .87, white);
  for (const x of [7.92, 9.6, 11.47]) k.box(.13, .98, .13, x, 1.35, 5.34, board);
  k.box(3.8, .12, .16, 9.68, 1.84, 5.34, board);
  k.box(.13, .12, 3.85, 11.47, 1.84, 3.45, board);
}

function doubleRoof(k: Paint) {
  const [main, side] = HOUSES.doubleRoof.rects;
  const front = wing(k, main, false, .17, 3.07, 2.34, red, coal);
  const small = wing(k, side, true, .13, 2.39, .61, red, coal);
  k.onWall(front, .61, 1.34, 4.44, 2.69, .01, .05, white);
  if (!k.low) {
    for (const x of [-.75, .61, 1.97]) k.onWall(front, x, 2.02, .94, .38, .05, .035, 0x586365);
    entry(k, small, -6.11, .13, white);
  }
}

function rearStore(k: Paint) {
  wing(k, HOUSES.rearStore.rects[0], false, .17, 2.39, 1.07, 0xc7c3b7, tin);
}

function twinSash(k: Paint) {
  const [main, projection] = HOUSES.twinSash.rects;
  const front = wing(k, main, true, .45, 3.22, 2.48, white, 0x62656a);
  k.grounded(...projection, 3.22, white, null, 'sides');
  const face = crossGable(k, -2.34, 2.97, .46, 6.36, 3.22, 2.36, white, 0x62656a);
  for (const x of [-3.15, -1.53]) sash(k, face, x, 1.91, white, 1.26, 1.56);
  for (const x of [-4.25, -.43]) k.onWall(face, x, 1.91, .59, 1.74, .01, .04, coal);
  entry(k, front, 1.91, .46, red);
  sash(k, front, 4.81, 1.91, white, 2.11, 1.36);
  entry(k, new Face('x-', main[0]), 1.18, .45, red);
}

function threeStalls(k: Paint) {
  const front = wing(k, HOUSES.threeStalls.rects[0], true, .1, 2.33, .83, 0x969896, coal);
  for (const x of [-.45, .94, 2.33]) k.onWall(front, x, 1.18, 1.1, 1.72, .015, .036, 0x373c3b);
  k.onWall(front, -2.13, 1.02, 1.38, 2.06, .02, .044, white);
}

function backShed(k: Paint) {
  const front = wing(k, HOUSES.backShed.rects[0], false, .16, 2.08, 1.27, red, coal);
  k.onWall(front, 0, 1, 1.55, 2, .01, .04, 0x8b3632);
}

function redFascia(k: Paint) {
  const [main, deck] = HOUSES.redFascia.rects, trim = 0xb95e4e;
  const front = wing(k, main, false, .76, 3.67, 2.56, white, coal, trim);
  for (const x of [-5.82, -1.73, 1.58, 5.08]) {
    sash(k, front, x, 2.27, white, 1.48, 1.22);
    for (const s of [-1, 1]) k.onWall(front, x + s*1.04, 2.27, .3, 1.42, .03, .04, trim);
  }
  k.grounded(...deck, .74, trim, null, true);
  entry(k, new Face('x+', main[1]), -4.15, .76, trim);
  k.box(.62, 2.4, .7, -2.73, 5.64, .43, 0x926453);
  if (!k.low) for (const x of [-3.18, 0, 3.18]) k.onWall(front, x, 6.09-Math.abs(x)*.35, .18, .43, 0, .27, trim);
}

export const mountainHouses = {
  forkHome, blueMaple, mapleShed, pineLawn, doubleRoof, rearStore, twinSash, threeStalls, backShed, redFascia,
} satisfies Partial<Record<House, (k: Paint) => void>>;
