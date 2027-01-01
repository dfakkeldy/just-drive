import data from './traffic-demand.json';
import { railwayRoad } from './railway-road';
import type { Road } from './roads';

type Street = Pick<Road, 'id' | 'name' | 'pts' | 'kind' | 'railway' | 'tags' | 'startDirection'>;
type Status = 'measured' | 'estimated' | 'unavailable';
type Direction = 1 | -1;
export interface TrafficDemand {
  /** Both directions at this cross-section, then the requested direction across all its lanes. */
  aadt: number;
  daily: number;
  vehiclesPerHour: number;
  status: Status;
  directionStatus: Status;
  truckStatus: Status;
  /** Census key and survey date. Estimated extensions retain the evidence they used. */
  source: string | null;
  year: number | null;
  date: string | null;
  location: string | null;
  truckShare: number;
  workShare: number;
  passengerShare: number;
}

const unavailable: TrafficDemand = Object.freeze({
  aadt: 0, daily: 0, vehiclesPerHour: 0, status: 'unavailable', directionStatus: 'unavailable',
  truckStatus: 'unavailable', source: null, year: null, date: null, location: null,
  truckShare: 0, workShare: 0, passengerShare: 0,
});

// WSP, Reeves Street Safety Study, June 2014. B-11E/W weekly means for
// hours ending 1 through 24. Only the shape transfers to another year.
const east = [23,18,16,19,30,82,181,286,358,363,437,467,534,499,498,501,519,455,352,318,229,179,116,46];
const west = [28,16,11,16,20,78,124,216,337,330,401,473,551,507,492,525,567,543,378,304,246,177,99,41];
function normalize(values: number[]) {
  const sum = values.reduce((a, b) => a + b);
  return values.map(v => v / sum);
}
const town = [normalize(east), normalize(west)];
const pooled = normalize(east.map((v, i) => v + west[i]));
// Smooth the peaks a little on through routes with overnight freight.
const highway = pooled.map(v => .88 * v + .12 / 24);

interface Station { date: string; location: string; counts: number[]; trucks: (number | null)[] }
interface Run { start: number; source: string; positive: number; local: boolean; oneWay: boolean }
interface Match { name: string; ends: number[][]; length: number; runs: Run[] }
const maps: Record<string, Record<number, Match>> = data.maps;
const stations: Record<string, Station> = data.stations;
type Point = readonly [number, number];
const distance = (a: Point, b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const roadLength = (r: Street) => r.pts.reduce((s, p, i) => i ? s + distance(p, r.pts[i - 1]) : 0, 0);

function orientation(road: Street, length: number, match?: Match) {
  if (!match || road.name !== match.name || Math.abs(length - match.length) > 12) return 0;
  const [a, b] = match.ends, start = road.pts[0], end = road.pts[road.pts.length - 1];
  // Allow small paint and junction fits. Never attach a reused id by itself.
  const tolerance = Math.min(15, length * .25);
  if (distance(start, a) < tolerance && distance(end, b) < tolerance) return 1;
  if (distance(start, b) < tolerance && distance(end, a) < tolerance) return -1;
  return 0;
}

// Distinct nearby public streets approximate settlement. An end meeting
// another line is more likely to carry through traffic than a dead end.
function neighbourhood(roads: readonly Street[]) {
  const cells = new Map<string, Set<string>>();
  const endpoints = new Map<string, { point: Point; road: Street }[]>();
  const joined = new Set<Point>();
  const bucket = ([x,z]: Point, i = 0, j = 0) => Math.floor(x/8)+i + ',' + (Math.floor(z/8)+j);
  const key = ([x, z]: Point, i = 0, j = 0) => Math.floor(x/300) + i + ',' + (Math.floor(z/300) + j);
  for (const r of roads) {
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) {
      const end = { point: p, road: r };
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const k = bucket(p,i,j);
        if (!endpoints.has(k)) endpoints.set(k, []);
        endpoints.get(k)!.push(end);
      }
      if (!r.name) continue;
      const cell = key(p);
      if (!cells.has(cell)) cells.set(cell, new Set());
      cells.get(cell)!.add(r.name);
    }
  }
  // A side road often ends partway along another line. Check its vertices
  // too. The baked network has a vertex about every four metres.
  for (const road of roads) for (const p of road.pts) {
    const ends = endpoints.get(bucket(p));
    if (ends) for (const end of ends)
      if (end.road !== road && distance(end.point,p) <= 5) joined.add(end.point);
  }
  return (road: Street) => {
    const nearby = new Set<string>();
    let links = 0;
    for (const p of [road.pts[0], road.pts[road.pts.length - 1]]) {
      if (joined.has(p)) links++;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
        cells.get(key(p, i, j))?.forEach(name => nearby.add(name));
    }
    return { density: Math.min(1, nearby.size / 18), links };
  };
}

