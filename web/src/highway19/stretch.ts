import { SceneRoad } from '../road-scene-rules';
import type { Road } from '../roads';

// The first kilometre northeast of the Mabou River bridge, measured on the centreline.
// Use the actual junctions and curves, including the fine edits to the village road.
export function villageKilometre(roads: readonly Road[]) {
  const highway = roads.find(r => r.id === 26 && r.name === 'Highway 19' && !r.bridge);
  if (!highway || highway.pts.length < 2) return null;
  const [x, z] = highway.pts[0];
  if (Math.hypot(x + 151.49, z - 228.87) > 4) return null;
  const path = new SceneRoad(highway.pts, 0, 1);
  const end = path.cumulative.findIndex(d => d >= 1000);
  if (end < 1) return null;
  const point = { x, z, heading: 0 };
  path.at(1000, 0, point);
  const pts = highway.pts.slice(0, end);
  pts.push([point.x, point.z]);
  return new SceneRoad(pts, 0, 1);
}

export function lane(road: SceneRoad, metres: number, reverse: boolean) {
  const pose = { x: 0, z: 0, heading: 0 };
  road.at(metres, reverse ? -1.68 : 1.68, pose);
  if (reverse) pose.heading -= Math.PI;
  return pose;
}

// A lookup every ten metres is enough for the verge. Keep the full polyline for placement.
export function corridor(road: SceneRoad) {
  const samples = Array.from({ length: 101 }, (_, i) => {
    const p = { x: 0, z: 0, heading: 0 };
    road.at(i * 10, 0, p);
    return p;
  });
  return (x: number, z: number, width: number) => {
    if (x < samples[0].x - width || x > samples[100].x + width ||
        z < samples[100].z - width || z > samples[0].z + width) return false;
    for (const p of samples) {
      if ((x - p.x) ** 2 + (z - p.z) ** 2 <= width * width) return true;
    }
    return false;
  };
}

export function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
