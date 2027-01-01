import type { TourGraph } from '../tour-rules';
import type { LinePoint } from './line';
import type { CabRoad } from './route';
import type { ThroughLanes } from '../through-lanes';

/** Lane centres measured to the right of the map line. A second through lane
 * ends before the turn arrows, hatching or taper. Width alone isn't a lane. */
export function cabLanes(r: CabRoad): CabRoad {
  if (r.bridge || r.kind !== 1 || r.halfWidth < 7 || r.taper || r.turnLanes) return r;
  const lanes = r.throughLanes;
  if (r.name === 'Reeves Street') {
    const length = r.pts.slice(1).reduce((m, [x,z], i) => m + Math.hypot(x-r.pts[i][0], z-r.pts[i][1]), 0);
    // North of the bridge the yellow follows the midpoint of the two
    // pavement edges. The dashed lines are 3.55 and 3.50 m off the axis.
    if (lanes && Math.abs(length - 1536.07) < 1) return {
      ...r, throughLanes: [[0,2.19,1.43],[240,2.19,1.43],[410,2.1,1.53], ...lanes.filter(([m]) => m >= 559)],
      parallelLanes: [[8,6.18,5.7],[410,6.18,5.7],[529,5.96,5.92]],
    };
    // The outside lane becomes a right turn at the south end of this run.
    if (Math.abs(length - 825.41) < 1) return {
      ...r, curbAtEdge: true, throughLanes: [[0,1.82,1.85],[125,1.89,1.78],[415,1.73,1.98],[559,1.8,1.9],
        [590,1.8,1.9],[626,1.8,5.5],[703,2.06,5.5],[774,2.12,5.4],[831,2.94,4.36]],
      parallelLanes: [[12,5.42,5.42],[440,5.42,5.42]],
    };
    // South of the lights the centre alternates between opposing turn
    // pockets. The two continuous lanes run outside both sets of arrows.
    if (Math.abs(length - 981.19) < 1) return {
      ...r, curbAtEdge: true, throughLanes: [[0,2.94,4.36],[35,4.45,4.6],[70,4.5,4.2],[145,3.95,4.15],
        [840,3.95,4.15],[900,4.9,4.15],[981.3,6.5,3.65]],
    };
    return r;
  }
  // A paired inner guide on a regular four-lane road. Do not infer
  // passing space from a broad shoulder or a changing divider.
  if (!lanes || r.sideJunctions || lanes.some(([,a,b]) =>
    Math.abs(a - 1.8) > .15 || Math.abs(b - 1.8) > .15)) return r;
  const parallelLanes: ThroughLanes = lanes.map(([m]) => [m,5.4,5.4]);
  return { ...r, parallelLanes };
}

// The survey in hawkesbury-turns uses the signal junction as its origin.
// x follows Trunk 4, z points down Reeves. The map's slip-road ends lie
// between lanes. Fit the cab's whole turn between the painted tangents.
export function fitReeves(pts: LinePoint[], graph: TourGraph) {
  const merges: { index: number; node: number }[] = [];
  const h = 42 * Math.PI / 180, s = Math.sin(h), c = Math.cos(h);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i-1].edge === pts[i].edge) continue;
    const a = graph.edges[pts[i-1].edge], b = graph.edges[pts[i].edge];
    const right = a.roadName === 'Reeves Street' && b.roadName === 'Industrial Park Road' &&
      graph.edges[a.twin].wrongWay && Math.abs(a.length - 53.89) < .1;
    const left = a.roadName === 'Industrial Park Road' && b.roadName === 'Reeves Street' &&
      Math.abs(a.length - 39.4) < .2 && Math.abs(b.length - 34.49) < .1;
    if (!right && !left) continue;
    const trunk = right ? graph.nodes[a.from].outEdges.map(id => graph.edges[id]).find(e =>
      e.roadName === 'Reeves Street' && Math.abs(e.length - 34.49) < .1) : a;
    if (!trunk) continue;
    const [x,z] = trunk.pts[trunk.pts.length - 1];
    const local = (p: LinePoint) => [(p.x-x)*s - (p.z-z)*c, (p.x-x)*c + (p.z-z)*s];
    // Right: outside arrow into the outside lane. Left: the inner arrow
    // at the lights into the lane just clear of the yellow island.
    const radius = right ? 26 : 16, u = (right ? -9.25 : 2.36) - radius, v = (right ? -5.15 : 3.15) - radius;
    const arc = Math.PI * radius / 2;
    let lo = i - 1, hi = i;
    while (lo > 0 && graph.edges[pts[lo-1].edge].roadName === a.roadName && local(pts[lo])[right ? 1 : 0] > (right ? -155 : -150)) lo--;
    while (hi + 1 < pts.length && graph.edges[pts[hi+1].edge].roadName === b.roadName && local(pts[hi])[right ? 0 : 1] > (right ? -155 : -100)) hi++;
    const [firstX, firstZ] = local(pts[lo]);
    let start = right ? firstZ - v : firstX - u;
    // A takeover may end halfway around the slip. Join the remaining
    // part of the same circle and keep its yield ahead of the merge.
    if (right && start > 0) start = radius * Math.atan2(firstZ - v, firstX - u);
    const end = arc + (right ? u : v) - local(pts[hi])[right ? 0 : 1];
    if ((!right && start > 0) || start >= arc || end < arc) continue;
    for (let k = lo; k <= hi; k++) {
      const m = start + (end - start) * (k - lo) / (hi - lo), d = right ? m : arc - m;
      const t = Math.max(0, Math.min(arc, d)) / radius;
      // The median widens after the crossing.
      const flare = right ? 0 : Math.min(1, Math.max(0, -d / 26));
      const px = u + radius * Math.cos(t) - Math.max(0, d - arc) + 2.34 * flare**2 * (3 - 2*flare);
      const pz = v + radius * Math.sin(t) + Math.min(0, d);
      const w = Math.min(1, lo === 0 && start > -75 ? 1 : (m-start)/Math.max(1, Math.min(-start, right ? 43 : 65)), (end-m)/Math.max(1, Math.min(end-arc, 54)));
      const mix = w*w*(3-2*w), p = pts[k];
      p.x += mix * (x + px*s + pz*c - p.x);
      p.z += mix * (z - px*c + pz*s - p.z);
    }
    // Traffic from Trunk 4 has priority here, even when the nearby
    // signal is green. The first shared pavement is before the map node.
    if (right) merges.push({ index: Math.round(lo + (arc-start)/(end-start)*(hi-lo)), node: a.to });
    i = hi;
  }
  return merges;
}