function estimate(road: Street, length: number, density: number, links: number) {
  const name = road.name ?? '';
  const trunk = road.kind === 1 || /^Highway \d+$/.test(name);
  const industrial = name === 'Industrial Park Road';
  const through = length > 1500 || links === 2;
  const truck = industrial ? .16 : /^Highway 10[45]/.test(name) ? .15 : trunk ? .06 : .04;
  const work = industrial ? .32 : road.kind === 3 ? .36 : trunk ? .19 : .23;
  let daily: number;
  if (industrial) daily = 1700;
  else if (trunk) daily = 1700 + density * 2200;
  else if (road.kind === 3) daily = (through ? 55 : 20) + density * 50;
  else daily = (through ? 160 : 60) + density * (through ? 780 : 280);
  return { aadt: Math.round(daily), truck, work };
}

interface Span {
  from: number;
  forward: TrafficDemand;
  reverse: TrafficDemand;
  curves: number[][];
}
function profile(road: Street, length: number, match: Match | undefined, fit: number,
                 fallback: ReturnType<typeof estimate>) {
  const spans: Span[] = [];
  const runs = match?.runs ?? [];
  for (let i = 0; i < Math.max(1, runs.length); i++) {
    const { start, source, positive, local, oneWay } = runs[i] ?? { start: 0, source: null, positive: 1 };
    const station = source ? stations[source] : undefined;
    const counts = station?.counts;
    const aadt = counts ? counts[0] + (counts[1] ?? 0) : fallback.aadt;
    const split = counts?.length === 2;
    const status = local ? 'measured' : 'estimated';
    const direction = (dir: Direction): TrafficDemand => {
      if ((road.startDirection && road.startDirection !== dir) || (oneWay && dir !== fit)) return unavailable;
      const index = positive === dir * fit ? 0 : 1;
      // A known split describes the whole corridor. A stand-alone
      // one-way street without a counter has just one modelled flow.
      const daily = split ? counts[index] : !station && road.startDirection ? aadt : aadt / 2;
      const pct = station?.trucks[split ? index : 0];
      const truckShare = pct == null ? fallback.truck : pct / 100;
      const workShare = (1 - truckShare) * fallback.work;
      return {
        aadt, daily, vehiclesPerHour: 0, status, directionStatus: split ? status : 'estimated',
        truckStatus: pct == null ? 'estimated' : status, truckShare, workShare,
        passengerShare: 1 - truckShare - workShare, source,
        year: station ? Number(station.date.slice(0, 4)) : null,
        date: station?.date ?? null, location: station?.location ?? null,
      };
    };
    const curve = /^Highway 10[45]/.test(road.name ?? '') ? highway : pooled;
    const curves = road.name === 'Reeves Street' && station
      ? (positive === fit ? town : [town[1], town[0]]) : [curve, curve];
    const from = !match ? 0 : length * (fit === 1 ? start / match.length
      : 1 - (runs[i + 1]?.start ?? match.length) / match.length);
    spans.push({ from, forward: direction(1), reverse: direction(-1), curves });
  }
  return spans.sort((a, b) => a.from - b.from);
}

/** Build once with Roads.roads (world x,z). Query the original road objects.
 * Metres always start at pts[0]. +1 follows pts. Hour is local, including fractions.
 * Each result is a flow past one point. Never add successive pieces of a route. */
export function createTrafficDemand(areaId: string, roads: readonly Street[]) {
  const profiles = new Map<Street, Span[]>();
  const eligible = roads.filter(r => r.kind >= 1 && r.kind <= 3 && r.pts.length > 1 &&
    r.startDirection !== 0 && !railwayRoad(r));
  const surroundings = neighbourhood(eligible);
  for (const road of eligible) {
    const length = roadLength(road);
    if (!(length > 0)) continue;
    const entry = maps[areaId]?.[road.id];
    const fit = orientation(road, length, entry);
    if (!fit && !road.startDirection && /\b(NB|SB|EB|WB|Ramp|Rotary|Exit)\b/.test(road.name ?? '')) continue;
    const { density, links } = surroundings(road);
    profiles.set(road, profile(road, length, fit ? entry : undefined, fit || 1, estimate(road, length, density, links)));
  }
  return {
    /** Boundaries in ascending order for route builders. */
    breaks(road: Street) { return profiles.get(road)?.map(s => s.from) ?? []; },
    at(road: Street, metres: number, direction: Direction, hour: number): TrafficDemand {
      const spans = profiles.get(road);
      if (!spans || !Number.isFinite(hour) || !Number.isFinite(metres)) return unavailable;
      let i = 0;
      while (i + 1 < spans.length && metres >= spans[i + 1].from) i++;
      const span = spans[i], base = direction === 1 ? span.forward : span.reverse;
      const curve = span.curves[direction === 1 ? 0 : 1];
      return { ...base, vehiclesPerHour: base.daily * curve[(Math.floor(hour) % 24 + 24) % 24] };
    },
  };
}
