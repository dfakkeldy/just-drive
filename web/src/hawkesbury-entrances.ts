import { lettering } from './hawkesbury-letters';
import { strips } from './site-solids';
import type { Solid } from './parked';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import type { Lamp } from './street-lanterns';
import type { Point } from './hawkesbury-survey';

// The connector west of Reynolds runs down the south edge of the plaza.
// The rows of stalls must stop before the drive aisle.
export const plazaAisle: Point[] = [
  [628367, 5052671.9], [628380, 5052657.6], [628406, 5052645.5], [628418, 5052643.4],
  [628420, 5052650.4], [628409, 5052654.1], [628384, 5052666.6], [628374, 5052678.2],
];

/** The two driveways east of Reynolds meet behind a gravel island.
 * Local x points into the lot. The restaurant is on the positive z side. */
export function eastEntrance(lots: LotPaint[], paint: PaintShape[], lamps: Lamp[], walls: Solid[],
    village: readonly [number, number], low: boolean) {
  const at = (x: number, z: number): Point =>
    [628539 + x * .906308 - z * .422618, 5052654 - x * .422618 - z * .906308];
  const project = (pts: Point[]) => pts.map(([x, z]) => at(x, z));
  function lot(surface: LotPaint['surface'], pts: Point[]) { lots.push({ surface, ring: project(pts) }); }
  lot(1, [[2.5, -5.7], [10, -3.5], [38, -3.55], [47, -2], [49, 11], [36, 13], [7, 3.5], [2.5, 5.3]]);
  lot(1, [[12, 2], [35, 2], [35, 13], [14, 11]]);
  lot(1, [[30, 6], [51, 5], [52, 37], [45, 51], [35, 49]]);
  lot(1, [[2.5, -19.6], [10, -18.7], [16, -24], [39, -24], [46, -15.4], [46, -2.9],
    [26, -2.9], [20, -5], [5, -6], [2.5, -7]]);
  lot(2, [[5, -8], [8, -12], [28, -12], [27.8, -8.2], [26.55, -3.74], [7.8, -3.74]]);
  lot(0, [[4.5, 6], [10.5, 4.15], [15, 4], [16.4, 10.3], [6, 15]]);
  // The pick-up lane follows the long wall and bends back to Reynolds.
  lot(1, [[9.2, 10.6], [14.5, 10.6], [15.4, 45.7], [13.8, 50.4], [3.8, 54.1],
    [3.8, 45.3], [8.4, 44.8], [10.3, 40.1]]);
  const white = [.85, .84, .77] as const, yellow = [.79, .58, .12] as const;
  const concrete = [.44, .43, .39] as const, bed = [.105, .107, .095] as const;
  function patch(points: Point[], tint: PaintShape['tint'], lift = 0) {
    paint.push({ street: 'Reynolds Street', baseEnd: 50, station: points[0][0],
      points: project(points), colour: 'white', tint, lift });
  }
  function line(a: number, b: number, c: number, d: number, width: number, colour = white as PaintShape['tint'], lift = .01) {
    const n = Math.ceil(Math.hypot(c - a, d - b) / 2);
    const u = (d - b) * width / (2 * Math.hypot(c - a, d - b));
    const v = (a - c) * width / (2 * Math.hypot(c - a, d - b));
    const corner = (i: number, side: number): Point => [a + i * (c - a) / n + u * side, b + i * (d - b) / n + v * side];
    for (let i = 0; i < n; i++) patch([corner(i, 1), corner(i, -1), corner(i + 1, -1), corner(i + 1, 1)], colour, lift);
  }
  line(7.8, -3.74, 26.55, -3.74, .24, concrete, .092);
  line(26.55, -3.74, 27.8, -8.2, .24, concrete, .092);
  line(6.5, 4.54, 15, 3.96, .26, concrete, .092);
  line(14.95, 4, 16.75, 10.1, .26, concrete, .092);
  for (let i = 0; i <= 5; i++) line(16.9 + i * 2.8, 4.24, 19.1 + i * 2.8, 9.45, .105);
  for (let i = 0; i <= 9; i++) line(41.5, 9 + i * 3.06, 47.25, 7.52 + i * 3.06, .11);
  line(38.4, .8, 43, 5.1, .12, yellow);
  line(43, 5.1, 42, 8.7, .12, yellow);
  patch([[18.52, 9.96], [16.48, 4], [14.92, 4], [16.85, 9.96]], bed, .066);
  line(16.52, 4, 18.56, 9.96, .17, concrete, .081);
  line(15.1, 4, 16.6, 4, .17, concrete, .081);
  // The restaurant side is exit only. Its arrows face Reynolds and
  // the crossed lane faces the driver looking in from the street.
  function arrow(m: number, row: number, sign: 1 | -1) {
    line(m - sign * 1.23, row, m + sign * .62, row, .235);
    patch([[m + sign * .52, row + sign * .47], [m + sign * 1.37, row], [m + sign * .52, row - sign * .47]], white, .02);
  }
  for (const m of [11.2, 28.8]) {
    arrow(m, -1.62, -1);
    line(m - .82, .97, m + .82, 2.19, .2);
    line(m + .82, .97, m - .82, 2.19, .2);
  }
  for (const z of [-13.9, -17.2]) arrow(11.2, z, 1);
  for (const [word, z] of [['EXIT', 0], ['ENTER', -15.5]] as const) {
    for (const [text, x] of [[word, 7], ['ONLY', 6]] as const) {
      lettering(text, 2.16, .75, .092, points =>
        patch(points.map(([u, h]) => [x + h, z + u]), white, .019));
    }
  }

  // The white tank and its protective posts share a concrete pad
  // in the gravel island. Keep the pad level across the sloping lot.
  const centre = at(24.65, -6.1);
  const local = (x: number, z: number) => at(24.65 + x, -6.1 + z);
  function face(points: Point[], heights: number[], tint: PaintShape['tint']) {
    paint.push({ street: 'Reynolds island', baseEnd: 50, station: 24.65,
      points, heights, levelAt: centre, colour: 'white', tint });
  }
  const pad = [local(-1.34, -1.18), local(-1.34, 1.18), local(1.34, 1.18), local(1.34, -1.18)];
  face(pad, [.09, .09, .09, .09], concrete);
  for (let i = 0; i < 4; i++) {
    const a = pad[i], b = pad[(i + 1) % 4];
    face([a, b, b, a], [-.25, -.25, .09, .09], concrete);
  }
  const steps = low ? 8 : 14;
  for (let i = 0; i < steps; i++) {
    const angle = (j: number) => j * Math.PI * 2 / steps;
    const rim = (j: number) => local(.63 * Math.cos(angle(j)), .63 * Math.sin(angle(j)));
    const a = rim(i), b = rim(i + 1);
    const grey = .68 + .12 * Math.cos(angle(i + .5));
    face([a, b, b, a], [.09, .09, 7.37, 7.37], [grey, grey, grey + .02]);
    face([b, a, centre], [7.37, 7.37, 7.68], white);
  }
  for (const x of [-1.16, 0, 1.16]) for (const z of [-1.04, 1.04]) {
    const a = local(x - .054, z), b = local(x + .054, z);
    const c = local(x, z - .054), d = local(x, z + .054);
    face([a, b, b, a], [.09, .09, 1.03, 1.03], concrete);
    face([c, d, d, c], [.09, .09, 1.03, 1.03], concrete);
  }
  walls.push(...strips({ x: centre[0] - village[0], z: village[1] - centre[1],
    heading: 115 * Math.PI / 180, half: 1.22, halfWidth: 1.1 }));


  for (const [x, z, road] of [[16.9, 7.55, 114], [48.53, 22, 294]]) {
    const [east, north] = at(x, z);
    lamps.push({ kind: 'straight', east, north, road, height: 8.5 });
  }
}
