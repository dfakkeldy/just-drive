import type { Point, Street } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';

type Projection = (station: number, right: number) => Point;
const white = [.78,.77,.72] as const;
const faceA = [.26,.21,.17] as const, faceB = [.22,.18,.15] as const;

/** Draw the same run that protects the raised side yard or the drop into a park.
 * Keep the posts, rails and courses on common end points through a bend. */
export function roadsideWalls(street: Street, length: number, point: Projection,
  village: readonly [number, number], surfaces: PaintShape[], walls: Solid[], low: boolean) {
  const runs = [...street.fences ?? [], ...street.masonry ?? []];
  for (const [start, end, side, setback, masonry] of runs) {
    if (end > length || end <= start) continue;
    const count = Math.max(1, Math.round((end - start) / (masonry ? 2 : 3.4)));
    const half = masonry ? .15 : .063;
    const station = (i: number) => start + (end - start) * i / count;
    function section(m: number, n: number, width: number, height: number, base: number,
      top: number, colour: PaintShape['tint']) {
      const a = point(m, side * (setback - width)), b = point(n, side * (setback - width));
      const c = point(n, side * (setback + width)), d = point(m, side * (setback + width));
      const footA = { road: masonry ? point(m, side * (setback - .65)) : point(m, side * setback), face:a, back:d, top:height };
      const footB = { road: masonry ? point(n, side * (setback - .65)) : point(n, side * setback), face:b, back:c, top:height };
      const face = (pts: Point[], y: number[]) => {
        const points = side === 1 ? pts : pts.reverse();
        surfaces.push({ street: street.name, station: m, baseEnd: length, points,
          colour: 'white', tint: colour, fencePost: !masonry && n - m < .3 ? true : undefined, heights: side === 1 ? y : y.reverse(),
          foot: points.map(p => p === a || p === d ? footA : footB) });
      };
      face([a,a,b,b], [base,top,top,base]);
      face([d,c,c,d], [base,base,top,top]);
      if (top === height || !masonry) face([d,c,b,a], [top,top,top,top]);
      if (!masonry && n - m < .3) {
        face([a,d,d,a], [base,base,top,top]); face([b,b,c,c], [base,top,top,base]);
      }
    }
    for (let i = 0; i < count; i++) {
      const a = station(i), b = station(i + 1);
      const x = point(a, side * setback), z = point(b, side * setback);
      const [e, n] = point((a+b)/2, side * setback);
      walls.push({ x: e - village[0], z: village[1] - n,
        half: Math.hypot(z[0] - x[0], z[1] - x[1]) / 2 + .03, halfWidth: half,
        heading: Math.atan2(z[0] - x[0], z[1] - x[1]) });
      if (masonry) {
        const rows = low ? 1 : Math.ceil(masonry / .23);
        for (let j = 0; j < rows; j++) section(a, b, half, masonry,
          j ? j * masonry / rows : -.25, j + 1 === rows ? masonry : (j+1) * masonry / rows,
          j % 2 ? faceB : faceA);
      } else {
        section(a, a + .13, half, 1.1, -.18, 1.1, white);
        if (i + 1 === count) section(b - .13, b, half, 1.1, -.18, 1.1, white);
        for (const bottom of [.37, .84]) section(a + .1, b - (i + 1 === count ? .11 : -.02), .043,
          1.1, bottom, bottom + .115, white);
      }
    }
  }
}
