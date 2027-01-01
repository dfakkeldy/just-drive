import { accessRoad } from './cab/approaches';
import { cabNetwork, roundStation, type CabNetwork } from './cab/route';
import type { Roads } from './roads';
import type { PlacedRoadSign } from './road-signs';
import type { Manifest } from './terrain';
import { projectOnEdge, sampleEdge, type TourEdge } from './tour-rules';
import { limitAt, type SpeedStep } from './speed-profile';

type SignRoads = Pick<Roads, 'roads' | 'forEachNearbySegment'> & {
  bridgeRuns(): readonly { pts: readonly (readonly [number, number])[]; halfWidth: number }[];
};

/** Build once after the town has fitted its roads and moved the surveyed posts. */
export function signedNetwork(roads: SignRoads, manifest: Manifest, signs: readonly PlacedRoadSign[]) {
  const { village, mid, playableExtension } = manifest, [east, north] = village;
  const runs = roads.bridgeRuns(), onSpan = (x: number, z: number) => runs.some(r => r.pts.some((b, i) => {
    if (!i) return false;
    const a = r.pts[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r.halfWidth + 1;
  }));
  const boards = signs.filter(s => s.entry.kind === 'speed' && Number(s.entry.text) > 0)
    .map(s => ({ road: s.entry.road, x: s.cx, z: s.cz, heading: s.entry.bearing * Math.PI / 180, kmh: Number(s.entry.text) }));
  const net = cabNetwork(roads.roads,
    mid ? [mid[0] - east + 120, north - mid[3] + 120, mid[2] - east - 120, north - mid[1] - 120] : null,
    playableExtension ? [playableExtension[0] - east, north - playableExtension[3], playableExtension[2] - east, north - playableExtension[1]] : null,
    [], onSpan, { village, boards });
  return { ...net, ...speedSigns(net, roads, village, signs) };
}

export interface Transition { edge: TourEdge; step: SpeedStep; entry: boolean }
/** A single board on the outgoing shoulder serves all the turns into that direction. */
export function transitions(net: CabNetwork): Transition[] {
  const needed = new Set<number>(), out: Transition[] = [];
  for (const e of net.graph.edges) {
    for (const link of net.links[e.id]) {
      const station = link.round ? roundStation(e) : e.length;
      const next = link.round ? e.length - station : 0;
      if (limitAt(net.profiles[e.id], station).kmh !== limitAt(net.profiles[link.to], next).kmh) needed.add(link.to);
    }
  }
  for (const edge of net.graph.edges) {
    if (edge.wrongWay) continue;
    const steps = net.profiles[edge.id];
    if (needed.has(edge.id)) out.push({ edge, step: steps[0], entry: true });
    for (let i = 1; i < steps.length; i++)
      if (steps[i].kmh !== steps[i-1].kmh) out.push({ edge, step: steps[i], entry: false });
  }
  return out;
}

function clear(roads: SignRoads, x: number, z: number): boolean {
  let ok = true;
  roads.forEachNearbySegment(x, z, 1, (r, i) => {
    if (!ok || r.kind > 3 && !(r.kind === 4 && accessRoad(r).length)) return;
    const [a, b] = r.pts[i], dx = r.pts[i+1][0] - a, dz = r.pts[i+1][1] - b;
    const t = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz || 1)));
    if (Math.hypot(x-a-t*dx, z-b-t*dz) < r.halfWidth + .7) ok = false;
  });
  return ok;
}

export function speedSigns(net: CabNetwork, roads: SignRoads, village: readonly [number, number], existing: readonly PlacedRoadSign[]) {
  const entryAt = new Map<number, number>(), generated: PlacedRoadSign[] = [];
  const posts = [...existing];
  for (const { edge, step, entry } of transitions(net)) {
    const until = net.profiles[edge.id].find(p => p.kmh !== step.kmh && p.at > step.at)?.at ?? edge.length;
    const start = entry ? Math.min(12, until / 2) : step.at;
    const p = sampleEdge(edge, start, 0, { x: 0, z: 0, heading: 0 });
    // A nearby board can face a parallel arm of the same junction.
    // Reuse it only if its foot projects onto this exact outgoing edge.
    let reuse: number | undefined;
    for (const b of posts) {
      if (b.entry.kind !== 'speed' || b.entry.road !== (edge.roadName ?? '') || b.entry.text !== String(step.kmh)
          || Math.hypot(b.cx-p.x, b.cz-p.z) > (entry ? 18 : 1)) continue;
      const hit = projectOnEdge(edge, b.cx, b.cz, { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 });
      if (hit.dist < .25 && Math.cos(b.yaw + hit.heading) > .75 && hit.s < until
          && (entry || Math.abs(hit.s - step.at) < .25)) { reuse = hit.s; break; }
    }
    if (reuse !== undefined) {
      if (entry) entryAt.set(edge.id, reuse);
      continue;
    }
    // Look along the outgoing verge first. At an interior change keep the
    // station fixed and move the post farther out if a road runs alongside.
    let x = 0, z = 0, s = start, found = false;
    search: for (const extra of [0, 1, 2, 3, 4, 6, 8]) {
      for (s = start; s <= (entry ? Math.max(start, Math.min(30, until - .5)) : start); s += 1) {
        sampleEdge(edge, s, 0, p);
        const width = Math.max(edge.halfWidth, (edge.throughLane?.(s) ?? 0) + 1.7);
        x = p.x + Math.cos(p.heading) * (width + 1.45 + extra);
        z = p.z + Math.sin(p.heading) * (width + 1.45 + extra);
        if (clear(roads, x, z) && !posts.some(b => Math.hypot(b.x - x, b.z - z) < 3)) { found = true; break search; }
      }
    }
    if (!found) continue;
    if (entry) entryAt.set(edge.id, s);
    const board: PlacedRoadSign = {
      entry: { kind: 'speed', road: edge.roadName ?? '', at: [x + village[0], village[1] - z], side: 1,
        bearing: (p.heading * 180 / Math.PI + 360) % 360, text: String(step.kmh), size: [.85, 1.12] },
      roadId: edge.roadId, x, z, cx: p.x, cz: p.z, yaw: -p.heading, width: .85, height: 1.12, bottomY: 1.8, twoPost: false,
    };
    generated.push(board); posts.push(board);
  }
  return { entryAt, generated };
}
