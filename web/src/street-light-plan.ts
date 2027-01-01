/**
 * Which power poles of Port Hawkesbury carry a street lamp, and the few separate posts. Loaded with the town only.
 *
 * `inferred-street-lights.json` is a plan, not a survey. Lamps that were really seen stay in observed-street-lamps.json
 * and in the surveyed streets (hawkesbury-*.ts); the plan only fills the dark places between them. tools/street-lights-browser.mjs
 * makes it from the running game and checks it against the drawn town.
 */
import plan from './inferred-street-lights.json';
import type { Lamp } from './street-lanterns';
import type { Road } from './roads';
import type { Building } from './buildings';

interface PlannedPole { x: number; y: number; heading: number; wireHeading?: number; road: number; n: number; light: boolean }
/** [road id, pole number, baked east, baked north, compass bearing of the arm] */
export type PoleRow = readonly number[];
export type PostRow = readonly number[];

export const POST_HEIGHT = 8;

/**
 * Hang the planned lamps on the poles. A pole keeps its place, its wires and its crossarm; only the lamp's arm turns toward
 * the street. A row whose pole is gone, or stands elsewhere after a new bake, does nothing.
 */
export function lightPoles<P extends PlannedPole>(poles: readonly P[], rows: readonly PoleRow[] = plan.poles): P[] {
  const planned = new Map(rows.map(r => [r[0] + ':' + r[1], r]));
  return poles.map(p => {
    const row = planned.get(p.road + ':' + p.n);
    if (!row || Math.hypot(p.x - row[2], p.y - row[3]) > .05) return p;
    return { ...p, light: true, heading: row[4], wireHeading: p.wireHeading ?? p.heading };
  });
}

/** Metres from a point to a line of points (closed: to the nearest side of an outline). */
function away(line: readonly (readonly number[])[], e: number, n: number, closed = false): number {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < line.length; i++) {
    const a = line[i ? i - 1 : line.length - 1], b = line[i], dx = b[0] - a[0], dn = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((e - a[0]) * dx + (n - a[1]) * dn) / (dx * dx + dn * dn || 1)));
    best = Math.min(best, Math.hypot(a[0] + dx * t - e, a[1] + dn * t - n));
  }
  return best;
}
function inOutline(ring: readonly (readonly number[])[], e: number, n: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if ((ring[i][1] > n) !== (ring[j][1] > n) && e < (ring[j][0] - ring[i][0]) * (n - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside;
  return inside;
}
/** The planned separate posts, [east, north, bearing to the street]. One that a later road or building covers is left out. */
export function lightPosts(roads: readonly Pick<Road, 'pts' | 'halfWidth'>[], buildings: readonly Pick<Building, 'x' | 'y' | 'footprint'>[],
  rows: readonly PostRow[] = plan.posts): Lamp[] {
  const close = (p: readonly number[], e: number, n: number, m: number) => Math.abs(p[0] - e) < m && Math.abs(p[1] - n) < m;
  return rows.filter(([e, n]) =>
    !roads.some(r => r.pts.some(p => close(p, e, n, 60)) && away(r.pts, e, n) < (r.halfWidth || 3) + .65)
    && !buildings.some(b => close([b.x, b.y], e, n, 200) && (inOutline(b.footprint, e, n) || away(b.footprint, e, n, true) < .6)))
    .map(([east, north, road]) => ({ kind: 'straight', east, north, height: POST_HEIGHT, road }));
}
