import { railwayRoad } from './railway-road';
import type { Road, Roads } from './roads';
import { RAIL, railPoint, roadLength, type Access, type Ground } from './guardrail-rules';
import { surveyedOpenings } from './surveyed-road-openings';
const NO_PROPS: readonly { x: number; z: number; radius?: number }[] = [];
/** Observed runs clear the rail's own side of side-road junctions without a 18 m terrain-rule setback. */
const OBSERVED_JUNCTION = 5;

function observedSide(road: Road, along: number, x: number, z: number, heading: number): number {
  if (!road.guardrailRuns?.length) return 0;
  const c = railPoint(road, along, 0);
  const side = Math.sign((x - c.x) * Math.cos(heading) + (z - c.z) * Math.sin(heading));
  if (!side) return 0;
  const startTol = along <= 1e-6 ? 0.5 : 1e-6;
  const endTol = along >= roadLength(road) - 1e-6 ? 0.5 : 1e-6;
  return road.guardrailRuns.some(r => r.side === side && along >= r.start - startTol && along <= r.end + endTol) ? side : 0;
}

/** True when `other` extends onto `railSide` of `road` near `c`, or meets `road`'s terminating endpoint. */
function entersRailSide(road: Road, other: Road, cx: number, cz: number, cosH: number, sinH: number, railSide: number, along: number): boolean {
  const len = roadLength(road);
  if (other.kind <= 3 && (!road.name || other.name !== road.name)) {
    const endPt = along <= 15 ? road.pts[0] : len - along <= 15 ? road.pts[road.pts.length - 1] : null;
    if (endPt) {
      const endLimit = other.halfWidth + 2.5;
      for (let i = 0; i < other.pts.length - 1; i++) {
        const [ax, az] = other.pts[i], [bx, bz] = other.pts[i + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((endPt[0] - ax) * dx + (endPt[1] - az) * dz) / l2));
        if (Math.hypot(endPt[0] - ax - dx * t, endPt[1] - az - dz * t) <= endLimit) return true;
      }
    }
  }
  const threshold = road.halfWidth * 0.5, r2 = 35 * 35;
  for (let i = 0; i < other.pts.length - 1; i++) {
    const [ax, az] = other.pts[i], [bx, bz] = other.pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    if (!l2) {
      if ((ax - cx) ** 2 + (az - cz) ** 2 <= r2 && ((ax - cx) * cosH + (az - cz) * sinH) * railSide > threshold) return true;
      continue;
    }
    const t0 = ((cx - ax) * dx + (cz - az) * dz) / l2;
    const d2 = (ax + dx * t0 - cx) ** 2 + (az + dz * t0 - cz) ** 2;
    if (d2 > r2) continue;
    const dt = Math.sqrt(Math.max(0, r2 - d2) / l2);
    const tLo = Math.max(0, t0 - dt), tHi = Math.min(1, t0 + dt);
    if (tLo > tHi) continue;
    const aLo = ((ax + dx * tLo - cx) * cosH + (az + dz * tLo - cz) * sinH) * railSide;
    const aHi = ((ax + dx * tHi - cx) * cosH + (az + dz * tHi - cz) * sinH) * railSide;
    if (aLo > threshold || aHi > threshold) return true;
  }
  return false;
}

/** Mapped track lines sometimes end down the bank: require an actual driveable shoulder ramp. */
export function railAccess(roads: Roads, ground: Ground, village?: readonly [number, number], surveyed = true, props: readonly { x: number; z: number; radius?: number }[] = []): Access {
  const openings = surveyed && village ? surveyedOpenings(roads, village) : [];
  // Props are supplied by the area's parsed props.json, in the same world coordinates as roads.
  const cells = new Map<number, { x: number; z: number; radius?: number }[]>();
  const key = (x: number, z: number) => (x + 16384) * 32768 + z + 16384;
  for (const p of props) {
    const k = key(Math.floor(p.x / 64), Math.floor(p.z / 64)), bucket = cells.get(k) ?? [];
    bucket.push(p); cells.set(k, bucket);
  }
  return (road, p) => {
    const obsSide = observedSide(road, p.along, p.x, p.z, p.heading);
    if (obsSide) {
      const c = railPoint(road, p.along, 0);
      const atAbutment = (p.along <= RAIL.pitch || roadLength(road) - p.along <= RAIL.pitch) && !roads.bridgeDeck?.(c.x, c.z, 0.2);
      if (!atAbutment) {
        if (roads.bridgeDeck?.(p.x, p.z, RAIL.shoulder + .8)) return true;
      }
    } else {
      if (roads.bridgeArea?.(p.x, p.z, RAIL.shoulder + .8)) return true;
    }
    const cx = Math.floor(p.x / 64), cz = Math.floor(p.z / 64);
    for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++)
      for (const prop of cells.get(key(i, j)) ?? NO_PROPS)
        if (Math.abs((prop.x - p.x) * Math.cos(p.heading) + (prop.z - p.z) * Math.sin(p.heading)) < (prop.radius ?? .8) + .3
          && Math.abs((prop.x - p.x) * Math.sin(p.heading) - (prop.z - p.z) * Math.cos(p.heading)) < (prop.radius ?? .8) + RAIL.pitch) return true;
    if (openings.some(o => o.road === road && Math.abs(p.along - o.along) <= o.width / 2)) return true;
    if (obsSide && roads.forEachNearbySegment) {
      const c = railPoint(road, p.along, 0), cosH = Math.cos(p.heading), sinH = Math.sin(p.heading);
      let blocked = false;
      roads.forEachNearbySegment(p.x, p.z, 25, (other, seg) => {
        if (blocked || other === road || other.bridge || other.kind > 4 || railwayRoad(other)) return;
        if (road.name && other.name === road.name && other.kind <= 3) return;
        if (road.railContinuation?.id === other.id && other.railContinuation?.id === road.id) return;
        const [ax, az] = other.pts[seg], [bx, bz] = other.pts[seg + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / l2));
        const d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t);
        const limit = other.halfWidth + (other.kind <= 3 ? OBSERVED_JUNCTION : RAIL.clearance);
        if (d > limit) return;
        if (entersRailSide(road, other, c.x, c.z, cosH, sinH, obsSide, p.along)) blocked = true;
      }, road);
      return blocked;
    }
    const hit = roads.nearest(p.x, p.z, 30, r => r !== road && !railwayRoad(r) && (r.bridge || r.kind <= 4));
    if (!hit || hit.dist > hit.road.halfWidth + (hit.road.kind <= 3 ? RAIL.junction : RAIL.clearance)) return false;
    if (hit.road.kind <= 3 || hit.road.bridge) return true;
    const side = Math.sign((p.x - hit.x) * Math.cos(p.heading) + (p.z - hit.z) * Math.sin(p.heading)) || 1;
    // The rail point already identifies its own side, independent of the crossing track's heading.
    const centre = roads.nearest(p.x, p.z, 20, r => r === road);
    if (!centre) return false;
    const ownSide = Math.sign((p.x - centre.x) * Math.cos(p.heading) + (p.z - centre.z) * Math.sin(p.heading)) || side;
    const a = railPoint(road, p.along, ownSide * road.halfWidth), b = railPoint(road, p.along, ownSide * (road.halfWidth + 8));
    const h = ground(a.x, a.z), f = ground(b.x, b.z);
    return h !== null && f !== null && Math.abs(h - f) <= 1.6;
  };
}
