import { insidePlayable, type Bounds } from '../playable-bounds';
import type { TourRoad } from '../tour-rules';

// The same approaches appear on both sides of the Canso map overlap. IDs differ.
// Check the ordered endpoints in local metres and vertex count before using the
// direction. The closed loop runs counterclockwise in east/north coordinates.
const approaches: readonly [string, number, number, number][] = [
  ['Highway 104 - Highway 105 Rotary Off', 40, -157, -2],
  ['Highway 105 NB', 92, 321.45, -49.75],
  ['Highway 105 Ramp SB', 8, -18.4, -21.7],
  ['Highway 105 Rotary', 65, 0, 0],
  ['Highway 105 SB', 74, -260.75, 31.65],
  ['Highway 19', 17, -44.8, -45.1],
  ['Highway 19', 12, 2.7, 40.9],
  ['Highway 4', 36, -103.7, -94],
  ['Highway 4', 32, 115.8, 46.8],
  ['Highway 4 - Highway 105 Exit 1 On Ramp', 50, -2.8, -150],
  ['Highway 104 EB Exit 43 On Ramp', 174, 263.8, 579.1],
  ['Highway 104 WB Exit 43 Off Ramp', 88, 2.64, -216.07],
  ['Highway 104 WB Exit 43 Off Ramp', 33, 50.06, 112.07],
  ['Highway 104 WB Exit 43 Off Ramp', 22, 75.66, 39.57],
  ['Highway 104 WB Exit 43 Off Ramp', 8, -21.1, -21.5],
];

export function directed<T extends TourRoad>(road: T): T {
  const p = road.pts;
  if (road.startDirection !== undefined || !p.length) return road;
  const [x, z] = p[0], [endX, endZ] = p[p.length - 1];
  const known = approaches.some(([name, count, dx, dz]) => name === road.name && count === p.length &&
    Math.hypot(endX - x - dx, endZ - z - dz) < .03 && (dx || dz ||
      p.reduce((sum, [a, b], i) => i ? sum + (a - x) * (p[i - 1][1] - z) - (b - z) * (p[i - 1][0] - x) : sum, 0) > 0));
  return known ? { ...road, startDirection: 1 } : road;
}

// Keep each road up to the playable wall. Simply dropping the tour margin
// still loses the last segment when the wall falls between survey samples.
export function atWalls(road: TourRoad, bounds: Bounds | null, extension: Bounds | null): TourRoad {
  if (!bounds) return road;
  const pts: TourRoad['pts'][number][] = [];
  let inside = false;
  for (const q of road.pts) {
    const next = insidePlayable(q[0], q[1], bounds, extension);
    if (pts.length && next !== inside) {
      const p = pts[pts.length - 1];
      let a = inside ? p : q, b = inside ? q : p;
      for (let k = 0; k < 24; k++) {
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
        if (insidePlayable(...mid, bounds, extension)) a = mid;
        else b = mid;
      }
      pts.push(a);
    }
    inside = next;
    pts.push(q);
  }
  return pts.length === road.pts.length ? road : { ...road, pts };
}
