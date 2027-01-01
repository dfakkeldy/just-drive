// Two landmarks below the eastbound shoulder. The tower is visible above the field well before the drive.
import { Face, v, type Kit } from './site-kit';

type Paint = Kit<never>;
const white = 0xf3f3ee, board = 0xe1e4e1, trim = 0xcecec8, glass = 0x293e51;
const stone = 0x888a88, shingles = 0x696868, cap = 0x434845;

function lancet(k: Paint, face: Face, x: number, sill: number, width: number, h: number) {
  const top = sill + h - width * .74;
  function pane(w: number, base: number, point: number, depth: number, colour: number) {
    k.onWall(face, x, (base + top) / 2, w, top - base, depth, .026, colour);
    const at = (u: number, y: number) => face.point(x + u, y, depth + .026);
    k.facet([at(-w / 2, top), at(w / 2, top), at(w * .36, top + (point - top) * .53),
      at(0, point), at(-w * .36, top + (point - top) * .53)], colour, null, face.uAxis());
  }
  pane(width + .36, sill - .15, sill + h + .24, 0, trim);
  pane(width, sill, sill + h, .032, glass);
  k.onWall(face, x, sill + h * .45, .085, h * .92, .067, .025, white);
  if (k.low) return;
  for (const y of [sill + (top - sill) * .36, sill + (top - sill) * .72, top]) {
    k.onWall(face, x, y, width, .065, .068, .025, trim);
  }
  k.onWall(face, x, sill - .09, width + .44, .12, .09, .05, white);
}

// Square hips stay square in the low detail mesh as well.
function hip(k: Paint, x: number, y: number, height: number, w: number, top: number) {
  const corners = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  for (const [i, [a, b]] of corners.entries()) {
    const [c, d] = corners[(i + 1) % 4];
    k.facet([v(x + a * w, y, b * w), v(x + c * w, y, d * w),
      v(x + c * top, y + height, d * top), v(x + a * top, y + height, b * top)], cap);
  }
}

export function buildGlendaleChurch(k: Paint) {
  // A long pitched nave and a lower, narrower chancel.
  k.grounded(-10, 10, -6.35, 6.35, .54, stone, null, 'sides');
  k.span(-10, 10, .54, 6.03, -6.35, 6.35, white);
  k.roof({ a0: -10, a1: 10, w: 6.35, eave: 6.03, rise: 4.96, alongX: true,
    over: .38, color: shingles, fascia: board, rake: true, tex: null });
  const front = new Face('x-', -10);
  for (const face of [front, new Face('x+', 10)]) k.gable(face, 0, 6.35, 6.03, 4.96, white);
  for (const u of [-4.21, 4.21]) lancet(k, front, u, 1.45, 1.07, 3.92);
  for (const side of [1, -1]) {
    const wall = new Face(side > 0 ? 'z+' : 'z-', side * 6.35);
    for (const x of [-7.75, -3.87, 0, 3.87, 7.75]) lancet(k, wall, x, 1.47, 1.13, 3.87);
    k.onWall(wall, 0, 5.64, 20.04, .21, 0, .08, board);
  }
  k.grounded(10, 16.7, -4.13, 4.13, 4.74, board, null, 'sides');
  k.gable(new Face('x+', 16.7), 0, 4.13, 4.74, 2.87, board);
  k.roof({ a0: 9.96, a1: 16.7, w: 4.13, eave: 4.74, rise: 2.87, alongX: true,
    color: shingles, over: .31, fascia: board, tex: null });
  // The square tower projects from the entrance. Both roof steps frame an open lantern.
  const cx = -10.32;
  k.grounded(-12.31, -8.33, -1.99, 1.99, 12.16, board, null, 'sides');
  const entrance = new Face('x-', -12.31);
  lancet(k, entrance, 0, 8.82, 1.14, 2.02);
  lancet(k, entrance, 0, 4.68, 1.29, 3.05);
  lancet(k, entrance, 0, 2.75, 1.58, 1.38);
  k.onWall(entrance, 0, 1.62, 1.82, 2.29, 0, .08, white);
  k.onWall(entrance, 0, 1.62, .044, 2.26, .085, .03, trim);
  for (const u of [-1.87, 1.87]) k.onWall(entrance, u, 6.29, .18, 11.55, 0, .08, white);
  for (let j = 0; j < 3; j++) k.grounded(-14.03 + j * .38, -12.31, -1.8, 1.8, .19 + .18 * j, stone, null, true);
  if (!k.low) for (const z of [-1.72, 1.72]) {
    k.box(1.72, .082, .081, -13.14, 1.31, z, cap, { rz: .31 });
    for (const x of [-13.88, -12.49]) k.box(.079, 1, .079, x, 1 + .3 * (x + 12.65), z, cap);
  }
  k.box(4.55, .22, 4.55, cx, 12.11, 0, white);
  hip(k, cx, 12.2, .79, 2.3, 1.17);
  k.box(2.57, .21, 2.57, cx, 13, 0, white);
  for (const x of [-.94, .94]) for (const z of [-.94, .94]) {
    k.box(.4, 1.72, .4, cx + x, 13.93, z, white);
  }
  k.box(1.36, 1.42, 1.36, cx, 13.96, 0, 0x252930);
  k.box(2.49, .17, 2.49, cx, 14.8, 0, trim);
  hip(k, cx, 14.87, 1.25, 1.39, .59);
  hip(k, cx, 16.12, .46, .59, .055);
  k.box(.09, 1.26, .11, cx, 17.02, 0, cap);
  k.box(.11, .11, .8, cx, 17.24, 0, cap);
}

export function buildGlendaleHall(k: Paint) {
  // The floor meets the uphill entrance. More of the footing shows at the back.
  k.grounded(-11, 11, -5.56, 5.56, 1.64, 0xb19588, null, 'sides');
  k.span(-11, 11, 1.64, 4.87, -5.56, 5.56, white);
  const front = new Face('x-', -11);
  for (const face of [front, new Face('x+', 11)]) k.gable(face, 0, 5.56, 4.87, 2.1, board);
  k.roof({ a0: -11, a1: 11, w: 5.56, eave: 4.87, rise: 2.1, alongX: true,
    over: .38, color: cap, fascia: white, tex: null });
  k.grounded(.92, 11, -13.29, -5.56, 4.87, board, null, 'sides');
  k.roof({ a0: -13.29, a1: 0, c: 5.96, w: 5.04, eave: 4.87, rise: 1.94, alongX: false,
    over: .36, color: cap, fascia: white, tex: null });
  k.gable(new Face('z-', -13.29), -5.96, 5.04, 4.87, 1.94, board);
  k.onWall(front, 0, 2.75, 2.42, 2.31, 0, .06, 0x9c4135);
  k.onWall(front, 0, 2.76, .093, 2.3, .07, .03, white);
  k.onWall(front, 0, 4, 2.76, .22, 0, .4, cap);
  for (const [face, places] of [
    [new Face('z+', 5.56), [-8.55, -4.36, -.25, 3.9, 8.24]],
    [new Face('z-', -5.56), [3, 7.63]], [front, [-3.52, 3.52]],
    [new Face('x-', .92), [-11.15, -8.09]],
  ] as const) for (const x of places) {
    k.onWall(face, x, 3.32, 1.24, 1.5, 0, .04, glass);
    if (!k.low) k.onWall(face, x, 3.42, 1.24, .076, .05, .03, white);
  }
}
