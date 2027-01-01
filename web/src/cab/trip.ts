import { AREA_CROSSINGS, AREA_CROSSINGS_SHORE_AFTER, AREA_SIGN_LABELS, crossingsForArea, shoreAfterCrossingFor, type AreaCrossing } from '../area-crossings-rules';
import { siteEntrances } from './approaches';
import { cruiseSpeed, limitAt } from '../speed-profile';
import { curbsNear, locate, planRoute, stoppedCurb, type Route, type CabNetwork, type Curb, type NoRoute, type StopRequest } from './route';

export type TripStop = StopRequest & { area: string; label: string; east?: number; north?: number };
export type CabMode = 'regular' | 'crazy';
export interface TripMap {
  area: string;
  village: readonly [number, number];
  mid: readonly number[];
  net: CabNetwork;
}
export interface Itinerary {
  stops: readonly TripStop[];
  index: number;
  mode: CabMode;
  /** The same Judique gate has two entries on different Port Hood bakes. */
  portHoodOverlap?: boolean;
  gates: readonly string[];
  remaining: number;
  onward: readonly Pick<Path, 'gates' | 'metres' | 'stop'>[];
  stop: { street: string | null; east: number; north: number; distance: number };
}
type Pose = { x: number; z: number; heading: number; speed?: number };
export type MapLoader = ((area: string) => Promise<TripMap>) & {
  boxes?: () => Promise<Map<string, readonly number[]>>;
};
export const gateKey = (c: AreaCrossing) => [c.from, c.to, c.gateE, c.gateN].join('/');
const gates = new Map([...AREA_CROSSINGS, ...AREA_CROSSINGS_SHORE_AFTER].map(c => [gateKey(c), c]));
const rad = Math.PI / 180;

export function approach(map: TripMap, c: AreaCrossing): StopRequest {
  return { x: c.gateE - map.village[0], z: map.village[1] - c.gateN, exit: { road: c.road, heading: c.gateHeading * rad } };
}
export function arrival(map: TripMap, c: AreaCrossing): Pose | null {
  const x = c.arriveE - map.village[0], z = map.village[1] - c.arriveN, heading = c.arriveHeading * rad;
  const p = locate(map.net, x, z, heading);
  return p && p.dist <= c.halfWidth && Math.cos(p.turned) > .85 && map.net.graph.edges[p.edge].roadName === c.road ? { x, z, heading } : null;
}

export function validStop(s: TripStop): boolean {
  return !!s && Object.hasOwn(AREA_SIGN_LABELS, s.area) && typeof s.label === 'string' && !!s.label &&
    !s.exit && Number.isFinite(s.x) && Number.isFinite(s.z) &&
    (s.junction === undefined || Array.isArray(s.junction) && s.junction.length === 2 &&
      s.junction[0] !== s.junction[1] && s.junction.every(name => typeof name === 'string' && !!name)) &&
    (s.accepted === undefined || !!s.accepted && [s.accepted.x, s.accepted.z, s.accepted.heading].every(Number.isFinite)) &&
    (s.entrance === undefined || !!s.entrance && !s.civic && !s.junction && siteEntrances.some(a =>
      s.area === a.area && s.east === a.east && s.north === a.north && s.street === a.street && s.reach === a.reach &&
      Math.hypot(s.entrance!.x - s.x - (a.e - a.east), s.entrance!.z - s.z - (a.north - a.n)) < .01)) &&
    (s.frontage === undefined || !!s.frontage && [s.frontage.x, s.frontage.z].every(Number.isFinite)) &&
    (s.reach === undefined || Number.isFinite(s.reach) && s.reach > 0) &&
    (s.east === undefined && s.north === undefined || Number.isFinite(s.east) && Number.isFinite(s.north));
}
export function localStop(map: TripMap, s: TripStop): boolean {
  if (!validStop(s) || s.area !== map.area) return false;
  // For an address the target is on the frontage. Check the original building point.
  const point = s.civic ?? s;
  return (!s.civic || s.civic.area === s.area && Number.isInteger(s.civic.roadId) &&
    [s.civic.x, s.civic.z, s.civic.east, s.civic.north].every(Number.isFinite) &&
    (s.east === undefined || s.east === s.civic.east && s.north === s.civic.north)) &&
    (point.east === undefined || Math.hypot(point.east - map.village[0] - point.x, point.north! - map.village[1] + point.z) < .5);
}

export function nextLeg(map: TripMap, trip: Itinerary): StopRequest | null {
  const target = trip.stops[trip.index];
  if (!trip.gates.length) return localStop(map, target) ? target : null;
  const c = gates.get(trip.gates[0]);
  return c?.from === map.area && crossingsForArea(map.area, map.mid).some(g => gateKey(g) === trip.gates[0]) ? approach(map, c) : null;
}

interface Section { map: TripMap; route: Route }
export interface Path {
  /** Only for the open preview. Transfers carry the gates, never a graph. */
  sections?: Section[];
  gates: string[];
  metres: number;
  seconds: number;
  curb: Curb;
  /** A stop within reach can leave the car exactly where it was. */
  end: Pose;
  stop: Itinerary['stop'];
}
interface Visit { sections?: Section[]; via?: AreaCrossing; gates: string[]; seconds: number; metres: number; estimate: number }

// A lower bound on map loads. It orders the search but never authorizes a ride.
function hopsTo(area: string): Map<string, number> {
  const hops = new Map([[area, 0]]);
  for (const [to, count] of hops) for (const c of gates.values())
    if (c.to === to && !hops.has(c.from)) hops.set(c.from, count + 1);
  return hops;
}

