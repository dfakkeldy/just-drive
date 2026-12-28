import type { Road } from './roads';
import data from './observed-guardrails.json';

/** Observed guardrail run in EPSG:2961: road name, approximate endpoints, side (+1 right / -1 left of from->to), posts. */
export interface ObservedGuardrail {
  readonly road: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly side: -1 | 1;
  readonly posts: 'timber' | 'metal';
}

export const OBSERVED_GUARDRAILS: readonly ObservedGuardrail[] = [
  ...data.runs as unknown as readonly ObservedGuardrail[],
  // The two rails on the wooded bend of Hillsdale Road have staggered ends.
  { road: 'Hillsdale Road', from: [618948.6, 5083615.3], to: [618989.4, 5083643.3], side: -1, posts: 'timber' },
  { road: 'Hillsdale Road', from: [618943.3, 5083614.1], to: [618987.2, 5083640.9], side: 1, posts: 'timber' },
];

// Stale baked run on Southwest Ridge Road placed on the wrong (west) side before repair; strip it at runtime
// so live land shows the corrected east-side rail without requiring a land reinstall.
const WRONG_SIDE_REPAIR = {
  road: 'Southwest Ridge Road',
  point: [624360, 5100100] as const,
  wrongSide: 1, // west side on the southbound baked polyline
  radius: 120,
} as const;

const MATCH_TOL = 15;
const MIN_SPAN = 5;

interface Projection {
  station: number;
  dist: number;
  segDirE: number;
  segDirN: number;
}

function projectPoint(pts: readonly (readonly [number, number])[], cum: readonly number[], e: number, n: number): Projection {
  let bestD = Infinity, bestS = 0, bestDe = 1, bestDn = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ae, an] = pts[i], [be, bn] = pts[i + 1];
    const de = be - ae, dn = bn - an, l2 = de * de + dn * dn;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((e - ae) * de + (n - an) * dn) / l2));
    const d = Math.hypot(e - (ae + de * t), n - (an + dn * t));
    if (d < bestD) {
      const len = Math.sqrt(l2);
      bestD = d;
      bestS = cum[i] + t * len;
      bestDe = de / len;
      bestDn = dn / len;
    }
  }
  return { station: bestS, dist: bestD, segDirE: bestDe, segDirN: bestDn };
}

function cumulative(pts: readonly (readonly [number, number])[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return cum;
}

/** Match an observed run onto a single EPSG:2961 road polyline by name and position. */
export function matchObservedRun(
  road: Road,
  entry: ObservedGuardrail,
  cum?: readonly number[],
): { start: number; end: number; side: number; posts: 'timber' | 'metal' } | null {
  if (road.bridge || road.kind > 3 || road.name !== entry.road || road.pts.length < 2) return null;
  const distances = cum ?? cumulative(road.pts);
  const total = distances[distances.length - 1];
  if (total < MIN_SPAN) return null;

  const a = projectPoint(road.pts, distances, entry.from[0], entry.from[1]);
  const b = projectPoint(road.pts, distances, entry.to[0], entry.to[1]);
  const chord = Math.hypot(entry.to[0] - entry.from[0], entry.to[1] - entry.from[1]);

  if (a.dist <= MATCH_TOL && b.dist <= MATCH_TOL) {
    const span = Math.abs(b.station - a.station);
    if (span < MIN_SPAN || span > chord * 2.5 + 30) return null;
    const start = Math.min(a.station, b.station);
    const end = Math.max(a.station, b.station);
    const side = b.station > a.station ? entry.side : -entry.side;
    return { start, end, side, posts: entry.posts };
  }

  // Handle a run clipped by an area boundary or a future road split when one end lies on this road
  // and the road continues toward the other endpoint.
  if (a.dist <= MATCH_TOL || b.dist <= MATCH_TOL) {
    const on = a.dist <= MATCH_TOL ? a : b;
    const offPt = a.dist <= MATCH_TOL ? entry.to : entry.from;
    const offProj = a.dist <= MATCH_TOL ? b : a;
    if (offProj.station > 1e-3 && offProj.station < total - 1e-3) return null;
    const atStart = offProj.station <= 1e-3;
    const endPt = atStart ? road.pts[0] : road.pts[road.pts.length - 1];
    const dirSign = atStart ? -1 : 1;
    const toOffE = offPt[0] - endPt[0], toOffN = offPt[1] - endPt[1];
    const toOffLen = Math.hypot(toOffE, toOffN);
    if (toOffLen > chord + MATCH_TOL) return null;
    // Require the road's clipped end to point toward the outside endpoint.
    const dot = (toOffE * offProj.segDirE + toOffN * offProj.segDirN) * dirSign;
    if (dot <= 0) return null;
    // Also check the road does not cross a bridge gap to reach offPt when offPt is far beyond this piece.
    const span = Math.abs(offProj.station - on.station);
    if (span < 10) return null;
    const start = Math.min(a.station, b.station);
    const end = Math.max(a.station, b.station);
    const side = b.station > a.station ? entry.side : -entry.side;
    return { start, end, side, posts: entry.posts };
  }

  return null;
}

/** Apply all runtime observed guardrails to EPSG:2961 roads (modern eras only). Returns a fresh array. */
export function applyObservedGuardrails(
  roads: readonly Road[],
  modern: boolean,
  entries: readonly ObservedGuardrail[] = OBSERVED_GUARDRAILS,
): Road[] {
  if (!modern) return [...roads];
  const byName = new Map<string, ObservedGuardrail[]>();
  for (const e of entries) {
    let list = byName.get(e.road);
    if (!list) byName.set(e.road, list = []);
    list.push(e);
  }
  return roads.map(road => {
    if (road.bridge || road.kind > 3 || !road.name) return road;
    const list = byName.get(road.name);
    const repairable = road.name === WRONG_SIDE_REPAIR.road && !!road.guardrailRuns?.length;
    if (!list && !repairable) return road;

    const cum = cumulative(road.pts);
    let runs = road.guardrailRuns ? [...road.guardrailRuns] : [];
    let changed = false;

    // Remove the stale baked west-side Southwest Ridge Road run if present in live baked land.
    if (repairable) {
      const hit = projectPoint(road.pts, cum, WRONG_SIDE_REPAIR.point[0], WRONG_SIDE_REPAIR.point[1]);
      if (hit.dist <= MATCH_TOL) {
        const southbound = hit.segDirN < 0;
        const wrongSide = southbound ? WRONG_SIDE_REPAIR.wrongSide : -WRONG_SIDE_REPAIR.wrongSide;
        const filtered = runs.filter(r => !(r.side === wrongSide
          && r.end >= hit.station - WRONG_SIDE_REPAIR.radius
          && r.start <= hit.station + WRONG_SIDE_REPAIR.radius));
        if (filtered.length !== runs.length) { runs = filtered; changed = true; }
      }
    }

    if (list) {
      for (const entry of list) {
        const matched = matchObservedRun(road, entry, cum);
        if (!matched) continue;
        if (runs.some(r => r.side === matched.side && r.start <= matched.start + 0.5 && r.end >= matched.end - 0.5)) continue;
        runs.push(matched);
        changed = true;
      }
    }

    if (!changed) return road;
    return { ...road, guardrailRuns: runs };
  });
}
