import { insidePlayable, type Bounds } from '../playable-bounds';
import type { TourRoad } from '../tour-rules';

// The same approaches appear on both sides of the Canso map overlap. IDs differ.
// Check the ordered endpoints in local metres and vertex count before using the
// direction. The closed loop runs counterclockwise in east/north coordinates.
const approaches: readonly [string, number, number, number][] = [
  ['Highway 104', 6, -15.4, -16.4],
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

// Highway 104 splits at the return ramp. Only the section from that
// junction to the rotary (or the westbound exit bridge) is one-way.
export function carriageways<T extends TourRoad>(road: T): T[] {
  const p = road.pts;
  if (road.name !== 'Highway 104' || road.startDirection !== undefined || road.throughLanes || road.tourRoute) return [road];
  for (const [count, dx, dz, fork] of [[153, 582.8, 80.3, 107], [1051, -2457.09, -2130.45, 863]]) {
    if (p.length !== count || Math.hypot(p[count - 1][0] - p[0][0] - dx, p[count - 1][1] - p[0][1] - dz) > .03) continue;
    return [{ ...road, pts: p.slice(0, fork + 1) }, { ...road, pts: p.slice(fork), startDirection: 1 }];
  }
  return [road];
}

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

// A named spur has one way in and out. Check the baked geometry on both
// copies of Troy Hill. Only keep the length needed to reach the side road.
// Each row is name, street served, point count, dx, dz and length to keep.
// Zero keeps a whole segment between two junctions.
const access = [
  ['Troy Hill Drive', 'Troy Drive', 107, -4.2, -170.25, 90.5],
  ['Marina Road', 'Ballams Point Lane', 150, 371, -269, 545.1],
  ['Tranquil Shore Road', 'Golden Shore Lane', 108, 354.96, 219.3, 0],
  ['Tranquil Shore Road', 'Golden Shore Lane', 2, 3.9, 6.1, 0],
  ['Tranquil Shore Road', 'Golden Shore Lane', 102, 332.36, 216.42, 299.8],
] as const;

export function serves(name: string | null) {
  return access.find(([road]) => road === name)?.[1];
}

export function accessRoad<T extends TourRoad>(r: T): T[] {
  if (r.kind !== 4) return [r];
  const pts = r.pts, last = pts.at(-1);
  if (!last || r.halfWidth !== 1.5 || r.startDirection !== undefined || r.tourRoute !== undefined) return [];
  // Canso's General Line arrival has no reverse gate. Allow the cab
  // to leave that spur on the surveyed track to Creignish Mountain Road.
  // The cab never enters from the main road or drops passengers on it.
  if (r.name === 'General Line Road' && pts.length === 757 &&
      Math.hypot(last[0] - pts[0][0] + 896.5, last[1] - pts[0][1] + 2743.3) < .03)
    return [{ ...r, startDirection: -1 }];
  const match = access.find(([name, , count, dx, dz]) => name === r.name && count === pts.length &&
    Math.hypot(last[0] - pts[0][0] - dx, last[1] - pts[0][1] - dz) < .03);
  if (!match) return [];
  if (!match[5]) return [r];
  let remain: number = match[5];
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1], dx = pts[i][0] - x, dz = pts[i][1] - z, d = Math.hypot(dx, dz);
    if (remain <= d) return [{ ...r, pts: [...pts.slice(0, i), [x + dx * remain / d, z + dz * remain / d]] }];
    remain -= d;
  }
  return [];
}

// Public-road ends of the mapped wharf lane (922) and park track (1672).
// Reach includes room to pull over beside the junction.
export const siteEntrances = [
  { id: 'harbour-wharf-view', area: 'mabou', east: 618732.67, north: 5104952.35,
    street: 'Mabou Harbour Road', e: 618800.52, n: 5105101.83, reach: 183 },
  { id: 'sugar-camp', area: 'westbay', east: 631996.45, north: 5061904.73,
    street: 'Long Stretch Road', e: 632107.81, n: 5061678.64, reach: 270 },
] as const;