// Each directed arrival is a separate search state. A map can have several
// disconnected pieces. Reaching one says nothing about the others.
export async function findTrip(start: TripMap, at: Pose, target: TripStop, half: number, load: MapLoader, options: { preview?: boolean; mode?: CabMode } = {}): Promise<Path | NoRoute> {
  const { preview, mode } = options;
  if (!validStop(target)) return 'no-street';
  if (!locate(start.net, at.x, at.z, at.heading)) return 'off-road';
  const goal = await load(target.area);
  if (!localStop(goal, target) || !curbsNear(goal.net, target, half).length) return 'no-street';
  const hops = hopsTo(goal.area);
  const pending: Visit[] = [{ gates: [], seconds: 0, metres: 0, estimate: 0 }];
  const seen = new Set<string>(), failed = new Set<string>();
  let best: Path | null = null;
  while (pending.length) {
    pending.sort((a, b) => b.estimate - a.estimate || b.seconds - a.seconds);
    const v = pending.pop()!;
    if (best && v.estimate > best.gates.length) break;
    let map = start, pose = at;
    if (v.via) {
      const key = gateKey(v.via);
      if (seen.has(key) || failed.has(v.via.to)) continue;
      seen.add(key);
      try { map = await load(v.via.to); } catch { failed.add(v.via.to); continue; }
      const c = shoreAfterCrossingFor(v.via, map.mid), p = arrival(map, c);
      if (!p) continue;
      pose = p;
      const seam = Math.hypot(c.gateE - c.arriveE, c.gateN - c.arriveN);
      v.metres += seam;
      const start = locate(map.net, p.x, p.z, p.heading)!;
      v.seconds += seam / cruiseSpeed(map.net.graph.edges[start.edge], limitAt(map.net.profiles[start.edge], start.s).kmh);
    }
    if (map.area === goal.area) {
      const here = !v.via && pose.speed !== undefined && stoppedCurb(map.net, pose, target, half);
      const r = here ? { curb: here, metres: 0, seconds: 0, legs: [], startRound: false }
        : planRoute(map.net, pose, target, half, { speed: mode === 'crazy' ? 0 : pose.speed });
      if (typeof r !== 'string') {
        const { curb } = r, seconds = v.seconds + r.seconds;
        const point = target.civic ?? target;
        const { x, z, heading } = here ? pose : curb;
        const end = { x, z, heading, speed: 0 };
        const stop = { east: map.village[0] + x, north: map.village[1] - z, street: curb.street, distance: Math.hypot(x - point.x, z - point.z) };
        if (!best || stop.distance < best.stop.distance - 15 || stop.distance <= best.stop.distance + 15 && seconds < best.seconds)
          best = { sections: preview ? [...v.sections ?? [], { map, route: r }] : undefined,
            gates: v.gates, seconds, metres: v.metres + r.metres, curb, end, stop };
      }
    }
    if (best && v.gates.length >= best.gates.length) continue;
    for (const gate of crossingsForArea(map.area, map.mid)) {
      const key = gateKey(gate), estimate = v.gates.length + 1 + (hops.get(gate.to) ?? Infinity);
      if (seen.has(key) || best && estimate > best.gates.length) continue;
      const route = planRoute(map.net, pose, approach(map, gate), half, { speed: mode === 'crazy' ? 0 : pose.speed });
      if (typeof route === 'string') continue;
      pending.push({ sections: preview ? [...v.sections ?? [], { map, route }] : undefined,
        via: gate, gates: [...v.gates, key], estimate, metres: v.metres + route.metres, seconds: v.seconds + route.seconds });
    }
  }
  return best ?? (failed.size ? 'not-ready' : 'not-connected');
}

export interface Transfer {
  trip: Itinerary;
  replan?: boolean;
  control: 'manual' | 'stopped' | 'driving';
  progress: { metres: number; seconds: number; rounds: number; reroutes: number; recoveries: number; takeovers: number };
}
function connects(keys: readonly string[], from: string, to: string): boolean {
  if (!Array.isArray(keys) || new Set(keys).size !== keys.length) return false;
  let area = from;
  for (const key of keys) {
    const c = gates.get(key);
    if (!c || c.from !== area) return false;
    area = c.to;
  }
  return area === to;
}

export function readTransfer(raw: unknown, map: TripMap): Transfer | null {
  const data = raw as Transfer, t = data?.trip;
  if (!t || !['regular', 'crazy'].includes(t.mode) || !['manual', 'stopped', 'driving'].includes(data.control) ||
    !Array.isArray(t.stops) || !t.stops.every(validStop) || !Number.isInteger(t.index) || !t.stops[t.index] ||
    !Array.isArray(t.onward) || t.onward.length !== t.stops.length - t.index - 1 ||
    !t.onward.every((p, i) => p && connects(p.gates, t.stops[t.index + i].area, t.stops[t.index + i + 1].area) &&
      Number.isFinite(p.metres) && p.stop && [p.stop.east, p.stop.north, p.stop.distance].every(Number.isFinite)) ||
    !Array.isArray(t.gates) || !Number.isFinite(t.remaining) || t.remaining < 0 ||
    !t.stop || ![t.stop.east, t.stop.north, t.stop.distance].every(Number.isFinite) ||
    !data.progress || ![data.progress.metres, data.progress.seconds, data.progress.rounds, data.progress.reroutes,
      data.progress.recoveries, data.progress.takeovers].every(v => Number.isFinite(v) && v >= 0)) return null;
  if (data.replan === true) return data.control === 'manual' ? data : null;
  return connects(t.gates, map.area, t.stops[t.index].area) && nextLeg(map, t) ? data : null;
}
