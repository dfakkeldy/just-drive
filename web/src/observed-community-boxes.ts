import type { Road } from './roads';
import data from './observed-community-boxes.json';

/** Observed Canada Post community mailbox bank in EPSG:2961: road name, approximate road point, travel bearing (deg CW from N), side (+1 right / -1 left of bearing), module count (2..4). */
export interface ObservedCommunityBox {
  readonly road: string;
  readonly at: readonly [number, number];
  readonly bearing: number;
  readonly side: -1 | 1;
  readonly modules: 2 | 3 | 4;
  readonly offset?: number;
}

export interface RawCommunityBox {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly modules: number;
}

export const OBSERVED_COMMUNITY_BOXES: readonly ObservedCommunityBox[] =
  data.boxes as unknown as readonly ObservedCommunityBox[];

const MATCH_TOL = 15;
const DEFAULT_OFFSET = 2.2;
const DEDUPE_DIST = 20;

interface Projection {
  dist: number;
  e: number;
  n: number;
  dirE: number;
  dirN: number;
  midE: number;
  midN: number;
}

function projectToRoad(
  pts: readonly (readonly [number, number])[],
  e: number,
  n: number,
  uE: number,
  uN: number,
): Projection | null {
  let best: Projection | null = null;
  let bestAlign = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ae, an] = pts[i], [be, bn] = pts[i + 1];
    const de = be - ae, dn = bn - an, l2 = de * de + dn * dn;
    if (!l2) continue;
    const len = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((e - ae) * de + (n - an) * dn) / l2));
    const pe = ae + de * t, pn = an + dn * t;
    const dist = Math.hypot(e - pe, n - pn);
    const dirE = de / len, dirN = dn / len;
    const align = Math.abs(dirE * uE + dirN * uN);
    const midE = (ae + be) * 0.5, midN = (an + bn) * 0.5;
    const better = !best
      || dist < best.dist - 1e-9
      || (Math.abs(dist - best.dist) <= 1e-9 && (
        align > bestAlign + 1e-9
        || (Math.abs(align - bestAlign) <= 1e-9 && (midE < best.midE - 1e-9 || (Math.abs(midE - best.midE) <= 1e-9 && midN < best.midN)))
      ));
    if (better) {
      best = { dist, e: pe, n: pn, dirE, dirN, midE, midN };
      bestAlign = align;
    }
  }
  return best;
}

/** Place one observed community mailbox bank on the matching road's shoulder, facing back toward the roadway. */
export function matchObservedCommunityBox(
  roads: readonly Road[],
  entry: ObservedCommunityBox,
): RawCommunityBox | null {
  const rad = (entry.bearing * Math.PI) / 180;
  const uE = Math.sin(rad), uN = Math.cos(rad);
  let best: { road: Road; proj: Projection } | null = null;
  for (const road of roads) {
    if (road.name !== entry.road || road.bridge || road.pts.length < 2) continue;
    const proj = projectToRoad(road.pts, entry.at[0], entry.at[1], uE, uN);
    if (!proj || proj.dist > MATCH_TOL) continue;
    if (!best || proj.dist < best.proj.dist) best = { road, proj };
  }
  if (!best) return null;
  const { road, proj } = best;
  const align = proj.dirE * uE + proj.dirN * uN;
  const fwdE = align >= 0 ? proj.dirE : -proj.dirE;
  const fwdN = align >= 0 ? proj.dirN : -proj.dirN;
  // Right-of-travel normal in (E, N) is (+fwdN, -fwdE).
  const lat = road.halfWidth + (entry.offset ?? DEFAULT_OFFSET);
  const x = proj.e + entry.side * fwdN * lat;
  const y = proj.n - entry.side * fwdE * lat;
  // Front doors face back toward the road centreline: (-side * fwdN, +side * fwdE).
  const faceE = -entry.side * fwdN, faceN = entry.side * fwdE;
  const heading = ((Math.atan2(faceE, faceN) * 180) / Math.PI + 360) % 360;
  return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, heading: Math.round(heading * 100) / 100, modules: entry.modules };
}

/** Merge matched observed community mailbox banks into a raw props object, skipping any within DEDUPE_DIST of existing boxes. */
export function mergeObservedCommunityBoxes<T extends { communityBoxes?: RawCommunityBox[] }>(
  props: T,
  roads: readonly Road[],
  entries: readonly ObservedCommunityBox[] = OBSERVED_COMMUNITY_BOXES,
): T {
  const existing = Array.isArray(props.communityBoxes) ? props.communityBoxes : [];
  const added: RawCommunityBox[] = [];
  for (const entry of entries) {
    const placed = matchObservedCommunityBox(roads, entry);
    if (!placed) continue;
    const nearExisting = existing.some(b => Math.hypot(b.x - placed.x, b.y - placed.y) < DEDUPE_DIST);
    const nearAdded = added.some(b => Math.hypot(b.x - placed.x, b.y - placed.y) < DEDUPE_DIST);
    if (!nearExisting && !nearAdded) added.push(placed);
  }
  if (!added.length) return props;
  return { ...props, communityBoxes: [...existing, ...added] };
}
